import {
  type AudioEngine,
  type AudioRoute,
  type BufferHandle,
  type BusId,
  type EngineDiagnostics,
  type LoopGroupHandle,
  type NowPlayingMeta,
  type SwellSegment,
  type VoiceHandle,
  BUS_DEFAULT_DB,
  CHORD_FADE_MS,
  CHORD_GAIN_RAMP_MS,
  DuckingPolicy,
  VoiceLedger,
  type VoiceLedgerStats,
  dbToGain,
  equalPowerCrossfade,
  foundationWobblePanCurve,
  logicalVoiceId,
  mintVoiceIncarnation,
  musicLoopPadTargetSamples,
  MUSIC_PAD_MAX_DELTA_MS,
  nextIncarnationSeq,
} from "@intell/shared";
import {
  AudioContext,
  AudioManager,
  decodeAudioData,
  type AnalyserNode,
  type AudioBuffer,
  type AudioBufferSourceNode,
  type BiquadFilterNode,
  type GainNode,
  type StereoPannerNode,
} from "react-native-audio-api";
import { AppState, type AppStateStatus } from "react-native";
import {
  AudioSessionController,
  shouldDemoteSessionOnSuspend,
  type FocusEffect,
  type SessionBusyState,
} from "../session";
import { ENGINE_BUS_IDS } from "./engineBuses";
import {
  equalPowerCurve,
  cancelActiveCurveAndHold,
  rampGainHeld,
  scheduleValueCurve,
} from "./gainAutomation";
import { BufferLruCache } from "./lruCache";
import { RollingOutputLevelMeter } from "./outputLevelMeter";
import { shouldRunTourLoop } from "./spikeGate";

export { ENGINE_BUS_IDS } from "./engineBuses";

type Unsubscribe = () => void;

type VoiceKind =
  | "narration"
  | "oneshot"
  | "bed"
  | "stem"
  | "heartbeat"
  | "chord"
  /** @deprecated SOUND-V2 — alias of chord */
  | "beacon";

interface InternalBuffer extends BufferHandle {
  buffer: AudioBuffer;
}

interface VoiceState {
  id: string;
  kind: VoiceKind;
  bus: BusId;
  source: AudioBufferSourceNode;
  gain: GainNode;
  panner?: StereoPannerNode;
  filter?: BiquadFilterNode;
  startedAtContextTime: number;
  offsetSec: number;
  durationMs: number;
  paused: boolean;
  pauseOffsetSec: number;
  buffer: AudioBuffer;
  meta?: NowPlayingMeta;
  loopStartSec: number;
  loopEndSec: number;
  looping: boolean;
  playbackRate: number;
  /** Fade stop scheduled; release on natural or faded onEnded. */
  pendingReleaseReason?: "ended" | "cancelled";
}

interface LoopGroupState {
  id: string;
  bus: BusId;
  stemCount: number;
  stemVoiceIds: string[];
  startedAtContextTime: number;
  groupGain: GainNode;
  foundationPanner?: StereoPannerNode;
}

const MIN_AUDIBLE_FADE_MS = 20;
const HEARTBEAT_LEAD_SEC = 5;
const HEARTBEAT_COUNT = 2;
const DEFAULT_VOICE_BUDGET = 12;
const TOUR_NARRATION_PERIOD_SEC = 180;
const CLOCK_WINDOW_MS = 120_000;

let nextId = 1;
function id(prefix: string): string {
  nextId += 1;
  return `${prefix}-${nextId}`;
}

function enforceMinFade(fadeMs: number): number {
  return Math.max(fadeMs, MIN_AUDIBLE_FADE_MS);
}

/**
 * Mobile AudioEngine backed by react-native-audio-api (M1 spike, B·S2/B·S3).
 * Platform session owned by `audio-session` (not the library).
 * UI code must import this only through the AudioEngine interface (plus spike helpers).
 */
/** Omit onRemoteCommand so we can widen it with stopExploring (M6 F6). */
export class RNAudioApiEngine implements Omit<AudioEngine, "onRemoteCommand"> {
  private context: AudioContext | null = null;
  private master: GainNode | null = null;
  /** Master-bus analyser for output-level diagnostics (review 5). */
  private analyser: AnalyserNode | null = null;
  private analyserTimeDomain: Float32Array | null = null;
  private readonly outputLevelMeter = new RollingOutputLevelMeter();
  /** Session / AppState wired; AudioContext created lazily (MOB-7). */
  private sessionWired = false;
  private buses: Partial<Record<BusId, GainNode>> = {};
  /** Dedicated swell stage after the music bus (unity normally). */
  private swellGain: GainNode | null = null;
  private cache: BufferLruCache | null = null;
  /** In-flight context-rate decodes — coalesce prefetch + playNarration of the same sha. */
  private inflightLoads = new Map<string, Promise<BufferHandle>>();
  private voices = new Map<string, VoiceState>();
  private loops = new Map<string, LoopGroupState>();
  /** Logical director id → current engine incarnation id (group or chord). */
  private logicalCurrent = new Map<string, string>();
  private incarnationCounters = new Map<string, number>();
  private buffers = new Map<string, InternalBuffer>();
  private swellGen = 0;
  private readonly ledger = new VoiceLedger();
  private readonly session = new AudioSessionController();

  private route: AudioRoute = "unknown";
  private appState: AppStateStatus =
    (AppState.currentState as AppStateStatus | null) ?? "active";
  private notificationVisible = false;
  private narrationActive = false;
  private mixWallStartMs: number | null = null;
  private mixContextStartSec: number | null = null;
  private initWallMs = 0;
  private mixActive = false;
  /**
   * Production exploring clock (C1). Silent heartbeats only — no focus, no tour loop.
   * Independent of `mixActive` (spike).
   */
  private sessionClockActive = false;
  /**
   * Spike-only paths (tour loop, tour narration template). Set by `enableSpikeMode`
   * / `prepareMixStart`. Production ExploringRuntime never enables this.
   */
  private spikeMode = false;
  /** Linear master multiplier while ducked (1 = unducked). */
  private duckFactor = 1;
  private unduckedMasterLinear = 1;
  private sessionBusy: SessionBusyState = "ok";

  private routeSubs = new Set<(r: AudioRoute) => void>();
  private interruptionSubs = new Set<(e: "began" | "ended") => void>();
  private progressSubs = new Set<
    (p: { positionMs: number; durationMs: number }) => void
  >();
  private remoteSubs = new Set<
    (
      c:
        | "play"
        | "pause"
        | "skipForward"
        | "skipBackward"
        | "next"
        | "stopExploring",
    ) => void
  >();
  private appStateSubs = new Set<(state: AppStateStatus) => void>();
  private notificationSubs = new Set<(visible: boolean) => void>();
  private busySubs = new Set<(state: SessionBusyState) => void>();
  private voiceEndedSubs = new Set<
    (e: {
      voiceId: string;
      kind: VoiceKind;
      appState: string;
      reason: "ended" | "cancelled";
    }) => void
  >();
  private tickSubs = new Set<(ctxTimeSec: number) => void>();

  private appStateSub: { remove: () => void } | null = null;
  private disposed = false;

  private silentBuffer: AudioBuffer | null = null;
  private heartbeatIds = new Set<string>();
  private voiceBudget = DEFAULT_VOICE_BUDGET;
  private oneshotDropped = 0;
  private focusHeld = false;

  private suspendPending = false;
  /** After Stop all: emit one settled diag once only heartbeats remain. */
  private settledPending = false;
  private settledEmitted = false;
  private settledSubs = new Set<
    (d: ReturnType<RNAudioApiEngine["getDiagnostics"]>) => void
  >();

  private tourNarrationTemplate: {
    h: BufferHandle;
    meta: NowPlayingMeta;
  } | null = null;
  private lastTourNarrationStartSec = 0;

  private clockWindowWallStartMs: number | null = null;
  private clockWindowContextStartSec: number | null = null;
  private clockRate: number | undefined;
  private clockRateLowWindows = 0;
  private audioHealth: "ok" | "degraded" = "ok";

  private ticking = false;

  /** Last raw getDevicesInfo payload (logged on routeChange). */
  lastDevicesInfo: unknown = null;

  /**
   * Wire session + AppState only. Does **not** create the AudioContext
   * (MOB-7) — that starts with the exploring session or first play.
   */
  async init(opts: { mixWithOthers: false }): Promise<void> {
    void opts;
    if (this.sessionWired) return;

    // B·S3: library no longer owns focus / notification / routes.
    AudioManager.disableSessionManagement();
    console.log("[audio-spike] sessionOwner=audio-session");

    AudioManager.setSystemOptions({
      ios: { category: "playback", mode: "default" },
    });

    this.disposed = false;
    this.route = "unknown";
    this.wireSessionController();

    this.appStateSub = AppState.addEventListener("change", (next) => {
      this.appState = next;
      for (const cb of this.appStateSubs) cb(next);
      this.tick();
    });
    this.sessionWired = true;
  }

  /** True once the AudioContext has been created (session / first play). */
  isContextStarted(): boolean {
    return this.context != null && !this.disposed;
  }

