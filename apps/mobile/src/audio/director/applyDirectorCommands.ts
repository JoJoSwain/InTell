/**
 * Apply DirectorCommand list to the exploring engine (M7: all sound layers).
 * RC7: per-command try/catch so one failure cannot abort playNarration.
 */
import {
  ACCENT_SIDE_BREADCRUMB_MS,
  BACK_SKIP_MS,
  BED_DURATION_WARN_MS,
  barPhase,
  CHORD_FADE_MS,
  CHORD_GAIN_RAMP_MS,
  CHORD_WHEN_PAST_SLACK_S,
  foundationWobbleAllowed,
  isWholeBarsDurationMs,
  nextBarBoundarySec,
  type AudioEngine,
  type BufferHandle,
  type DirectorCommand,
  type LoopGroupHandle,
  type SwellSegment,
  type VoiceHandle,
} from "@intell/shared";
import { pushAudioBreadcrumb } from "../session/audioBreadcrumbs";

/** Only music-loop buffers (stems + fragment music/chords) may be bar-padded. */
export type LoadAudioRole = "musicLoop" | "other";

export type ChordEngine = {
  startChord: (
    h: BufferHandle,
    p: {
      id: string;
      gainDb: number;
      fadeMs?: number;
      whenSec?: number;
      barAtSec?: number;
    },
  ) => VoiceHandle;
  updateChord: (
    id: string,
    p: { gainDb: number; rampMs?: number },
  ) => void;
  stopChord: (id: string, fadeMs: number, whenSec?: number) => void;
};

/** @deprecated SOUND-V2 — prefer ChordEngine */
export type BeaconEngine = {
  startBeacon: (
    h: BufferHandle,
    p: { id: string; gainDb: number; pan: number; lowpassHz: number },
  ) => VoiceHandle;
  updateBeacon: (
    id: string,
    p: { gainDb: number; pan: number; lowpassHz: number },
  ) => void;
  stopBeacon: (id: string, fadeMs: number) => void;
};

export type SoundV2Engine = {
  setLoopGroupGain?: (
    groupId: string,
    gainDb: number,
    rampMs: number,
  ) => void;
  scheduleSwells?: (segments: SwellSegment[]) => void;
  cancelSwells?: () => void;
  kickFoundationWobble?: (
    groupId: string,
    p: { peakPan: number; settleMs: number },
  ) => void;
  cancelScheduledLoopGroup?: (id: string) => void;
  startLoopGroup: (
    bus: Parameters<AudioEngine["startLoopGroup"]>[0],
    stems: Parameters<AudioEngine["startLoopGroup"]>[1],
    opts?: { whenSec?: number; fadeInMs?: number; id?: string },
  ) => ReturnType<AudioEngine["startLoopGroup"]>;
  startChord?: (
    h: BufferHandle,
    p: {
      id: string;
      gainDb: number;
      fadeMs?: number;
      whenSec?: number;
      barAtSec?: number;
    },
  ) => VoiceHandle;
  stopChord?: (
    id: string,
    fadeMs: number,
    whenSec?: number,
  ) => void;
};

export type CommandApplyDeps = {
  engine: AudioEngine &
    Partial<SoundV2Engine> & {
    load: (sha: string, uri: string, sampleRate?: number) => Promise<BufferHandle>;
    seekNarration?: (positionMs: number) => void;
    getNarrationPositionMs?: () => number;
    /** Drop a cached decode so the next load re-decodes (mismatch guards). */
    invalidateBuffer?: (sha: string) => void;
    /** Live AudioContext.sampleRate — required for decode (C1). */
    getContextSampleRate?: () => number;
    /** Decoded AudioBuffer.sampleRate for a cached sha, if known. */
    getBufferSampleRate?: (sha: string) => number | undefined;
    /** Exact PCM frame count (`AudioBuffer.length`) for a cached sha. */
    getBufferLengthSamples?: (sha: string) => number | undefined;
  } & Partial<ChordEngine> &
    Partial<BeaconEngine>;
  resolveUri: (sha: string) => string | null;
  /** Pack asset durationMs for the decode-duration-mismatch guard. */
  resolveDurationMs?: (sha: string) => number | null;
  setNowPlaying?: (title: string) => void;
  onHapticTrigger?: () => void;
  /** Load / playNarration / playMoment failures with a sha. */
  onAssetFailed?: (sha: string) => void | Promise<void>;
  /** When true, foundation wobble commands are dropped. */
  reduceMotion?: boolean;
  tempoBpm?: number | null;
  meterBeats?: number | null;
  /** Grove bar-clock anchor (audio-clock sec of stem sample 0). */
  musicLoopAnchorSec?: number | null;
  /** Host reports shas that finished decoding (updates director.loadedShas). */
  onBuffersReady?: (shas: readonly string[]) => void;
  /**
   * Host learns the real sample-0 time after startLoopGroup (may differ from
   * the requested whenSec if the schedule slipped past).
   */
  onMusicLoopStarted?: (startedAtSec: number) => void;
};