  /**
   * Create (once) and return the AudioContext. Called from exploring session
   * start, world build, and narration play — never from app launch `init`.
   */
  ensureAudioContext(): AudioContext {
    if (this.disposed) throw new Error("AudioEngine disposed");
    if (this.context) return this.context;

    const context = new AudioContext({ latencyHint: "playback" });
    void context.resume().catch((err: unknown) => {
      console.warn("[audio] initial context.resume failed", err);
    });

    const master = context.createGain();
    master.gain.value = 1;
    // Side-tap only: never put AnalyserNode on the critical path to destination
    // (some RN Audio API builds don't pass audio through analyser reliably).
    const analyser = context.createAnalyser();
    analyser.fftSize = 2048;
    analyser.smoothingTimeConstant = 0.8;
    master.connect(context.destination);
    master.connect(analyser);

    const buses: Partial<Record<BusId, GainNode>> = {};
    const swell = context.createGain();
    swell.gain.value = 1;
    swell.connect(master);
    for (const bus of ENGINE_BUS_IDS) {
      const g = context.createGain();
      g.gain.value = dbToGain(BUS_DEFAULT_DB[bus]);
      if (bus === "music") {
        g.connect(swell);
      } else {
        g.connect(master);
      }
      buses[bus] = g;
    }

    const silent = context.createBuffer(
      1,
      Math.max(1, Math.floor(context.sampleRate * 0.05)),
      context.sampleRate,
    );

    this.context = context;
    this.master = master;
    this.analyser = analyser;
    this.analyserTimeDomain = new Float32Array(analyser.fftSize);
    this.buses = buses;
    this.swellGain = swell;
    this.cache = new BufferLruCache(context.sampleRate);
    this.silentBuffer = silent;
    this.initWallMs = Date.now();
    this.outputLevelMeter.clear();
    return context;
  }

  /** Expose session for spike Start (notification permission + start). */
  getSession(): AudioSessionController {
    return this.session;
  }

  getSessionBusy(): SessionBusyState {
    return this.sessionBusy;
  }

  onSessionBusy(cb: (state: SessionBusyState) => void): Unsubscribe {
    this.busySubs.add(cb);
    return () => this.busySubs.delete(cb);
  }

  /**
   * Ask notification permission (from Start), then start the MediaSession.
   * Returns false if focus was denied ("audio busy").
   */
  async beginMixSession(meta: {
    title: string;
    artist: string;
  }): Promise<boolean> {
    await this.session.requestNotificationPermission();
    const ok = await this.session.start(meta);
    this.focusHeld = ok;
    this.setNotificationVisible(ok || this.session.isStarted());
    return ok;
  }

  async endMixSession(): Promise<void> {
    await this.session.stop();
    this.focusHeld = false;
    this.setNotificationVisible(false);
  }

  /**
   * Call once at the start of a full-mix run: wait out any pending suspend,
   * resume if needed, restore master gain (stop-all leaves it near zero),
   * then reset the wall/context clock baseline so clockGapMs is not carried over.
   */
  async prepareMixStart(): Promise<void> {
    await this.resumeContextIfSuspended();
    this.restoreMasterGain();
    const ctx = this.requireContext();
    this.mixWallStartMs = Date.now();
    this.mixContextStartSec = ctx.currentTime;
    this.mixActive = true;
    this.spikeMode = true;
    this.clockWindowWallStartMs = Date.now();
    this.clockWindowContextStartSec = ctx.currentTime;
    this.clockRateLowWindows = 0;
    this.audioHealth = "ok";
    this.requestFocus();
    this.ensureHeartbeats();
    this.tick();
  }

  /**
   * Exploring session audio clock (C1 / C4). Schedules silent heartbeats so `onTick`
   * keeps firing while exploring — including during afterglow with no narration.
   * Resumes a suspended context (after Stop / pause) so heartbeats can fire.
   * Does **not** request audio focus (entering a grove must not pause a podcast).
   * Does **not** restore master gain (narration start does that).
   * Does **not** enable the B·S2 tour loop.
   */
  startSessionClock(): void {
    this.sessionClockActive = true;
    this.ensureAudioContext();
    void this.resumeContextIfSuspended().then(() => {
      if (!this.sessionClockActive || this.disposed) return;
      this.ensureHeartbeats();
      this.tick();
    });
  }

  stopSessionClock(): void {
    this.sessionClockActive = false;
  }

  isSessionClockRunning(): boolean {
    return this.sessionClockActive;
  }

  /** Spike screen only — enables tour-loop / tour-template behaviour. */
  enableSpikeMode(enabled = true): void {
    this.spikeMode = enabled;
  }

  isSpikeMode(): boolean {
    return this.spikeMode;
  }

  startHeartbeats(): void {
    this.ensureHeartbeats();
  }

  ensureHeartbeats(): void {
    const ctx = this.context;
    if (!ctx || !this.master || !this.silentBuffer) return;
    const now = ctx.currentTime;
    while (this.heartbeatIds.size < HEARTBEAT_COUNT) {
      const slot =
        this.heartbeatIds.size === 0 ? HEARTBEAT_LEAD_SEC : HEARTBEAT_LEAD_SEC * 2;
      const endSec = now + slot;
      this.scheduleHeartbeat(endSec);
    }
  }

  onTick(cb: (ctxTimeSec: number) => void): Unsubscribe {
    this.tickSubs.add(cb);
    return () => this.tickSubs.delete(cb);
  }

  setVoiceBudget(n: number): void {
    this.voiceBudget = Math.max(1, Math.floor(n));
  }

  getVoiceBudget(): number {
    return this.voiceBudget;
  }

  canAcceptOneShot(): boolean {
    const ctx = this.context;
    if (!ctx) return false;
    return (
      this.ledger.liveOrPendingSources(ctx.currentTime, true) < this.voiceBudget
    );
  }

  getLedgerStats(): VoiceLedgerStats {
    return this.ledger.getStats();
  }

  requestFocus(): void {
    void this.session.requestFocus().then((ok) => {
      this.focusHeld = ok;
    });
  }

  /**
   * Skip narration back by `ms`. No-op when no narration is active (never seeks beds).
   */
  skipNarrationBack(ms = 10_000): void {
    const narration = [...this.voices.values()].find(
      (v) => v.kind === "narration",
    );
    if (!narration?.meta) {
      console.log("[audio-spike] skipBack no-op (no narration)");
      return;
    }
    const ctx = this.context;
    if (!ctx) return;
    const currentSec = narration.paused
      ? narration.pauseOffsetSec
      : narration.offsetSec +
        (ctx.currentTime - narration.startedAtContextTime);
    const nextMs = Math.max(0, currentSec * 1000 - ms);
    const meta = narration.meta;
    const sha = [...this.buffers.entries()].find(
      ([, b]) => b.buffer === narration.buffer,
    )?.[0];
    if (!sha) return;
    this.playNarration(
      { sha, durationMs: narration.durationMs },
      meta,
      nextMs,
    );
  }

  async stopAllMix(fadeMs = 500): Promise<void> {
    this.mixActive = false;
    this.settledEmitted = false;
    this.settledPending = true;
    const ctx = this.context;
    if (!ctx || !this.master) return;

    const fade = enforceMinFade(fadeMs);
    for (const voice of [...this.voices.values()]) {
      if (voice.kind === "heartbeat") continue;
      this.stop({ id: voice.id }, fade);
    }
    for (const group of [...this.loops.values()]) {
      this.stop({ id: group.id, stemCount: group.stemCount }, fade);
    }
    this.cancelScheduledOneShots();
    // Keep heartbeats through the fade so tick() can emit "settled"
    // once only heartbeats remain, then suspend.
    this.ensureHeartbeats();
    await this.fadeMasterAndSuspend(fade, "stop-all");
    await this.endMixSession();
  }

  /** Alias for ExploringRuntime session end (B7). */
  async stopAll(fadeMs = 500): Promise<void> {
    await this.stopAllMix(fadeMs);
  }

  /**
   * Seek narration to an absolute position (R5 skip-back). No-op without narration.
   */
  seekNarration(positionMs: number): void {
    const narration = [...this.voices.values()].find(
      (v) => v.kind === "narration",
    );
    if (!narration?.meta) return;
    const sha = [...this.buffers.entries()].find(
      ([, b]) => b.buffer === narration.buffer,
    )?.[0];
    if (!sha) return;
    this.playNarration(
      { sha, durationMs: narration.durationMs },
      narration.meta,
      Math.max(0, positionMs),
    );
  }

  onSettled(
    cb: (d: ReturnType<RNAudioApiEngine["getDiagnostics"]>) => void,
  ): Unsubscribe {
    this.settledSubs.add(cb);
    return () => this.settledSubs.delete(cb);
  }

  onAppStateChange(cb: (state: AppStateStatus) => void): Unsubscribe {
    this.appStateSubs.add(cb);
    return () => this.appStateSubs.delete(cb);
  }

  onNotificationVisibilityChange(cb: (visible: boolean) => void): Unsubscribe {
    this.notificationSubs.add(cb);
    return () => this.notificationSubs.delete(cb);
  }

  /** Fires when a BufferSource ends — including while the screen is locked. */
  onVoiceEnded(
    cb: (e: {
      voiceId: string;
      kind: VoiceKind;
      appState: string;
      reason: "ended" | "cancelled";
    }) => void,
  ): Unsubscribe {
    this.voiceEndedSubs.add(cb);
    return () => this.voiceEndedSubs.delete(cb);
  }

  getContextCurrentTime(): number {
    // Do not start the context just to read the clock (MOB-7).
    return this.context?.currentTime ?? 0;
  }

  getAppState(): AppStateStatus {
    return this.appState;
  }

  /** Stop every one-shot voice (pending future starts and in-flight). */
  cancelScheduledOneShots(): void {
    const ctx = this.requireContext();
    const now = ctx.currentTime;
    for (const voice of [...this.voices.values()]) {
      if (voice.kind !== "oneshot") continue;
      const start = voice.startedAtContextTime;
      if (start > now + 0.001) {
        try {
          voice.source.stop();
        } catch {
          // never started
        }
        this.releaseVoice(voice.id, "cancelled", { missedSweep: false });
        continue;
      }
      const fadeMs = enforceMinFade(20);
      rampGainHeld(voice.gain.gain, now, 0.0001, fadeMs);
      voice.pendingReleaseReason = "cancelled";
      const stopAt = now + fadeMs / 1000 + 0.02;
      this.ledger.setExpectedEnd(voice.id, stopAt);
      try {
        voice.source.stop(stopAt);
      } catch {
        this.releaseVoice(voice.id, "cancelled", { missedSweep: false });
      }
    }
    this.tick();
  }

  /** Drop a cached decode so the next `load` re-decodes. */
  invalidateBuffer(sha: string): void {
    this.cache?.delete(sha);
    this.buffers.delete(sha);
    this.inflightLoads.delete(sha);
  }

  /**
   * Live AudioContext.sampleRate. Ensures the context exists first — never a
   * hard-coded 48000 fallback (C1 / R1).
   */
  getContextSampleRate(): number {
    return this.ensureAudioContext().sampleRate;
  }

  /** Decoded buffer sampleRate for a sha, if still cached. */
  getBufferSampleRate(sha: string): number | undefined {
    const cached = this.cache?.get(sha) ?? this.buffers.get(sha)?.buffer;
    return cached?.sampleRate;
  }

  /** Exact PCM frame count for a cached sha (`AudioBuffer.length`). */
  getBufferLengthSamples(sha: string): number | undefined {
    const cached = this.cache?.get(sha) ?? this.buffers.get(sha)?.buffer;
    return cached?.length;
  }

  /**
   * Decode and cache a buffer. Pass `context.sampleRate` so AAC at 44.1 kHz is
   * resampled to the context (otherwise it plays ~9% fast). Reuse cache when
   * the stored buffer already matches the requested rate. Concurrent loads of
   * the same sha (prefetch + playNarration) share one decode.
   */
  async load(
    sha: string,
    uri: string,
    sampleRate?: number,
  ): Promise<BufferHandle> {
    this.requireContext();
    const cache = this.requireCache();

    const cached = cache.get(sha);
    if (cached) {
      if (sampleRate == null || cached.sampleRate === sampleRate) {
        const handle: InternalBuffer = {
          sha,
          durationMs: cached.duration * 1000,
          buffer: cached,
        };
        this.buffers.set(sha, handle);
        return { sha, durationMs: handle.durationMs };
      }
      cache.delete(sha);
      this.buffers.delete(sha);
      this.inflightLoads.delete(sha);
    } else {
      const pending = this.inflightLoads.get(sha);
      if (pending) return pending;
    }

    const decode = this.decodeIntoCache(sha, uri, sampleRate);
    this.inflightLoads.set(sha, decode);
    try {
      return await decode;
    } finally {
      this.inflightLoads.delete(sha);
    }
  }

  private async decodeIntoCache(
    sha: string,
    uri: string,
    sampleRate?: number,
  ): Promise<BufferHandle> {
    const cache = this.requireCache();
    // Release Android: decodeAudioData treats non-file:// strings as bundled
    // raw assets → "Could not read asset bytes". Pack local_uri is often a bare path.
    const input: string | number = /^\d+$/.test(uri)
      ? Number(uri)
      : uri.startsWith("file:") ||
          uri.startsWith("content:") ||
          uri.startsWith("http:") ||
          uri.startsWith("https:")
        ? uri
        : uri.startsWith("/")
          ? `file://${uri}`
          : `file:///${uri}`;
    // Pass context.sampleRate so decode resamples (omit → keeps file rate).
    const buffer = await decodeAudioData(input, sampleRate);
    cache.set(sha, buffer);
    const handle: InternalBuffer = {
      sha,
      durationMs: buffer.duration * 1000,
      buffer,
    };
    this.buffers.set(sha, handle);
    return { sha, durationMs: handle.durationMs };
  }

  /**
   * Pad (or trim) a decoded music-loop buffer to an exact whole-bar sample
   * count. Only touches buffers within MUSIC_PAD_MAX_DELTA_MS of a bar length
   * (never narration / beds / accents / cues — callers gate by role).
   */
  padBufferToExactBars(
    sha: string,
    opts: { tempoBpm: number; meterBeats?: number; maxBars?: number },
  ): BufferHandle | null {
    const ctx = this.context;
    const internal = this.buffers.get(sha);
    const cache = this.cache;
    if (!ctx || !internal || !cache) return null;
    const src = internal.buffer;
    const targetSamples = musicLoopPadTargetSamples({
      lengthSamples: src.length,
      sampleRate: src.sampleRate,
      tempoBpm: opts.tempoBpm,
      meterBeats: opts.meterBeats ?? 4,
      maxDeltaMs: MUSIC_PAD_MAX_DELTA_MS,
      maxBars: opts.maxBars ?? 16,
    });
    if (targetSamples == null || targetSamples === src.length) return null;
    const padded = ctx.createBuffer(
      src.numberOfChannels,
      targetSamples,
      src.sampleRate,
    );
    const copy = Math.min(src.length, targetSamples);
    for (let ch = 0; ch < src.numberOfChannels; ch += 1) {
      const from = src.getChannelData(ch);
      const to = padded.getChannelData(ch);
      to.set(from.subarray(0, copy));
    }
    cache.set(sha, padded);
    const handle: InternalBuffer = {
      sha,
      durationMs: padded.duration * 1000,
      buffer: padded,
    };
    this.buffers.set(sha, handle);
    return { sha, durationMs: handle.durationMs };
  }

  /**
   * Stem playhead vs bar-clock offset in ms (0 = in phase). Null if no group.
   *
   * After ExploringRuntime rebinds musicLoopAnchorSec to the loop's
   * startedAtSec, anchorSec === startedAtContextTime and this delta is ~0 by
   * construction (consistency check / log-only — not a drift meter; RNAA has
   * no BufferSource playback-position API beyond context time).
   */
  stemClockOffsetMs(
    groupId: string,
    anchorSec: number,
    nowSec?: number,
  ): number | null {
    const ctx = this.context;
    const group = this.resolveLoopGroup(groupId);
    if (!ctx || !group) return null;
    const stemId = group.stemVoiceIds[0];
    if (!stemId) return null;
    const voice = this.voices.get(stemId);
    if (!voice || !voice.looping) return null;
    const now = nowSec ?? ctx.currentTime;
    const loopLen = Math.max(
      1e-6,
      (voice.loopEndSec ?? voice.buffer.duration) -
        (voice.loopStartSec ?? 0),
    );
    const playhead =
      ((now - voice.startedAtContextTime) % loopLen + loopLen) % loopLen;
    const clockPhase =
      ((now - anchorSec) % loopLen + loopLen) % loopLen;
    let delta = playhead - clockPhase;
    if (delta > loopLen / 2) delta -= loopLen;
    if (delta < -loopLen / 2) delta += loopLen;
    return delta * 1000;
  }

  /** Native AudioContext for spike helpers (MediaElement bed). */
  getNativeContext(): AudioContext {
    return this.requireContext();
  }

  /** Bus gain node for attaching external sources (MediaElement). */
  getBusNode(bus: BusId): GainNode {
    const node = this.buses[bus];
    if (!node) throw new Error(`bus ${bus} missing`);
    return node;
  }

  playNarration(
    h: BufferHandle,
    meta: NowPlayingMeta,
    startAtMs?: number,
  ): VoiceHandle {
    // Stop the prior voice before unmuting. Remount-while-paused (resumeNow)
    // keeps master ~0 until here; cancelling first means no audible fade of
    // the old offset, then prepareNarrationStart restores output for startAtMs.
    this.ensureAudioContext();
    const ctx = this.requireContext();
    const internal = this.requireBuffer(h.sha);
    this.stopNarrationInternal(enforceMinFade(0));

    // C4: after Stop, context is suspended and master is ~0 — same as
    // prepareMixStart minus spike clock / tour bits.
    this.prepareNarrationStart();

    const gain = ctx.createGain();
    gain.gain.value = 1;
    gain.connect(this.buses.story!);

    const source = ctx.createBufferSource();
    source.buffer = internal.buffer;
    source.connect(gain);

    const offsetSec = Math.max(0, (startAtMs ?? 0) / 1000);
    const when = ctx.currentTime;
    const durationSec = internal.buffer.duration / Math.max(source.playbackRate.value, 0.01);
    const expectedEnd = when + durationSec - offsetSec;

    source.start(when, offsetSec);

    const voiceId = id("narration");
    const voice: VoiceState = {
      id: voiceId,
      kind: "narration",
      bus: "story",
      source,
      gain,
      startedAtContextTime: when,
      offsetSec,
      durationMs: internal.durationMs,
      paused: false,
      pauseOffsetSec: offsetSec,
      buffer: internal.buffer,
      meta,
      loopStartSec: 0,
      loopEndSec: internal.buffer.duration,
      looping: false,
      playbackRate: 1,
    };
    this.voices.set(voiceId, voice);
    this.ledger.create(voiceId, "narration", expectedEnd);
    this.ledger.markStarted(voiceId, when);

    this.narrationActive = true;
    this.applyDucking(DuckingPolicy.DUCK_ATTACK_MS);
    void this.showNotification(meta, "playing", offsetSec * 1000, internal.durationMs);

    // Tour auto-replay is spike-only (C1). Production never sets spikeMode.
    if (this.spikeMode) {
      this.tourNarrationTemplate = { h, meta };
      this.lastTourNarrationStartSec = when;
      console.log("[audio-spike] tourNarrationStart", { whenSec: when });
    }

    // RC6: explicit stop/replace must report "cancelled", never "ended".
    source.onended = () => {
      const live = this.voices.get(voiceId);
      const reason = live?.pendingReleaseReason ?? "ended";
      this.releaseVoice(voiceId, reason, { missedSweep: false });
      if (![...this.voices.values()].some((v) => v.kind === "narration")) {
        this.narrationActive = false;
        this.applyDucking(DuckingPolicy.DUCK_RELEASE_MS);
      }
      this.tick();
    };

    this.tick();
    return { id: voiceId };
  }