type VoiceMap = Map<string, VoiceHandle | LoopGroupHandle>;

/** Tracks bed buffer shas by director voice id for post-crossfade unload. */
const bedShaByVoiceId = new Map<string, string>();

/** Throttle chord gain breadcrumbs to once per 5 s. */
let lastChordGainBreadcrumbAt = 0;
const CHORD_GAIN_BREADCRUMB_MS = 5_000;
let lastAccentSideBreadcrumbAt = 0;

/** Warn-once set for loop-lens mismatch / not-whole-bars (by group id8). */
const loopLensWarnedGroups = new Set<string>();

/** @internal Clears warn-once state between unit tests. */
export function clearLoopLensWarnState(): void {
  loopLensWarnedGroups.clear();
}

function sha8(sha: string | undefined): string {
  return sha && sha.length > 0 ? sha.slice(0, 8) : "";
}

function id8(id: string): string {
  return id.slice(0, 8);
}

/** sha8 already stored at the end of `chord:{fragmentId}:{sha8}`. */
function chordSha8(id: string, sha?: string): string {
  if (sha && sha.length > 0) return sha.slice(0, 8);
  const logical = id.replace(/#\d+$/, "");
  const tail = logical.slice(logical.lastIndexOf(":") + 1);
  return tail.slice(0, 8);
}

function chordCrumb(id: string, sha?: string): string {
  return `${id8(id)} sha=${chordSha8(id, sha)}`;
}

/** Test helper — clear bed-sha tracking between suites. */
export function resetBedShaTrackingForTests(): void {
  bedShaByVoiceId.clear();
  lastChordGainBreadcrumbAt = 0;
  lastAccentSideBreadcrumbAt = 0;
  loopLensWarnedGroups.clear();
}

function breadcrumbApplied(command: DirectorCommand): void {
  switch (command.type) {
    case "load":
      pushAudioBreadcrumb(`cmd load ${sha8(command.sha)}`);
      break;
    case "playNarration":
      pushAudioBreadcrumb(`cmd playNarration ${sha8(command.sha)}`);
      break;
    case "crossfadeBed":
      pushAudioBreadcrumb(`cmd crossfadeBed ${sha8(command.toSha)}`);
      break;
    case "startLoopGroup":
      pushAudioBreadcrumb(`cmd startLoopGroup ${command.id.slice(0, 8)}`);
      break;
    case "startChord":
      pushAudioBreadcrumb(
        `chord start ${chordCrumb(command.id, command.sha)} tier=${command.tier}`,
      );
      break;
    case "stopChord":
      pushAudioBreadcrumb(`chord stop ${chordCrumb(command.id)}`);
      break;
    case "stop":
      pushAudioBreadcrumb(`cmd stop ${command.id.slice(0, 8)}`);
      break;
    case "setBusGain":
      if (command.bus === "story") {
        pushAudioBreadcrumb(`cmd setBusGain story`);
      }
      break;
    default:
      break;
  }
}

/** AUDIO-ANCHOR-1 layer-start crumb for toolkit checks.mjs. */
function layerStartBreadcrumb(
  layer: "music" | "chord",
  id: string,
  whenSec: number | undefined,
  deps: CommandApplyDeps,
): void {
  const engineClock = deps.engine as unknown as {
    getContextCurrentTime?: () => number;
  };
  const ctxNow = engineClock.getContextCurrentTime?.() ?? 0;
  const when = whenSec ?? ctxNow;
  const anchor = deps.musicLoopAnchorSec;
  const phase =
    anchor != null && deps.tempoBpm != null && deps.tempoBpm > 0
      ? barPhase({
          anchorSec: anchor,
          whenSec: when,
          tempoBpm: deps.tempoBpm,
          meterBeats: deps.meterBeats ?? 4,
        })
      : null;
  pushAudioBreadcrumb(
    `layer start ${layer} id=${id8(id)} whenSec=${when.toFixed(3)} ctxNow=${ctxNow.toFixed(3)} anchor=${anchor != null ? anchor.toFixed(3) : "none"} barPhase=${phase == null ? "n/a" : phase.toFixed(2)}`,
  );
}

function maybeChordGainBreadcrumb(p: {
  gainDb: number;
  p: number;
  distanceM: number;
}): void {
  const now = Date.now();
  if (now - lastChordGainBreadcrumbAt < CHORD_GAIN_BREADCRUMB_MS) return;
  lastChordGainBreadcrumbAt = now;
  const gain =
    Number.isFinite(p.gainDb) ? p.gainDb.toFixed(1) : String(p.gainDb);
  pushAudioBreadcrumb(
    `chord gainDb=${gain} p=${p.p.toFixed(2)} distanceM=${Math.round(p.distanceM)}`,
  );
}

function commandSha(command: DirectorCommand): string | undefined {
  if (
    command.type === "load" ||
    command.type === "playNarration" ||
    command.type === "playMoment" ||
    command.type === "playOneShot" ||
    command.type === "unload" ||
    command.type === "startChord"
  ) {
    return "sha" in command ? command.sha : undefined;
  }
  if (command.type === "crossfadeBed") return command.toSha;
  return undefined;
}

export type LoadAtContextRateResult = {
  handle: BufferHandle;
  /** True when `padBufferToExactBars` rewrote the buffer this call. */
  padded: boolean;
};

/**
 * Decode at the AudioContext's own rate (pass context.sampleRate explicitly).
 * Never fall back to a hard-coded 48000 (C1). AAC at 44.1 kHz decoded without
 * a rate kept 44.1 and played ~9% fast on a 48 kHz context.
 *
 * Bar-padding runs only when `role === "musicLoop"` (stems + fragment music).
 */
export async function loadAtContextRate(
  deps: CommandApplyDeps,
  sha: string,
  uri: string,
  opts?: { role?: LoadAudioRole },
): Promise<LoadAtContextRateResult> {
  const ctxRate = deps.engine.getContextSampleRate?.();
  if (ctxRate == null || !(ctxRate > 0)) {
    pushAudioBreadcrumb(`decode-skip-no-context-rate ${sha8(sha)}`);
    throw new Error("AudioContext sampleRate unavailable");
  }
  let handle = await deps.engine.load(sha, uri, ctxRate);

  const bufRate = deps.engine.getBufferSampleRate?.(sha);
  if (bufRate != null && bufRate !== ctxRate) {
    pushAudioBreadcrumb(
      `decode-rate-mismatch ${sha8(sha)} buf=${Math.round(bufRate)} ctx=${Math.round(ctxRate)}`,
    );
    deps.engine.invalidateBuffer?.(sha);
    handle = await deps.engine.load(sha, uri, ctxRate);
  }

  const expected = deps.resolveDurationMs?.(sha) ?? null;
  if (expected != null && expected > 0) {
    const got = handle.durationMs;
    const drift = Math.abs(got - expected) / expected;
    if (drift > 0.02) {
      pushAudioBreadcrumb(
        `decode-duration-mismatch ${sha8(sha)} expected=${Math.round(expected)} got=${Math.round(got)}`,
      );
      deps.engine.invalidateBuffer?.(sha);
      handle = await deps.engine.load(sha, uri, ctxRate);
    }
  }

  let padded = false;
  if (
    opts?.role === "musicLoop" &&
    deps.tempoBpm != null &&
    deps.tempoBpm > 0
  ) {
    const padder = deps.engine as unknown as {
      padBufferToExactBars?: (
        s: string,
        o: { tempoBpm: number; meterBeats?: number },
      ) => BufferHandle | null;
    };
    if (padder.padBufferToExactBars) {
      const paddedHandle = padder.padBufferToExactBars(sha, {
        tempoBpm: deps.tempoBpm,
        meterBeats: deps.meterBeats ?? 4,
      });
      if (paddedHandle) {
        handle = paddedHandle;
        padded = true;
      }
    }
  }
  return { handle, padded };
}

/**
 * Emit `loop lens group=… samples=… bars=… padded=…` and warn once on
 * mismatch / non-whole-bars. Sample counts come from AudioBuffer.length.
 */
function emitLoopLensBreadcrumb(
  groupId: string,
  stemShas: readonly string[],
  paddedFlags: readonly boolean[],
  deps: CommandApplyDeps,
): void {
  const samples: number[] = [];
  for (const sha of stemShas) {
    const n = deps.engine.getBufferLengthSamples?.(sha);
    if (n == null || !(n > 0)) return;
    samples.push(n);
  }
  if (samples.length === 0) return;

  const tempo = deps.tempoBpm;
  const meter = deps.meterBeats ?? 4;
  const rate =
    deps.engine.getBufferSampleRate?.(stemShas[0]!) ??
    deps.engine.getContextSampleRate?.();

  let barsLabel = "?";
  if (tempo != null && tempo > 0 && rate != null && rate > 0) {
    const durationMs = (samples[0]! / rate) * 1000;
    if (isWholeBarsDurationMs(durationMs, tempo, meter)) {
      const bar = (60 / tempo) * meter;
      barsLabel = String(Math.round(durationMs / 1000 / bar));
    }
  }

  let paddedLabel: "yes" | "no" | "mixed" = "no";
  if (paddedFlags.some(Boolean) && paddedFlags.every(Boolean)) {
    paddedLabel = "yes";
  } else if (paddedFlags.some(Boolean)) {
    paddedLabel = "mixed";
  }

  const gid = id8(groupId);
  pushAudioBreadcrumb(
    `loop lens group=${gid} samples=${samples.join(",")} bars=${barsLabel} padded=${paddedLabel}`,
  );

  const mismatch = new Set(samples).size > 1;
  const notWhole =
    tempo != null &&
    tempo > 0 &&
    rate != null &&
    rate > 0 &&
    !samples.every((n) =>
      isWholeBarsDurationMs((n / rate) * 1000, tempo, meter),
    );
  if ((mismatch || notWhole) && !loopLensWarnedGroups.has(gid)) {
    loopLensWarnedGroups.add(gid);
    const reason = mismatch ? "mismatch" : "not-whole-bars";
    pushAudioBreadcrumb(`loop lens warn group=${gid} reason=${reason}`);
  }
}

/**
 * If a chord start/stop whenSec is already past (or within slack) at apply
 * time, move every command that shares that whenSec to the next bar line.
 */
function rescheduleLateChordWhens(
  commands: readonly DirectorCommand[],
  deps: CommandApplyDeps,
): DirectorCommand[] {
  const engineClock = deps.engine as unknown as {
    getContextCurrentTime?: () => number;
  };
  const nowSec = engineClock.getContextCurrentTime?.();
  if (nowSec == null || !(nowSec >= 0)) return [...commands];
  const anchor = deps.musicLoopAnchorSec;
  if (anchor == null || deps.tempoBpm == null || !(deps.tempoBpm > 0)) {
    return [...commands];
  }

  const lateWhens = new Map<number, number>();
  for (const command of commands) {
    if (
      (command.type !== "startChord" && command.type !== "stopChord") ||
      command.whenSec == null
    ) {
      continue;
    }
    const when = command.whenSec;
    if (lateWhens.has(when)) continue;
    if (when > nowSec + CHORD_WHEN_PAST_SLACK_S) continue;
    lateWhens.set(
      when,
      nextBarBoundarySec({
        anchorSec: anchor,
        nowSec: nowSec + CHORD_WHEN_PAST_SLACK_S + 1e-9,
        tempoBpm: deps.tempoBpm,
        meterBeats: deps.meterBeats ?? 4,
      }),
    );
  }
  if (lateWhens.size === 0) return [...commands];

  return commands.map((command) => {
    if (
      (command.type !== "startChord" && command.type !== "stopChord") ||
      command.whenSec == null
    ) {
      return command;
    }
    const bumped = lateWhens.get(command.whenSec);
    if (bumped == null || bumped === command.whenSec) return command;
    pushAudioBreadcrumb(
      `chord whenSec bump ${command.whenSec.toFixed(2)}→${bumped.toFixed(2)}`,
    );
    return { ...command, whenSec: bumped };
  });
}

export async function applyDirectorCommands(
  commands: readonly DirectorCommand[],
  deps: CommandApplyDeps,
  voices: VoiceMap = new Map(),
): Promise<VoiceMap> {
  const next = new Map(voices);
  const scheduled = rescheduleLateChordWhens(commands, deps);

  for (const command of scheduled) {
    try {
      switch (command.type) {
        case "load": {
          const uri = deps.resolveUri(command.sha);
          if (!uri) {
            pushAudioBreadcrumb(`no-uri load ${sha8(command.sha)}`);
            break;
          }
          const sha = command.sha;
          breadcrumbApplied(command);
          void loadAtContextRate(deps, sha, uri)
            .then(() => {
              deps.onBuffersReady?.([sha]);
            })
            .catch((cause) => {
              const message = cause instanceof Error ? cause.message : "failed";
              pushAudioBreadcrumb(
                `cmd-fail load ${sha8(sha)} ${message}`.trim(),
              );
              void deps.onAssetFailed?.(sha);
            });
          break;
        }
        case "unload":
          // Engine LRU handles eviction; no-op if unsupported.
          break;
        case "setBusGain":
          deps.engine.setGain(command.bus, command.gainDb, command.rampMs);
          breadcrumbApplied(command);
          break;
        case "playNarration": {
          const uri = deps.resolveUri(command.sha);
          if (!uri) {
            pushAudioBreadcrumb(`no-uri playNarration ${sha8(command.sha)}`);
            break;
          }
          const { handle } = await loadAtContextRate(deps, command.sha, uri, {
            role: "other",
          });
          deps.onBuffersReady?.([command.sha]);
          const voice = deps.engine.playNarration(
            handle,
            command.meta,
            command.startAtMs,
          );
          next.set(command.id, voice);
          deps.setNowPlaying?.(command.meta.title);
          deps.onHapticTrigger?.();
          breadcrumbApplied(command);
          break;
        }
        case "playMoment": {
          const uri = deps.resolveUri(command.sha);
          if (!uri) {
            pushAudioBreadcrumb(`no-uri playMoment ${sha8(command.sha)}`);
            break;
          }
          const { handle } = await loadAtContextRate(deps, command.sha, uri, {
            role: "other",
          });
          deps.onBuffersReady?.([command.sha]);
          const voice = deps.engine.playOneShot(handle, {
            bus: "moment",
            gainDb: command.gainDb,
            pan: 0,
            rate: 1,
          });
          next.set(command.id, voice);
          break;
        }
        case "playOneShot": {
          const uri = deps.resolveUri(command.sha);
          if (!uri) {
            pushAudioBreadcrumb(`no-uri playOneShot ${sha8(command.sha)}`);
            break;
          }
          const { handle } = await loadAtContextRate(deps, command.sha, uri, {
            role: "other",
          });
          deps.onBuffersReady?.([command.sha]);
          const voice = deps.engine.playOneShot(handle, {
            bus: command.bus,
            gainDb: command.gainDb,
            pan: command.pan,
            rate: command.rate,
            whenSec: command.whenSec,
          });
          next.set(command.id, voice);
          if (
            command.bus === "surroundings" &&
            Math.abs(command.pan) >= 0.5
          ) {
            const now = Date.now();
            if (now - lastAccentSideBreadcrumbAt >= ACCENT_SIDE_BREADCRUMB_MS) {
              lastAccentSideBreadcrumbAt = now;
              pushAudioBreadcrumb(
                command.pan > 0 ? "accent side R" : "accent side L",
              );
            }
          }
          break;
        }
        case "crossfadeBed": {
          const uri = deps.resolveUri(command.toSha);
          if (!uri) {
            pushAudioBreadcrumb(`no-uri crossfadeBed ${sha8(command.toSha)}`);
            break;
          }
          const { handle } = await loadAtContextRate(deps, command.toSha, uri, {
            role: "other",
          });
          deps.onBuffersReady?.([command.toSha]);
          if (handle.durationMs > BED_DURATION_WARN_MS) {
            pushAudioBreadcrumb(
              `long-bed ${sha8(command.toSha)} durationMs=${Math.round(handle.durationMs)}`,
            );
          }
          const from = command.fromId
            ? (next.get(command.fromId) as VoiceHandle | undefined) ?? null
            : null;
          const fromSha = command.fromId
            ? bedShaByVoiceId.get(command.fromId)
            : undefined;
          const voice = deps.engine.crossfadeBed(command.bus, from, handle, {
            gainDb: command.gainDb,
            fadeMs: command.fadeMs,
            loopStartMs: command.loopStartMs,
            loopEndMs: command.loopEndMs,
          });
          next.set(command.id, voice);
          bedShaByVoiceId.set(command.id, command.toSha);
          // B1: unload the previous bed PCM after the crossfade settles.
          if (fromSha && fromSha !== command.toSha) {
            const unloadAfterMs = Math.max(50, command.fadeMs + 50);
            const shaToUnload = fromSha;
            setTimeout(() => {
              deps.engine.invalidateBuffer?.(shaToUnload);
              pushAudioBreadcrumb(`bed-unload ${sha8(shaToUnload)}`);
            }, unloadAfterMs);
          }
          breadcrumbApplied(command);
          break;
        }
        case "startLoopGroup": {
          const stems: {
            h: BufferHandle;
            gainDb: number;
            loopStartMs: number;
            loopEndMs: number;
          }[] = [];
          const readyShas: string[] = [];
          const paddedFlags: boolean[] = [];
          for (const stem of command.stems) {
            const uri = deps.resolveUri(stem.sha);
            if (!uri) {
              pushAudioBreadcrumb(`no-uri stem ${sha8(stem.sha)}`);
              continue;
            }
            const loaded = await loadAtContextRate(deps, stem.sha, uri, {
              role: "musicLoop",
            });
            readyShas.push(stem.sha);
            paddedFlags.push(loaded.padded);
            stems.push({
              h: loaded.handle,
              gainDb: stem.gainDb,
              loopStartMs: stem.loopStartMs,
              loopEndMs: stem.loopEndMs,
            });
          }
          if (stems.length === 0) break;
          if (readyShas.length > 0) deps.onBuffersReady?.(readyShas);
          emitLoopLensBreadcrumb(command.id, readyShas, paddedFlags, deps);
          const group = deps.engine.startLoopGroup(command.bus, stems, {
            whenSec: command.whenSec,
            fadeInMs: command.fadeInMs,
            id: command.id,
          });
          next.set(command.id, group);
          const startedAt =
            group.startedAtSec ??
            command.whenSec ??
            undefined;
          if (startedAt != null) {
            deps.onMusicLoopStarted?.(startedAt);
          }
          if (command.bus === "music") {
            layerStartBreadcrumb(
              "music",
              command.id,
              command.whenSec ?? startedAt,
              deps,
            );
          }
          breadcrumbApplied(command);
          break;
        }
        case "setLoopGroupGain":
          deps.engine.setLoopGroupGain?.(
            command.groupId,
            command.gainDb,
            command.rampMs,
          );
          break;
        case "scheduleSwells":
          deps.engine.scheduleSwells?.(command.segments);
          for (const seg of command.segments) {
            pushAudioBreadcrumb(`swell ${Math.round(seg.markMs)}ms`);
          }
          break;
        case "cancelSwells":
          deps.engine.cancelSwells?.();
          break;
        case "cancelScheduledLoopGroup":
          deps.engine.cancelScheduledLoopGroup?.(command.id);
          next.delete(command.id);
          break;
        case "kickFoundationWobble":
          if (
            foundationWobbleAllowed({
              route:
                deps.engine.getDiagnostics().route === "speaker"
                  ? "speaker"
                  : "headphones",
              reduceMotion: deps.reduceMotion === true,
            })
          ) {
            deps.engine.kickFoundationWobble?.(command.groupId, {
              peakPan: command.peakPan,
              settleMs: command.settleMs,
            });
          }
          break;
        case "setStemGain": {
          const group = next.get(command.groupId) as LoopGroupHandle | undefined;
          if (!group || !("stemCount" in group)) break;
          deps.engine.setStemGain(
            group,
            command.index,
            command.gainDb,
            command.rampMs,
          );
          break;
        }
        case "startChord": {
          const startChord =
            deps.engine.startChord ??
            (deps.engine.startBeacon
              ? (h: BufferHandle, p: { id: string; gainDb: number; fadeMs?: number }) =>
                  deps.engine.startBeacon!(h, {
                    id: p.id,
                    gainDb: p.gainDb,
                    pan: 0,
                    lowpassHz: 20_000,
                  })
              : undefined);
          if (!startChord) {
            pushAudioBreadcrumb(`chord-unsupported ${sha8(command.sha)}`);
            break;
          }
          const uri = deps.resolveUri(command.sha);
          if (!uri) {
            pushAudioBreadcrumb(`no-uri startChord ${sha8(command.sha)}`);
            break;
          }
          const { handle } = await loadAtContextRate(deps, command.sha, uri, {
            role: "musicLoop",
          });
          deps.onBuffersReady?.([command.sha]);
          const duration = handle.durationMs;
          if (
            deps.tempoBpm != null &&
            deps.tempoBpm > 0 &&
            !isWholeBarsDurationMs(
              duration,
              deps.tempoBpm,
              deps.meterBeats ?? 4,
            )
          ) {
            pushAudioBreadcrumb(
              `chord-not-whole-bars ${sha8(command.sha)} durationMs=${Math.round(duration)}`,
            );
          }
          const voice = startChord.call(deps.engine, handle, {
            id: command.id,
            gainDb: command.gainDb,
            fadeMs: command.fadeMs ?? CHORD_FADE_MS,
            whenSec: command.whenSec,
            barAtSec: command.whenSec,
          });
          if (command.whenSec != null) {
            const anchor = deps.musicLoopAnchorSec;
            const phase =
              anchor != null && deps.tempoBpm != null
                ? barPhase({
                    anchorSec: anchor,
                    whenSec: command.whenSec,
                    tempoBpm: deps.tempoBpm,
                    meterBeats: deps.meterBeats ?? 4,
                  })
                : null;
            const phaseStr =
              phase == null ? "n/a" : phase.toFixed(2);
            pushAudioBreadcrumb(
              `chord start ${chordCrumb(command.id, command.sha)} phase=${phaseStr} anchor=${anchor != null ? anchor.toFixed(2) : "none"}`,
            );
            layerStartBreadcrumb("chord", command.id, command.whenSec, deps);
          }
          next.set(command.id, voice);
          breadcrumbApplied(command);
          maybeChordGainBreadcrumb({
            gainDb: command.gainDb,
            p: command.p,
            distanceM: command.distanceM,
          });
          break;
        }
        case "updateChord": {
          const updateChord =
            deps.engine.updateChord ??
            (deps.engine.updateBeacon
              ? (id: string, p: { gainDb: number; rampMs?: number }) =>
                  deps.engine.updateBeacon!(id, {
                    gainDb: p.gainDb,
                    pan: 0,
                    lowpassHz: 20_000,
                  })
              : undefined);
          updateChord?.call(deps.engine, command.id, {
            gainDb: command.gainDb,
            rampMs: command.rampMs ?? CHORD_GAIN_RAMP_MS,
          });
          maybeChordGainBreadcrumb({
            gainDb: command.gainDb,
            p: command.p,
            distanceM: command.distanceM,
          });
          break;
        }
        case "stopChord": {
          const stopChord =
            deps.engine.stopChord ?? deps.engine.stopBeacon?.bind(deps.engine);
          // Prefer the stored incarnation handle so a remount can coexist
          // while this instance finishes its fade (Part 3 whenSec / 4 s).
          const existing = next.get(command.id);
          const instanceId =
            existing && "id" in existing ? existing.id : command.id;
          stopChord?.call(
            deps.engine,
            instanceId,
            command.fadeMs ?? CHORD_FADE_MS,
            command.whenSec,
          );
          next.delete(command.id);
          breadcrumbApplied(command);
          break;
        }
        case "stop": {
          const voice = next.get(command.id);
          if (voice) {
            (
              deps.engine.stop as (
                t: VoiceHandle | LoopGroupHandle,
                fadeMs: number,
                whenSec?: number,
              ) => void
            )(voice, command.fadeMs, command.whenSec);
            next.delete(command.id);
          }
          breadcrumbApplied(command);
          break;
        }
        case "suspend":
          // B·S3 focus path usually already fade-suspended; pauseNarration is safe idempotent.
          deps.engine.pauseNarration();
          break;
        case "resume":
          deps.engine.resumeNarration();
          break;
        default:
          break;
      }
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : "failed";
      const sha = commandSha(command);
      pushAudioBreadcrumb(
        `cmd-fail ${command.type} ${sha8(sha)} ${message}`.trim(),
      );
      if (
        sha &&
        (command.type === "playNarration" || command.type === "playMoment")
      ) {
        // Never await: runtime wires this to serial() and awaiting would deadlock.
        void deps.onAssetFailed?.(sha);
      }
      // Continue with the next command (RC7).
    }
  }

  return next;
}

/** R5: shared BACK_SKIP_MS. */
export function narrationBackSkipMs(positionMs: number): number {
  return Math.max(0, positionMs - BACK_SKIP_MS);
}