  pauseNarration(): void {
    void this.fadeMasterAndSuspend(250, "pause");
  }

  resumeNarration(): void {
    void this.resumeAfterFade(300, "play");
  }

  playOneShot(
    h: BufferHandle,
    p: {
      bus: BusId;
      gainDb: number;
      pan: number;
      rate: number;
      whenSec?: number;
    },
  ): VoiceHandle {
    const ctx = this.requireContext();
    if (!this.canAcceptOneShot()) {
      this.oneshotDropped += 1;
      console.warn("[audio-spike] oneshotDropped", {
        n: this.oneshotDropped,
        budget: this.voiceBudget,
      });
      return { id: `dropped-${this.oneshotDropped}` };
    }

    const internal = this.requireBuffer(h.sha);
    const bus = this.buses[p.bus];
    if (!bus) throw new Error(`Unknown bus ${p.bus}`);

    const gain = ctx.createGain();
    gain.gain.value = dbToGain(p.gainDb);
    const panner = ctx.createStereoPanner();
    panner.pan.value = Math.max(-1, Math.min(1, p.pan));
    gain.connect(panner);
    panner.connect(bus);

    const source = ctx.createBufferSource();
    source.buffer = internal.buffer;
    source.playbackRate.value = p.rate;
    source.connect(gain);

    const when =
      p.whenSec != null ? Math.max(p.whenSec, ctx.currentTime) : ctx.currentTime;
    const rate = Math.max(p.rate, 0.01);
    const durationSec = internal.buffer.duration / rate;
    const expectedEnd = when + durationSec;

    source.start(when);

    const voiceId = id("oneshot");
    const voice: VoiceState = {
      id: voiceId,
      kind: "oneshot",
      bus: p.bus,
      source,
      gain,
      panner,
      startedAtContextTime: when,
      offsetSec: 0,
      durationMs: internal.durationMs / rate,
      paused: false,
      pauseOffsetSec: 0,
      buffer: internal.buffer,
      loopStartSec: 0,
      loopEndSec: internal.buffer.duration,
      looping: false,
      playbackRate: rate,
    };
    this.voices.set(voiceId, voice);
    this.ledger.create(voiceId, "oneshot", expectedEnd);
    this.ledger.markStarted(voiceId, when);

    source.onended = () => {
      const reason = voice.pendingReleaseReason ?? "ended";
      this.releaseVoice(voiceId, reason, { missedSweep: false });
      this.tick();
    };

    this.tick();
    return { id: voiceId };
  }

  startLoopGroup(
    bus: BusId,
    stems: {
      h: BufferHandle;
      gainDb: number;
      loopStartMs: number;
      loopEndMs: number;
    }[],
    opts?: { whenSec?: number; fadeInMs?: number; id?: string },
  ): LoopGroupHandle {
    const ctx = this.requireContext();
    const busNode = this.buses[bus];
    if (!busNode) throw new Error(`Unknown bus ${bus}`);

    const when =
      opts?.whenSec != null
        ? Math.max(opts.whenSec, ctx.currentTime)
        : ctx.currentTime + 0.05;
    const logicalId = opts?.id ?? id("loop");
    const incarnation = mintVoiceIncarnation(
      logicalId,
      nextIncarnationSeq(this.incarnationCounters, logicalId),
    );
    const groupId = incarnation.id;
    const stemVoiceIds: string[] = [];
    const groupGain = ctx.createGain();
    const fadeInMs = opts?.fadeInMs;
    if (fadeInMs != null && fadeInMs > 0) {
      groupGain.gain.value = 0.0001;
      rampGainHeld(
        groupGain.gain,
        when,
        1,
        enforceMinFade(fadeInMs),
      );
    } else {
      groupGain.gain.value = 1;
    }
    groupGain.connect(busNode);
    let foundationPanner: StereoPannerNode | undefined;

    for (let i = 0; i < stems.length; i += 1) {
      const stem = stems[i]!;
      const internal = this.requireBuffer(stem.h.sha);
      const gain = ctx.createGain();
      gain.gain.value = dbToGain(stem.gainDb);
      if (i === 0) {
        foundationPanner = ctx.createStereoPanner();
        foundationPanner.pan.value = 0;
        gain.connect(foundationPanner);
        foundationPanner.connect(groupGain);
      } else {
        gain.connect(groupGain);
      }

      const source = ctx.createBufferSource();
      source.buffer = internal.buffer;
      source.loop = true;
      source.loopStart = stem.loopStartMs / 1000;
      source.loopEnd = stem.loopEndMs / 1000;
      source.connect(gain);
      source.start(when, stem.loopStartMs / 1000);

      const voiceId = incarnation.stemId(i);
      const voice: VoiceState = {
        id: voiceId,
        kind: "stem",
        bus,
        source,
        gain,
        startedAtContextTime: when,
        offsetSec: stem.loopStartMs / 1000,
        durationMs: internal.durationMs,
        paused: false,
        pauseOffsetSec: 0,
        buffer: internal.buffer,
        loopStartSec: stem.loopStartMs / 1000,
        loopEndSec: stem.loopEndMs / 1000,
        looping: true,
        playbackRate: 1,
      };
      // Ledger first — never leave an orphan voice map entry on duplicate create.
      this.ledger.create(voiceId, "stem", null);
      this.voices.set(voiceId, voice);
      stemVoiceIds.push(voiceId);
      this.ledger.markStarted(voiceId, when);

      source.onended = () => {
        const reason = voice.pendingReleaseReason ?? "ended";
        this.releaseVoice(voiceId, reason, { missedSweep: false });
        this.tick();
      };
    }

    const group: LoopGroupState = {
      id: groupId,
      bus,
      stemCount: stemVoiceIds.length,
      stemVoiceIds,
      startedAtContextTime: when,
      groupGain,
      foundationPanner,
    };
    this.loops.set(groupId, group);
    this.logicalCurrent.set(logicalId, groupId);
    this.tick();
    // Return incarnation id so apply/stop address this instance specifically.
    // startedAtSec is the real sample-0 time (may be later than requested whenSec).
    return {
      id: groupId,
      stemCount: stemVoiceIds.length,
      startedAtSec: when,
    };
  }

  crossfadeBed(
    bus: BusId,
    from: VoiceHandle | null,
    to: BufferHandle,
    p: {
      gainDb: number;
      fadeMs: number;
      loopStartMs: number;
      loopEndMs: number;
    },
  ): VoiceHandle {
    const ctx = this.requireContext();
    const busNode = this.buses[bus];
    if (!busNode) throw new Error(`Unknown bus ${bus}`);
    const internal = this.requireBuffer(to.sha);

    const gain = ctx.createGain();
    const toLinear = dbToGain(p.gainDb);
    gain.gain.value = 0.0001;
    gain.connect(busNode);

    const source = ctx.createBufferSource();
    source.buffer = internal.buffer;
    source.loop = true;
    source.loopStart = p.loopStartMs / 1000;
    source.loopEnd = p.loopEndMs / 1000;
    source.connect(gain);

    const when = ctx.currentTime;
    source.start(when, p.loopStartMs / 1000);

    const fadeSec = Math.max(enforceMinFade(p.fadeMs), 1) / 1000;
    const gainParam = gain.gain;
    if (typeof gainParam.setValueCurveAtTime === "function") {
      if (typeof gainParam.cancelAndHoldAtTime === "function") {
        gainParam.cancelAndHoldAtTime(when);
      } else {
        gainParam.cancelScheduledValues(when);
      }
      scheduleValueCurve(
        gainParam,
        equalPowerCurve(0.0001, toLinear),
        when,
        fadeSec,
      );
    } else {
      const steps = 32;
      for (let i = 0; i <= steps; i += 1) {
        const t = i / steps;
        const { toGain } = equalPowerCrossfade(t);
        const at = when + fadeSec * t;
        rampGainHeld(gainParam, at, Math.max(0.0001, toGain * toLinear), 0);
      }
    }

    if (from) {
      const fromVoice = this.voices.get(from.id);
      if (fromVoice) {
        const fromLinear = Math.max(0.0001, fromVoice.gain.gain.value);
        const fromParam = fromVoice.gain.gain;
        if (typeof fromParam.setValueCurveAtTime === "function") {
          if (typeof fromParam.cancelAndHoldAtTime === "function") {
            fromParam.cancelAndHoldAtTime(when);
          } else {
            fromParam.cancelScheduledValues(when);
          }
          scheduleValueCurve(
            fromParam,
            equalPowerCurve(fromLinear, 0.0001),
            when,
            fadeSec,
          );
        } else {
          const steps = 32;
          for (let i = 0; i <= steps; i += 1) {
            const t = i / steps;
            const { fromGain } = equalPowerCrossfade(t);
            rampGainHeld(
              fromParam,
              when + fadeSec * t,
              Math.max(0.0001, fromGain * fromLinear),
              0,
            );
          }
        }
        const stopAt = when + fadeSec + 0.05;
        fromVoice.pendingReleaseReason = "ended";
        this.ledger.setExpectedEnd(from.id, stopAt);
        try {
          fromVoice.source.stop(stopAt);
        } catch {
          this.releaseVoice(from.id, "ended", { missedSweep: false });
        }
      }
    }

    const voiceId = id("bed");
    const voice: VoiceState = {
      id: voiceId,
      kind: "bed",
      bus,
      source,
      gain,
      startedAtContextTime: when,
      offsetSec: p.loopStartMs / 1000,
      durationMs: internal.durationMs,
      paused: false,
      pauseOffsetSec: 0,
      buffer: internal.buffer,
      loopStartSec: p.loopStartMs / 1000,
      loopEndSec: p.loopEndMs / 1000,
      looping: true,
      playbackRate: 1,
    };
    this.voices.set(voiceId, voice);
    this.ledger.create(voiceId, "bed", null);
    this.ledger.markStarted(voiceId, when);

    source.onended = () => {
      const reason = voice.pendingReleaseReason ?? "ended";
      this.releaseVoice(voiceId, reason, { missedSweep: false });
      this.tick();
    };

    this.tick();
    return { id: voiceId };
  }

  /**
   * Fragment chord loop on the music bus (SOUND-V2 / ADR 0008).
   * Chain: source → gain → music (no panner / lowpass).
   */
  startChord(
    h: BufferHandle,
    p: {
      id?: string;
      gainDb: number;
      fadeMs?: number;
      whenSec?: number;
      barAtSec?: number;
    },
  ): VoiceHandle {
    const ctx = this.requireContext();
    const bus = this.buses.music;
    if (!bus) throw new Error("Unknown bus music");
    const internal = this.requireBuffer(h.sha);

    const fadeMs = p.fadeMs ?? CHORD_FADE_MS;
    const gain = ctx.createGain();
    gain.gain.value = 0.0001;

    const source = ctx.createBufferSource();
    source.buffer = internal.buffer;
    source.loop = true;
    source.connect(gain);
    gain.connect(bus);

    const when =
      p.whenSec != null
        ? Math.max(p.whenSec, ctx.currentTime)
        : ctx.currentTime;
    source.start(when);
    const target = Math.max(0.0001, dbToGain(p.gainDb));
    const fadeSec = enforceMinFade(fadeMs) / 1000;
    if (fadeSec > 0 && typeof gain.gain.setValueCurveAtTime === "function") {
      gain.gain.setValueAtTime(0.0001, when);
      scheduleValueCurve(
        gain.gain,
        equalPowerCurve(0.0001, target),
        when,
        fadeSec,
      );
    } else {
      rampGainHeld(gain.gain, when, target, enforceMinFade(fadeMs));
    }

    const logicalId = p.id ?? id("chord");
    const incarnation = mintVoiceIncarnation(
      logicalId,
      nextIncarnationSeq(this.incarnationCounters, logicalId),
    );
    const voiceId = incarnation.id;
    const voice: VoiceState = {
      id: voiceId,
      kind: "chord",
      bus: "music",
      source,
      gain,
      startedAtContextTime: when,
      offsetSec: 0,
      durationMs: internal.durationMs,
      paused: false,
      pauseOffsetSec: 0,
      buffer: internal.buffer,
      loopStartSec: 0,
      loopEndSec: internal.buffer.duration,
      looping: true,
      playbackRate: 1,
    };
    // Shared VoiceLedger has no "chord" kind yet — book as looping oneshot.
    this.ledger.create(voiceId, "oneshot", null);
    this.voices.set(voiceId, voice);
    this.ledger.markStarted(voiceId, when);
    this.logicalCurrent.set(logicalId, voiceId);

    source.onended = () => {
      const reason = voice.pendingReleaseReason ?? "ended";
      this.releaseVoice(voiceId, reason, { missedSweep: false });
      this.tick();
    };

    this.tick();
    return { id: voiceId };
  }

  updateChord(
    chordId: string,
    p: { gainDb: number; rampMs?: number },
  ): void {
    const ctx = this.context;
    const voice = this.voices.get(this.resolveVoiceId(chordId));
    if (!ctx || !voice || (voice.kind !== "chord" && voice.kind !== "beacon")) {
      return;
    }
    const rampMs = p.rampMs ?? CHORD_GAIN_RAMP_MS;
    rampGainHeld(
      voice.gain.gain,
      ctx.currentTime,
      Math.max(0.0001, dbToGain(p.gainDb)),
      enforceMinFade(rampMs),
    );
  }

  stopChord(
    chordId: string,
    fadeMs: number = CHORD_FADE_MS,
    whenSec?: number,
  ): void {
    const ctx = this.context;
    const instanceId = this.resolveVoiceId(chordId);
    const voice = this.voices.get(instanceId);
    if (!ctx || !voice) {
      this.stop({ id: instanceId }, fadeMs, whenSec);
      return;
    }
    const now = ctx.currentTime;
    const when = whenSec != null ? Math.max(whenSec, now) : now;
    const fadeSec = enforceMinFade(fadeMs) / 1000;
    const g = voice.gain.gain;
    if (typeof g.cancelAndHoldAtTime === "function") {
      g.cancelAndHoldAtTime(now);
    } else {
      g.cancelScheduledValues(now);
      g.setValueAtTime(Math.max(g.value, 0.0001), now);
    }
    const from = Math.max(g.value, 0.0001);
    if (when > now) {
      g.setValueAtTime(from, when);
    }
    if (fadeSec > 0 && typeof g.setValueCurveAtTime === "function") {
      scheduleValueCurve(
        g,
        equalPowerCurve(from, 0.0001),
        when,
        fadeSec,
      );
    } else {
      g.linearRampToValueAtTime(0.0001, when + fadeSec);
    }
    voice.pendingReleaseReason = "cancelled";
    const stopAt = when + fadeSec + 0.05;
    this.ledger.setExpectedEnd(instanceId, stopAt);
    this.clearLogicalIfCurrent(chordId, instanceId);
    try {
      voice.source.stop(stopAt);
    } catch {
      this.releaseVoice(instanceId, "cancelled", { missedSweep: false });
    }
    this.tick();
  }

  setLoopGroupGain(groupId: string, gainDb: number, rampMs: number): void {
    const ctx = this.requireContext();
    const group = this.resolveLoopGroup(groupId);
    if (!group) return;
    rampGainHeld(
      group.groupGain.gain,
      ctx.currentTime,
      dbToGain(gainDb),
      enforceMinFade(rampMs),
    );
  }

  scheduleSwells(segments: SwellSegment[]): void {
    this.cancelSwells();
    const ctx = this.requireContext();
    const swell = this.swellGain;
    if (!swell) return;
    this.swellGen += 1;
    for (const seg of segments) {
      const when = Math.max(seg.startSec, ctx.currentTime);
      const attack = seg.attackMs / 1000;
      const hold = seg.holdMs / 1000;
      const release = seg.releaseMs / 1000;
      const lift = dbToGain(seg.liftDb);
      const g = swell.gain;
      g.setValueAtTime(1, when);
      g.linearRampToValueAtTime(lift, when + attack);
      g.setValueAtTime(lift, when + attack + hold);
      g.linearRampToValueAtTime(1, when + attack + hold + release);
    }
  }

  cancelSwells(): void {
    const ctx = this.context;
    const swell = this.swellGain;
    if (!ctx || !swell) return;
    this.swellGen += 1;
    const g = swell.gain;
    g.cancelScheduledValues(ctx.currentTime);
    g.setValueAtTime(1, ctx.currentTime);
    // Never touch the music-bus ducking automation.
  }

  kickFoundationWobble(
    groupId: string,
    p: { peakPan: number; settleMs: number },
  ): void {
    const ctx = this.requireContext();
    const group = this.resolveLoopGroup(groupId);
    const panner = group?.foundationPanner;
    if (!panner) return;
    const when = ctx.currentTime;
    const settle = Math.max(0.05, p.settleMs / 1000);
    const fromPan = panner.pan.value;
    cancelActiveCurveAndHold(panner.pan, when);
    const curve = foundationWobblePanCurve({
      fromPan,
      peakPan: p.peakPan,
      settleMs: p.settleMs,
      sampleCount: 64,
    });
    scheduleValueCurve(panner.pan, curve, when, settle);
  }

  cancelScheduledLoopGroup(id: string): void {
    const ctx = this.context;
    const group = this.resolveLoopGroup(id);
    if (!ctx || !group) return;
    if (!(group.startedAtContextTime > ctx.currentTime)) return;
    for (const stemId of [...group.stemVoiceIds]) {
      const voice = this.voices.get(stemId);
      if (!voice) continue;
      voice.pendingReleaseReason = "cancelled";
      try {
        voice.source.stop(ctx.currentTime);
      } catch {
        this.releaseVoice(stemId, "cancelled", { missedSweep: false });
      }
    }
    this.clearLogicalIfCurrent(id, group.id);
    this.loops.delete(group.id);
    this.tick();
  }

  /** @deprecated SOUND-V2 — wraps startChord (music bus, no pan/filter). */
  startBeacon(
    h: BufferHandle,
    p: { id?: string; gainDb: number; pan?: number; lowpassHz?: number },
  ): VoiceHandle {
    return this.startChord(h, { id: p.id, gainDb: p.gainDb });
  }

  /** @deprecated SOUND-V2 — wraps updateChord. */
  updateBeacon(
    beaconId: string,
    p: { gainDb: number; pan?: number; lowpassHz?: number },
  ): void {
    this.updateChord(beaconId, { gainDb: p.gainDb });
  }

  /** @deprecated SOUND-V2 — wraps stopChord. */
  stopBeacon(beaconId: string, fadeMs: number): void {
    this.stopChord(beaconId, fadeMs);
  }

  setGain(
    target: VoiceHandle | LoopGroupHandle | BusId,
    gainDb: number,
    rampMs: number,
  ): void {
    const ctx = this.requireContext();
    const linear = dbToGain(gainDb);
    const ramp = enforceMinFade(rampMs);

    if (typeof target === "string") {
      const bus = this.buses[target];
      if (!bus) throw new Error(`Unknown bus ${target}`);
      rampGainHeld(bus.gain, ctx.currentTime, linear, ramp);
      return;
    }

    if ("stemCount" in target) {
      const group = this.resolveLoopGroup(target.id);
      if (!group) return;
      for (const stemId of group.stemVoiceIds) {
        const voice = this.voices.get(stemId);
        if (voice) {
          rampGainHeld(voice.gain.gain, ctx.currentTime, linear, ramp);
        }
      }
      return;
    }

    const voice = this.voices.get(this.resolveVoiceId(target.id));
    if (!voice) return;
    rampGainHeld(voice.gain.gain, ctx.currentTime, linear, ramp);
  }

  setStemGain(
    group: LoopGroupHandle,
    index: number,
    gainDb: number,
    rampMs: number,
  ): void {
    const ctx = this.requireContext();
    const g = this.resolveLoopGroup(group.id);
    if (!g) return;
    const stemId = g.stemVoiceIds[index];
    if (!stemId) return;
    const voice = this.voices.get(stemId);
    if (!voice) return;
    rampGainHeld(
      voice.gain.gain,
      ctx.currentTime,
      dbToGain(gainDb),
      enforceMinFade(rampMs),
    );
  }

  stop(
    target: VoiceHandle | LoopGroupHandle,
    fadeMs: number,
    whenSec?: number,
  ): void {
    const ctx = this.requireContext();
    // fadeMs 0 is intentional for audio-clock hard stops after a prior gain fade.
    const fade = fadeMs <= 0 ? 0 : enforceMinFade(fadeMs);
    const now = ctx.currentTime;
    const when = whenSec != null ? Math.max(whenSec, now) : now;

    if ("stemCount" in target) {
      const group = this.resolveLoopGroup(target.id);
      if (!group) return;
      const stopAt = when + fade / 1000 + 0.05;
      this.clearLogicalIfCurrent(target.id, group.id);
      for (const stemId of group.stemVoiceIds) {
        const voice = this.voices.get(stemId);
        if (!voice) continue;
        const g = voice.gain.gain;
        g.cancelScheduledValues(now);
        g.setValueAtTime(g.value, now);
        if (when > now) {
          g.setValueAtTime(g.value, when);
        }
        if (fade > 0) {
          g.linearRampToValueAtTime(0.0001, when + fade / 1000);
        } else {
          g.setValueAtTime(0.0001, when);
        }
        voice.pendingReleaseReason = "cancelled";
        this.ledger.setExpectedEnd(stemId, stopAt);
        try {
          voice.source.stop(stopAt);
        } catch {
          this.releaseVoice(stemId, "cancelled", { missedSweep: false });
        }
      }
      const pending = group.stemVoiceIds.filter((sid) => this.voices.has(sid));
      if (pending.length === 0) {
        this.loops.delete(group.id);
      } else {
        const lastStem = pending[pending.length - 1];
        const v = lastStem ? this.voices.get(lastStem) : undefined;
        if (v) {
          const prevOnEnded = v.source.onended;
          v.source.onended = (ev) => {
            prevOnEnded?.(ev);
            if (!group.stemVoiceIds.some((sid) => this.voices.has(sid))) {
              this.loops.delete(group.id);
            }
          };
        }
      }
      this.tick();
      return;
    }

    const instanceId = this.resolveVoiceId(target.id);
    const voice = this.voices.get(instanceId);
    if (!voice) return;
    const reason = "cancelled";
    const g = voice.gain.gain;
    g.cancelScheduledValues(now);
    g.setValueAtTime(g.value, now);
    if (when > now) {
      g.setValueAtTime(g.value, when);
    }
    g.linearRampToValueAtTime(0.0001, when + fade / 1000);
    voice.pendingReleaseReason = reason;
    const stopAt = when + fade / 1000 + 0.05;
    this.ledger.setExpectedEnd(instanceId, stopAt);
    this.clearLogicalIfCurrent(target.id, instanceId);
    try {
      voice.source.stop(stopAt);
    } catch {
      this.releaseVoice(instanceId, reason, { missedSweep: false });
    }
    if (voice.kind === "narration") {
      this.narrationActive = false;
      this.applyDucking(DuckingPolicy.DUCK_RELEASE_MS);
    }
    this.tick();
  }

  onRouteChange(cb: (route: AudioRoute) => void): Unsubscribe {
    this.routeSubs.add(cb);
    return () => this.routeSubs.delete(cb);
  }

  onInterruption(cb: (e: "began" | "ended") => void): Unsubscribe {
    this.interruptionSubs.add(cb);
    return () => this.interruptionSubs.delete(cb);
  }

  onNarrationProgress(
    cb: (p: { positionMs: number; durationMs: number }) => void,
  ): Unsubscribe {
    this.progressSubs.add(cb);
    return () => this.progressSubs.delete(cb);
  }

  onRemoteCommand(
    cb: (
      c:
        | "play"
        | "pause"
        | "skipForward"
        | "skipBackward"
        | "next"
        | "stopExploring",
    ) => void,
  ): Unsubscribe {
    this.remoteSubs.add(cb);
    return () => this.remoteSubs.delete(cb);
  }

  getMasterGainLinear(): number {
    return this.master?.gain.value ?? this.unduckedMasterLinear;
  }

  /**
   * Master-bus RMS in dBFS over a rolling ~1.5 s window (listening pass).
   * Reports −100 only when the whole window is silent — short pauses between
   * phrases no longer snap `out=` to −100 while narration is audible.
   */
  getOutputLevelDb(): number | null {
    const analyser = this.analyser;
    const buf = this.analyserTimeDomain;
    if (!analyser || !buf) return null;
    analyser.getFloatTimeDomainData(buf);
    return this.outputLevelMeter.pushTimeDomain(Date.now(), buf);
  }

  getNarrationDiag(): {
    id: string;
    paused: boolean;
    positionMs: number;
  } | null {
    const narration = [...this.voices.values()].find(
      (v) => v.kind === "narration",
    );
    if (!narration) return null;
    const ctx = this.context;
    let positionMs = narration.pauseOffsetSec * 1000;
    if (!narration.paused && ctx) {
      positionMs =
        (narration.offsetSec +
          (ctx.currentTime - narration.startedAtContextTime)) *
        1000;
    }
    return {
      id: narration.id,
      paused: narration.paused,
      positionMs,
    };
  }

  getDiagnostics(): EngineDiagnostics {
    const ctx = this.context;
    const uptimeMs = Date.now() - this.initWallMs;
    const narration = [...this.voices.values()].find(
      (v) => v.kind === "narration",
    );

    let narrationPositionMs: number | undefined;
    if (narration && ctx) {
      if (narration.paused) {
        narrationPositionMs = narration.pauseOffsetSec * 1000;
      } else {
        narrationPositionMs =
          (narration.offsetSec +
            (ctx.currentTime - narration.startedAtContextTime)) *
          1000;
      }
    }

    const loopGroups = [...this.loops.values()].map((g) => {
      const stemPositionsMs = g.stemVoiceIds.map((stemId) => {
        const stem = this.voices.get(stemId);
        if (!stem || !ctx) return 0;
        const elapsed = Math.max(0, ctx.currentTime - g.startedAtContextTime);
        const loopLen = Math.max(
          0.001,
          stem.loopEndSec - stem.loopStartSec,
        );
        const pos = stem.loopStartSec + (elapsed % loopLen);
        return pos * 1000;
      });
      return {
        id: g.id,
        stemPositionsMs,
        maxStemDriftMs: null as number | null,
      };
    });

    let contextTimeMs: number | undefined;
    let wallElapsedMs: number | undefined;
    let clockGapMs: number | undefined;
    if (ctx && this.mixWallStartMs != null && this.mixContextStartSec != null) {
      contextTimeMs = ctx.currentTime * 1000;
      wallElapsedMs = Date.now() - this.mixWallStartMs;
      const contextElapsedMs =
        (ctx.currentTime - this.mixContextStartSec) * 1000;
      clockGapMs = wallElapsedMs - contextElapsedMs;
    }

    const stats = this.ledger.getStats();
    const pendingOneShots = ctx
      ? this.ledger.pendingOneShotCount(ctx.currentTime)
      : 0;

    return {
      uptimeMs,
      activeVoices: this.countActiveVoices(),
      loopGroups,
      narrationPositionMs,
      route: this.route,
      decodedBytes: this.cache?.decodedBytes ?? 0,
      cacheEvictions: this.cache?.cacheEvictions ?? 0,
      contextTimeMs,
      wallElapsedMs,
      clockGapMs,
      contextState: ctx?.state,
      appState: this.appState,
      notificationVisible: this.notificationVisible,
      scheduledAheadMs: this.computeScheduledAheadMs(ctx),
      pendingOneShots,
      nodesCreated: stats.created,
      nodesReleased: stats.released,
      missedEnded: stats.missedEnded,
      oneshotDropped: this.oneshotDropped,
      clockRate: this.clockRate,
      focusHeld: this.focusHeld,
      audioHealth: this.audioHealth,
    };
  }

  async dispose(): Promise<void> {
    this.disposed = true;
    this.mixActive = false;
    this.appStateSub?.remove();
    this.appStateSub = null;
    await this.endMixSession();
    this.setNotificationVisible(false);

    for (const voiceId of [...this.voices.keys()]) {
      this.releaseVoice(voiceId, "cancelled", { missedSweep: false });
    }
    this.loops.clear();
    this.heartbeatIds.clear();
    this.cache?.clear();
    this.cache = null;
    this.inflightLoads.clear();
    this.buffers.clear();

    if (this.context) {
      try {
        await this.context.close();
      } catch {
        // ignore
      }
    }
    this.context = null;
    this.master = null;
    this.analyser = null;
    this.analyserTimeDomain = null;
    this.buses = {};
    this.swellGain = null;
    this.silentBuffer = null;
    this.sessionWired = false;
    this.outputLevelMeter.clear();
  }

  // --- internals -----------------------------------------------------------

  private countActiveVoices(): number {
    let n = 0;
    for (const v of this.voices.values()) {
      if (v.kind !== "heartbeat") n += 1;
    }
    return n;
  }

  private scheduleHeartbeat(endSec: number): void {
    const ctx = this.requireContext();
    const master = this.master!;
    const buffer = this.silentBuffer!;
    const dur = buffer.duration;
    const startSec = Math.max(ctx.currentTime, endSec - dur);
    const gain = ctx.createGain();
    gain.gain.value = 0.0001;
    gain.connect(master);
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.connect(gain);
    source.start(startSec, 0, dur);

    const voiceId = id("hb");
    const voice: VoiceState = {
      id: voiceId,
      kind: "heartbeat",
      bus: "ui",
      source,
      gain,
      startedAtContextTime: startSec,
      offsetSec: 0,
      durationMs: dur * 1000,
      paused: false,
      pauseOffsetSec: 0,
      buffer,
      loopStartSec: 0,
      loopEndSec: dur,
      looping: false,
      playbackRate: 1,
    };
    this.voices.set(voiceId, voice);
    this.heartbeatIds.add(voiceId);
    this.ledger.create(voiceId, "heartbeat", endSec);
    this.ledger.markStarted(voiceId, startSec);

    source.onended = () => {
      this.heartbeatIds.delete(voiceId);
      this.releaseVoice(voiceId, "ended", { missedSweep: false });
      this.tick();
    };
  }

  private tick(): void {
    if (this.ticking || this.disposed) return;
    this.ticking = true;
    try {
      const ctx = this.context;
      if (!ctx) return;
      const now = ctx.currentTime;

      const stale = this.ledger.releaseIfPast(now, 0.5);
      for (const voiceId of stale) {
        this.releaseVoice(voiceId, "ended", { missedSweep: true });
      }

      this.emitNarrationProgress();
      this.updateClockDiagnostics(now);
      this.maybeRunTourLoop(now);
      this.maybeEmitSettled();

      for (const cb of this.tickSubs) cb(now);

      if (this.mixActive || this.settledPending || this.sessionClockActive) {
        this.ensureHeartbeats();
      }
    } finally {
      this.ticking = false;
    }
  }

  /** Non-heartbeat live voices remaining (audible mix). */
  private nonHeartbeatLiveCount(): number {
    let n = 0;
    for (const v of this.voices.values()) {
      if (v.kind !== "heartbeat") n += 1;
    }
    return n;
  }

  private maybeEmitSettled(): void {
    if (!this.settledPending || this.settledEmitted) return;
    if (this.nonHeartbeatLiveCount() > 0) return;
    this.settledEmitted = true;
    this.settledPending = false;
    const d = this.getDiagnostics();
    console.log("[audio-spike] settled", {
      activeVoices: d.activeVoices,
      nodesCreated: d.nodesCreated,
      nodesReleased: d.nodesReleased,
      heartbeats: this.heartbeatIds.size,
    });
    for (const cb of this.settledSubs) cb(d);
  }

  private maybeRunTourLoop(nowSec: number): void {
    if (
      !shouldRunTourLoop(
        this.spikeMode,
        this.mixActive,
        this.tourNarrationTemplate != null,
      )
    ) {
      return;
    }
    if (nowSec - this.lastTourNarrationStartSec < TOUR_NARRATION_PERIOD_SEC) {
      return;
    }
    const template = this.tourNarrationTemplate;
    if (!template) return;
    console.log("[audio-spike] tourNarrationRestart", { atSec: nowSec });
    this.playNarration(template.h, template.meta, 0);
  }

  private updateClockDiagnostics(nowSec: number): void {
    const wallNow = Date.now();
    if (
      this.clockWindowWallStartMs == null ||
      this.clockWindowContextStartSec == null
    ) {
      this.clockWindowWallStartMs = wallNow;
      this.clockWindowContextStartSec = nowSec;
      return;
    }
    const wallDelta = wallNow - this.clockWindowWallStartMs;
    if (wallDelta < CLOCK_WINDOW_MS) return;

    const ctxDelta = nowSec - this.clockWindowContextStartSec;
    if (wallDelta > 0 && ctxDelta >= 0) {
      const rate = (ctxDelta * 1000) / wallDelta;
      this.clockRate = rate;
      if (rate < 0.98) {
        this.clockRateLowWindows += 1;
      } else {
        this.clockRateLowWindows = 0;
      }
      if (this.clockRateLowWindows >= 2) {
        this.audioHealth = "degraded";
        console.warn("[audio-spike] audioHealth: degraded", { clockRate: rate });
      } else {
        this.audioHealth = "ok";
      }
    }
    this.clockWindowWallStartMs = wallNow;
    this.clockWindowContextStartSec = nowSec;
  }

  /** Resolve a logical or incarnation id to the live voice map key. */
  private resolveVoiceId(id: string): string {
    if (this.voices.has(id)) return id;
    return this.logicalCurrent.get(logicalVoiceId(id)) ?? id;
  }

  private resolveLoopGroup(id: string): LoopGroupState | undefined {
    const direct = this.loops.get(id);
    if (direct) return direct;
    const current = this.logicalCurrent.get(logicalVoiceId(id));
    return current ? this.loops.get(current) : undefined;
  }

  /** Drop logical→current when stopping this instance (remount may already own it). */
  private clearLogicalIfCurrent(requestedId: string, instanceId: string): void {
    const logical = logicalVoiceId(requestedId);
    if (this.logicalCurrent.get(logical) === instanceId) {
      this.logicalCurrent.delete(logical);
    }
  }

  /**
   * Idempotent voice teardown: disconnect nodes, ledger release, single voiceEnded.
   * M6: delay disconnect until onEnded, or ≥1 quantum after stop.
   */
  private releaseVoice(
    voiceId: string,
    reason: "ended" | "cancelled",
    opts: { missedSweep: boolean },
  ): void {
    const voice = this.voices.get(voiceId);
    if (!voice) {
      this.ledger.markReleased(voiceId);
      return;
    }

    const marked = this.ledger.markReleased(voiceId);
    if (!marked) {
      return;
    }
    this.clearLogicalIfCurrent(voiceId, voiceId);
    if (opts.missedSweep) {
      this.ledger.recordMissedEnded(1);
    }

    voice.source.onended = null;
    try {
      voice.source.stop();
    } catch {
      // already stopped / never started
    }

    this.voices.delete(voiceId);
    if (voice.kind === "heartbeat") {
      this.heartbeatIds.delete(voiceId);
    }

    const sampleRate = this.context?.sampleRate;
    const quantumMs =
      sampleRate != null && sampleRate > 0
        ? Math.max(5, Math.ceil((1000 * 128) / sampleRate))
        : 10;
    const delayMs = reason === "ended" ? 0 : quantumMs;
    const disconnect = () => {
      try {
        voice.source.disconnect();
      } catch {
        // ignore
      }
      try {
        voice.gain.disconnect();
      } catch {
        // ignore
      }
      if (voice.panner) {
        try {
          voice.panner.disconnect();
        } catch {
          // ignore
        }
      }
    };
    if (delayMs <= 0) disconnect();
    else setTimeout(disconnect, delayMs);

    const emitReason = reason === "cancelled" ? "cancelled" : "ended";
    const payload = {
      voiceId,
      kind: voice.kind,
      appState: this.appState,
      reason: emitReason as "ended" | "cancelled",
    };
    for (const cb of this.voiceEndedSubs) cb(payload);
  }

  private requireContext(): AudioContext {
    if (this.disposed) throw new Error("AudioEngine disposed");
    return this.ensureAudioContext();
  }

  private requireCache(): BufferLruCache {
    if (!this.cache) {
      throw new Error("AudioEngine not initialized");
    }
    return this.cache;
  }

  private requireBuffer(sha: string): InternalBuffer {
    const b = this.buffers.get(sha) ?? (() => {
      const cached = this.requireCache().get(sha);
      if (!cached) return undefined;
      const handle: InternalBuffer = {
        sha,
        durationMs: cached.duration * 1000,
        buffer: cached,
      };
      this.buffers.set(sha, handle);
      return handle;
    })();
    if (!b) throw new Error(`Buffer not loaded: ${sha}`);
    return b;
  }

  private setNotificationVisible(visible: boolean): void {
    if (this.notificationVisible === visible) return;
    this.notificationVisible = visible;
    for (const cb of this.notificationSubs) cb(visible);
  }

  private computeScheduledAheadMs(ctx: AudioContext | null): number {
    if (!ctx) return 0;
    let maxWhen = 0;
    for (const voice of this.voices.values()) {
      if (voice.kind !== "oneshot") continue;
      if (voice.startedAtContextTime > ctx.currentTime) {
        maxWhen = Math.max(maxWhen, voice.startedAtContextTime);
      }
    }
    if (maxWhen <= 0) return 0;
    return Math.max(0, (maxWhen - ctx.currentTime) * 1000);
  }

  private applyDucking(rampMs: number): void {
    if (!this.context) return;
    const levels = DuckingPolicy.computeDuckingLevels({
      narrationActive: this.narrationActive,
      route: this.route,
    });
    const ramp = enforceMinFade(rampMs);
    const now = this.context.currentTime;
    for (const bus of Object.keys(levels.busDb) as BusId[]) {
      const node = this.buses[bus];
      if (!node) continue;
      rampGainHeld(node.gain, now, dbToGain(levels.busDb[bus]), ramp);
    }
  }

  private stopNarrationInternal(fadeMs: number): void {
    for (const voice of [...this.voices.values()]) {
      if (voice.kind !== "narration") continue;
      this.stop({ id: voice.id }, fadeMs);
    }
  }

  private wireSessionController(): void {
    this.session.setEffectHandler((effect) => {
      void this.applyFocusEffect(effect);
    });
    // Play/pause audio work is done by the focus effect from userPlay/userPause.
    // F6: ExploringRuntime subscribes via onRemoteCommand — do not let it overwrite this.
    this.session.setRemoteHandler(async (command) => {
      if (command === "play") {
        for (const cb of this.remoteSubs) cb("play");
        return;
      }
      if (command === "pause") {
        for (const cb of this.remoteSubs) cb("pause");
        return;
      }
      if (command === "skipBack") {
        this.skipNarrationBack(10_000);
        for (const cb of this.remoteSubs) cb("skipBackward");
        return;
      }
      if (command === "stopExploring") {
        for (const cb of this.remoteSubs) cb("stopExploring");
      }
    });
    this.session.setBusyHandler((state) => {
      this.sessionBusy = state;
      for (const cb of this.busySubs) cb(state);
    });
    this.session.setRouteHandler((e) => {
      const next = (e.route === "headphones" ||
      e.route === "bluetooth" ||
      e.route === "speaker"
        ? e.route
        : "unknown") as AudioRoute;
      this.route = next;
      this.lastDevicesInfo = e;
      console.log("[audio-spike] route", e);
      this.applyDucking(300);
      for (const cb of this.routeSubs) cb(next);
      this.tick();
    });
  }

  private async applyFocusEffect(effect: FocusEffect): Promise<void> {
    console.log("[audio-spike] focusEffect", effect, {
      mode: this.session.getMode(),
    });
    switch (effect.type) {
      case "fadeSuspend": {
        for (const cb of this.interruptionSubs) cb("began");
        // Keep Media3 FGS through suspendedTransient (call / LOSS_TRANSIENT).
        // Hard LOSS / user pause / noisy demote via update("paused").
        const demoteSession = shouldDemoteSessionOnSuspend(
          this.session.getMode(),
        );
        await this.fadeMasterAndSuspend(250, "focus-suspend", {
          demoteSession,
        });
        break;
      }
      case "resumeFadeIn":
        for (const cb of this.interruptionSubs) cb("ended");
        await this.resumeAfterFade(effect.ms, "focus-gain");
        break;
      case "duck":
        this.applyMasterDuck(effect.db);
        break;
      case "unduck":
        this.applyMasterDuck(0);
        break;
      case "denyPlay":
        this.sessionBusy = "audioBusy";
        for (const cb of this.busySubs) cb("audioBusy");
        break;
      case "noop":
        break;
    }
    this.tick();
  }

  private applyMasterDuck(db: number): void {
    const master = this.master;
    const ctx = this.context;
    if (!master || !ctx) return;
    this.duckFactor = db === 0 ? 1 : dbToGain(db);
    const target = Math.max(0.0001, this.unduckedMasterLinear * this.duckFactor);
    rampGainHeld(master.gain, ctx.currentTime, target, 80);
  }

  /**
   * C4 narration start: focus first, resume if suspended, restore master gain.
   * Sync gain restore so the voice is audible as soon as the context runs;
   * resume is async (stop-all may still be settling).
   */
  private prepareNarrationStart(): void {
    this.ensureAudioContext();
    this.requestFocus();
    void this.resumeContextIfSuspended();
    this.restoreMasterGain();
  }

  /** Wait out a pending suspend, then resume — no focus, no master gain. */
  private async resumeContextIfSuspended(): Promise<void> {
    const ctx = this.context;
    if (!ctx) return;
    // stop-all schedules suspend on a silent source's onended; don't race it.
    const deadline = Date.now() + 2000;
    while (this.suspendPending && Date.now() < deadline) {
      await new Promise<void>((r) => setTimeout(r, 20));
    }
    if (ctx.state === "suspended") {
      try {
        await ctx.resume();
      } catch (err) {
        console.warn("[audio] resumeContextIfSuspended failed", err);
      }
    }
  }

  /** fadeMasterAndSuspend leaves master near 0; resume alone stays muted. */
  private restoreMasterGain(): void {
    const ctx = this.context;
    const master = this.master;
    if (!ctx || !master) return;
    this.unduckedMasterLinear = 1;
    this.duckFactor = 1;
    rampGainHeld(master.gain, ctx.currentTime, 1, 0);
  }

  private async fadeMasterAndSuspend(
    fadeMs: number,
    reason: string,
    opts: { demoteSession?: boolean } = {},
  ): Promise<void> {
    const ctx = this.context;
    const master = this.master;
    if (!ctx || !master || this.suspendPending) return;
    this.suspendPending = true;
    const demoteSession = opts.demoteSession !== false;

    console.log("[audio-spike] fadeMasterAndSuspend", {
      reason,
      fadeMs,
      demoteSession,
    });
    const fade = enforceMinFade(fadeMs);
    const now = ctx.currentTime;
    const end = now + fade / 1000;

    const narration = [...this.voices.values()].find(
      (v) => v.kind === "narration",
    );
    if (narration && !narration.paused) {
      narration.pauseOffsetSec =
        narration.offsetSec +
        (ctx.currentTime - narration.startedAtContextTime);
      narration.paused = true;
    }

    rampGainHeld(master.gain, now, 0.0001, fade);
    this.scheduleSuspendAt(end);
    const positionMs = narration
      ? narration.pauseOffsetSec * 1000
      : this.getDiagnostics().narrationPositionMs ?? 0;
    // Transient interruptions keep playWhenReady so Media3 does not demote FGS.
    if (demoteSession) {
      await this.showNotification(
        narration?.meta ?? { title: "InTell audio spike", artist: "Test" },
        "paused",
        positionMs,
        narration?.durationMs ?? 0,
      );
    }
  }

  private scheduleSuspendAt(endSec: number): void {
    const ctx = this.context;
    const master = this.master;
    const buffer = this.silentBuffer;
    if (!ctx || !master || !buffer) return;

    const dur = buffer.duration;
    const startSec = Math.max(ctx.currentTime, endSec - dur);
    const gain = ctx.createGain();
    gain.gain.value = 0.0001;
    gain.connect(master);
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.connect(gain);
    source.start(startSec, 0, dur);

    source.onended = () => {
      try {
        gain.disconnect();
        source.disconnect();
      } catch {
        // ignore
      }
      // Fades should have finished with this silent source. Release any
      // non-heartbeat that missed onEnded before we freeze the clock.
      if (this.settledPending) {
        for (const voice of [...this.voices.values()]) {
          if (voice.kind === "heartbeat") continue;
          this.releaseVoice(voice.id, "ended", { missedSweep: true });
        }
        this.maybeEmitSettled();
      }
      void ctx.suspend().finally(() => {
        this.suspendPending = false;
        this.tick();
      });
    };
  }

  private async resumeAfterFade(
    fadeMs: number,
    reason: string,
  ): Promise<void> {
    const ctx = this.context;
    const master = this.master;
    if (!ctx || !master) return;

    console.log("[audio-spike] resumeAfterFade", { reason, fadeMs });
    const focused = await this.session.requestFocus();
    if (!focused) {
      this.focusHeld = false;
      this.sessionBusy = "audioBusy";
      for (const cb of this.busySubs) cb("audioBusy");
      console.warn("[audio-spike] resume denied — audio busy");
      return;
    }
    this.focusHeld = true;

    try {
      await ctx.resume();
    } catch (err) {
      console.warn("[audio-spike] resume failed", err);
    }
    // Native Log.i survives release stripping of console.log (review 3).
    await this.session.logContextState(ctx.state);

    const now = ctx.currentTime;
    this.unduckedMasterLinear = 1;
    this.duckFactor = 1;
    rampGainHeld(master.gain, now, 0.0001, 0);

    const fade = enforceMinFade(fadeMs);
    rampGainHeld(master.gain, now, 1, fade);

    const narration = [...this.voices.values()].find(
      (v) => v.kind === "narration",
    );
    if (narration?.paused) {
      narration.startedAtContextTime = ctx.currentTime;
      narration.offsetSec = narration.pauseOffsetSec;
      narration.paused = false;
    }
    await this.showNotification(
      narration?.meta ?? { title: "InTell audio spike", artist: "Test" },
      "playing",
      (narration?.pauseOffsetSec ?? 0) * 1000,
      narration?.durationMs ?? 0,
    );
    this.tick();
  }

  private async showNotification(
    meta: NowPlayingMeta,
    state: "playing" | "paused",
    _elapsedMs: number,
    _durationMs: number,
  ): Promise<void> {
    try {
      if (!this.session.isStarted()) {
        // Session not yet started (pre-mix); nothing to update.
        return;
      }
      await this.session.update(
        { title: meta.title, artist: meta.artist },
        state,
      );
      this.setNotificationVisible(true);
    } catch (err) {
      console.warn("[audio-spike] session update failed", err);
    }
  }

  private emitNarrationProgress(): void {
    const d = this.getDiagnostics();
    if (d.narrationPositionMs == null) return;
    const narration = [...this.voices.values()].find(
      (v) => v.kind === "narration",
    );
    if (!narration) return;
    for (const cb of this.progressSubs) {
      cb({
        positionMs: d.narrationPositionMs,
        durationMs: narration.durationMs,
      });
    }
  }
}