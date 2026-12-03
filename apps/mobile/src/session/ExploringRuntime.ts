/**
 * Wires session shell, effects, location, director, engine, and audio-session (M6 review 1).
 */
import { AppState, type AppStateStatus } from "react-native";
import * as Haptics from "expo-haptics";
import { randomUUID } from "expo-crypto";
import {
  ACCESSIBLE_RADIUS_M,
  backSkipMs,
  computedPlayedMs,
  currentTimeWindow,
  directorStep,
  distanceInsideMeters,
  distanceMeters,
  emptyTargetMix,
  foundationWobbleAllowed,
  foundationWobbleKick,
  initialDirectorState,
  localDayKey,
  pointInPolygon,
  resumePointMs,
  shortestTurnDeg,
  storyStateOf,
  type AudioRoute,
  type DirectorSessionEffect,
  type DirectorSettings,
  type DirectorState,
  type SessionEvent,
  type SessionState,
  type StoryState,
  type TimeWindow,
  revealsToWrite,
  unlockedFragmentIds,
} from "@intell/shared";
import type { SqlDriver } from "../db/driver";
import {
  deleteKv,
  deleteProgressForFragments,
  getKv,
  listAssets,
  listCompletions,
  listPacks,
  listReveals,
  listUnlocks,
  setKv,
  upsertReveal,
} from "../db/repos";
import type { LocationService } from "../location/LocationService";
import { applyDirectorCommands } from "../audio/director/applyDirectorCommands";
import {
  M7WorldCache,
  buildNarrationFallbackWorld,
  m7DirectorSettings,
  type M7WorldRequest,
} from "../audio/director/m7World";
import {
  getAudioBreadcrumbs,
  pushAudioBreadcrumb,
} from "../audio/session/audioBreadcrumbs";
import { applySessionEffects, type PlayRequest } from "./applySessionEffects";
import {
  DIRECTOR_KV_KEY,
  SESSION_KV_KEY,
  directorJsonForDisk,
  loadDirectorState,
  loadSessionState,
  sessionJsonForDisk,
} from "./persist";
import { stepSession, withSessionId } from "./sessionShell";
import {
  ACCESSIBLE_TRIGGER_KEY,
  BEACONS_ENABLED_KEY,
  CHIME_ON_KEY,
  DEFAULT_EXPLORING_SETTINGS,
  HUSH_ON_KEY,
  LOCATION_AVAILABLE_KEY,
  MUSIC_GAIN_DB_KEY,
  SURROUNDINGS_GAIN_DB_KEY,
  parseBoolKv,
  parseGainDbKv,
  type ExploringSettings,
} from "./settingsKeys";
import { buildPackedSession, type PackedSession } from "./sessionWorld";
import { useSessionStore, type OverlayModel } from "./SessionStore";
import { hashMarkerCode } from "./markerCode";
import type { ExploringEngine } from "./enginePort";
import { strings } from "../ui/strings";
import { subscribeHeading } from "../map/HeadingService";
import { getReduceMotionCached } from "../ui/reduceMotion";

function newSessionId(): string {
  return randomUUID();
}

/** Last 8 chars of a UUID — walk pack ids share a "cccccccc" prefix. */
const tail8 = (id: string) => id.slice(-8);

/** Stable identity of installed pack rows (scope/id/version) — ignores progress. */
function packRowsFingerprint(
  packs: readonly { scope: string; id: string; version: number }[],
): string {
  return [...packs]
    .map((p) => `${p.scope}:${p.id}:${p.version}`)
    .sort()
    .join("|");
}

export type ExploringRuntimeDeps = {
  db: SqlDriver;
  location: LocationService;
  /** Required — one RNAudioApiEngine (or a fake in tests). */
  engine: ExploringEngine;
  /**
   * B8 tests: prebuilt packed world. Completions/unlocks still refresh from db
   * on reloadPacks so recordCompletion is exercised.
   */
  packedForTest?: PackedSession;
};

/** Listener (overlay / lock screen / headset / becoming-noisy) vs system (focus loss). */
type PauseOwner = "listener" | "system";

/** Process-wide runtime+engine: React remounts must not create a second pair (A10). */
let exploringRuntimeSingleton: ExploringRuntime | null = null;

/**
 * One ExploringRuntime per JS process. First call constructs; later calls return
 * the same instance (deps ignored). Tests that need a fresh instance use
 * `new ExploringRuntime` and/or `resetExploringRuntimeSingletonForTests`.
 */
export function getExploringRuntime(deps: ExploringRuntimeDeps): ExploringRuntime {
  if (!exploringRuntimeSingleton) {
    exploringRuntimeSingleton = new ExploringRuntime(deps);
  }
  return exploringRuntimeSingleton;
}

/** Clears the process singleton after `dispose()` in tests. */
export function resetExploringRuntimeSingletonForTests(): void {
  exploringRuntimeSingleton = null;
}

export class ExploringRuntime {
  private session: SessionState = loadSessionState(null);
  private director: DirectorState;
  private packed: PackedSession | null = null;
  private settings: ExploringSettings = { ...DEFAULT_EXPLORING_SETTINGS };
  private appSub: { remove: () => void } | null = null;
  private unsubs: (() => void)[] = [];
  private voices = new Map();
  private disposed = false;
  private bootstrapped = false;
  private narrationVoiceId: string | null = null;
  /** Seek offset of the current narration (resume breath point); for rate field-check. */
  private narrationSeekStartMs = 0;
  /** Wall clock when the current (re)mount's playNarration applied. */
  private narrationMountWallAtMs = 0;
  /** Sha of the narration currently playing (rate field-check). */
  private narrationPlayingSha: string | null = null;
  private lastWindow: TimeWindow | null = null;
  private lastHeartbeatAudioSec = 0;
  private endingSession = false;
  /** Prevents window sync from re-entering dispatch (C2). */
  private inWindowSync = false;
  /** Last wall time we emitted a periodic `diag` breadcrumb (M6 step 4b). */
  private lastDiagBreadcrumbAt = 0;
  /** Last wall time we emitted a throttled `fix acc=` breadcrumb. */
  private lastFixAccBreadcrumbAt = 0;
  /**
   * Last accepted GPS fix (memory only — never written to kv). Used to keep the
   * director's location / Day·Night / depth current for preloads and motifs.
   */
  private lastFixPoint: { lat: number; lng: number } | null = null;
  /**
   * Last compass heading for foundation wobble kicks only.
   * Never logged, stored, or sent to the director as courseDeg.
   */
  private lastHeadingDeg: number | null = null;
  private lastWobbleKickAtMs = 0;
  private unsubHeading: (() => void) | null = null;
  /** Serialises every public entry and engine callback (MOB-1). */
  private chain: Promise<void> = Promise.resolve();
  /** Who owns the current pause; memory only (no kv). */
  private pauseOwner: PauseOwner | null = null;
  /**
   * Listener-owned pause: defer interruption-ended director step until resume
   * so a remount cannot start audio while still paused.
   */
  private deferredInterruptionEnded = false;
  /** Coalesce onTick: at most one queued task; read latest audioSec when it runs. */
  private latestTickAudioSec: number | null = null;
  private tickScheduled = false;
  /** Coalesce onNarrationProgress the same way. */
  private latestProgress: { positionMs: number; durationMs: number } | null =
    null;
  private progressScheduled = false;
  /** Tests: how many times onAudioClockNow ran (coalesce checks). */
  private audioClockRunCount = 0;
  /** Cached pack→DirectorWorld (rebuild / landcover patch). */
  private readonly m7World = new M7WorldCache();
  private directorTempoBpm: number | null | undefined;
  private directorMeterBeats: number | null | undefined;
  /** Last live context rate — used if a later ensure fails (never invent 48000). */
  private lastContextSampleRate: number | null = null;
  /** Throttle stem↔clock offset crumbs to once per 30 s while music plays. */
  private lastStemOffsetBreadcrumbAt = 0;

  constructor(private readonly deps: ExploringRuntimeDeps) {
    this.director = initialDirectorState({
      seed: 1,
      wallAtMs: Date.now(),
      dayKey: localDayKey(new Date(), "UTC"),
    });
    this.director = { ...this.director, settings: m7DirectorSettings() };
  }

  /**
   * Ensure AudioContext, then read its sampleRate. Never throws into a director
   * step; never invents 48000 (C1 / R1). Returns null only if both ensure and
   * a prior successful rate are unavailable.
   */
  private resolveContextSampleRate(): number | null {
    try {
      this.deps.engine.ensureAudioContext?.();
    } catch {
      pushAudioBreadcrumb("ensure-audio-context-failed");
    }
    try {
      const rate = this.deps.engine.getContextSampleRate?.();
      if (rate != null && rate > 0) {
        this.lastContextSampleRate = rate;
        return rate;
      }
    } catch {
      pushAudioBreadcrumb("context-sample-rate-failed");
    }
    if (this.lastContextSampleRate != null && this.lastContextSampleRate > 0) {
      return this.lastContextSampleRate;
    }
    pushAudioBreadcrumb("director-world-no-sample-rate");
    return null;
  }

  private async directorWorld(groveId: string) {
    if (!this.packed) {
      pushAudioBreadcrumb("director-world-no-packed");
      this.directorTempoBpm = null;
      this.directorMeterBeats = null;
      // Keep the session alive (R1: never throw here).
      return {
        groveId,
        timeZone: "UTC",
        allowsSpeakerWildlife: false,
        hushIntervalMin: 7,
        depthBloomTextureM: 15,
        fragments: [],
        musicCues: [],
        ambienceZones: [],
        ambienceProfiles: [],
        classToProfile: new Map(),
        landcoverCells: [null, null, null, null, null, null, null],
        motifDaySha: null,
        motifNightSha: null,
        groveBeaconByTier: {},
        hushListenSha: null,
        engineCaps: {
          canStreamBeds: false,
          narrationDecodeHz: this.lastContextSampleRate ?? 0,
        },
        tempoBpm: null,
        meterBeats: null,
        musicKey: null,
      };
    }
    const rate = this.resolveContextSampleRate();
    const narrationDecodeHz = rate ?? this.lastContextSampleRate ?? 0;
    const regionId = this.packed.grovePacks[groveId]?.regionId;
    const region = regionId ? this.packed.regionPacks[regionId] : undefined;
    const gridSha = region?.landcover?.gridSha ?? null;
    const landcoverUri = gridSha
      ? (this.packed.assetUris[gridSha] ?? null)
      : null;
    const listener = this.lastFixPoint
      ? { lat: this.lastFixPoint.lat, lng: this.lastFixPoint.lng }
      : null;
    const unlockedIds = unlockedFragmentIds(
      this.packed.world.fragments,
      this.packed.world.externalPrerequisites,
      this.packed.world.completions,
      this.packed.world.unlocks,
    );
    const req: M7WorldRequest = {
      packed: this.packed,
      groveId,
      timeWindow: this.lastWindow ?? this.packed.world.timeWindow,
      settings: this.director.settings,
      narrationDecodeHz,
      listener,
      landcoverUri,
      unlockedIds,
    };
    try {
      const world = await this.m7World.getWorld(req);
      this.directorTempoBpm = world.tempoBpm;
      this.directorMeterBeats = world.meterBeats;
      return world;
    } catch (err) {
      const message = err instanceof Error ? err.message : "failed";
      pushAudioBreadcrumb(`director-world-failed ${message}`);
      const fallback = buildNarrationFallbackWorld(
        this.packed,
        groveId,
        narrationDecodeHz,
        unlockedIds,
      );
      this.directorTempoBpm = fallback.tempoBpm;
      this.directorMeterBeats = fallback.meterBeats;
      return fallback;
    }
  }

  getSession(): SessionState {
    return this.session;
  }

  getAudioSession() {
    return this.deps.engine.getSession();
  }

  /** Engine held by this runtime (tests: singleton remount). */
  getEngine(): ExploringEngine {
    return this.deps.engine;
  }

  /** Settings UI: show Chime only when a region pack carries a chime/arrival cue. */
  hasChimeCueForSettings(): boolean {
    return this.packed?.hasChimeCue === true;
  }

  /** Tests: current director settings after kv reload. */
  getDirectorSettingsForTest(): DirectorSettings {
    return this.director.settings;
  }

  /** Who owns the current pause (`null` when not paused by ownership). Tests. */
  getPauseOwnerForTest(): PauseOwner | null {
    return this.pauseOwner;
  }

  /** Tests: coalesce — how many onAudioClockNow runs since start. */
  getAudioClockRunCountForTest(): number {
    return this.audioClockRunCount;
  }

  /**
   * Resolves when the serial queue is idle, including work enqueued by a task
   * that just finished. Engine callbacks enqueue and return at once — tests
   * await this after `emitVoiceEnded` / `stopAll` / remotes.
   */
  async whenIdle(): Promise<void> {
    let cur = this.chain;
    for (;;) {
      await cur;
      if (cur === this.chain) return;
      cur = this.chain;
    }
  }

  private serial(task: () => Promise<void>): Promise<void> {
    const run = this.chain.then(task, task);
    this.chain = run.catch(() => undefined);
    return run;
  }

  /**
   * Tests: enqueue a bare prefetch `load` through applyCommands (fire-and-forget
   * decode). Resolves when the apply task finishes, not when decode finishes.
   */
  injectPrefetchLoadForTest(sha: string, decodeHz = 48_000): Promise<void> {
    return this.serial(() =>
      this.applyCommands([{ type: "load", sha, decodeHz }]),
    );
  }

  async start(): Promise<void> {
    await this.serial(() => this.startNow());
  }

  private async startNow(): Promise<void> {
    if (this.disposed || this.bootstrapped) return;
    await this.deps.engine.init({ mixWithOthers: false });
    await this.reloadSettingsNow();
    await this.reloadPacksNow();
    const sessionRaw = await getKv(this.deps.db, SESSION_KV_KEY);
    const directorRaw = await getKv(this.deps.db, DIRECTOR_KV_KEY);
    this.session = loadSessionState(sessionRaw);
    this.director = loadDirectorState(directorRaw, {
      seed: 1,
      wallAtMs: Date.now(),
      dayKey: localDayKey(new Date(), this.packed?.timeZone ?? "UTC"),
    });
    const settings = this.directorSettingsFromKv(this.director.settings.route);
    // F1: engine is empty after a real process restart — reset emitted mix so
    // the next step re-emits playNarration; clear suspended so loads aren't blocked.
    this.director = {
      ...this.director,
      settings,
      lastEmitted: emptyTargetMix(settings.route),
      suspended: false,
    };
    useSessionStore.getState().setSession(this.session, null);
    // F1: no stale overlay from a previous process.
    useSessionStore.getState().setOverlay(null);

    // F1: restored `playing` has no voice in this process — end as interrupted.
    // Also clear director.narration so a later story step cannot remount an
    // orphan playNarration with no session behind it (A10).
    if (this.session.playing) {
      const at = Date.now();
      const playedMs = computedPlayedMs(this.session.playing, at);
      pushAudioBreadcrumb(`start:interrupt-stale playedMs=${playedMs}`);
      await this.dispatchNow({
        type: "narrationEnded",
        at,
        reason: "interrupted",
        playedMs,
      });
      this.director = {
        ...this.director,
        narration: {
          playing: false,
          fragmentId: null,
          sha: null,
          startedAtSec: null,
          endsAtSec: null,
          positionMs: 0,
          breathPointsMs: [],
          meta: null,
        },
        lastEmitted: emptyTargetMix(this.director.settings.route),
        suspended: false,
      };
      this.pauseOwner = null;
      this.deferredInterruptionEnded = false;
    }

    await this.dispatchWindowIfNeeded(Date.now(), true);

    // Cold start mid-session: rebind grove tracking for walk crumbs / director
    // without re-firing analytics grove_entered (enteredCurrentGroveIds persists).
    if (this.session.phase === "exploring" && this.session.currentGroveId) {
      pushAudioBreadcrumb("sessionResumed");
      const groveId = this.session.currentGroveId;
      pushAudioBreadcrumb(`groveEntered ${tail8(groveId)}`);
      if (this.packed) {
        const story = storyStateOf(this.session, this.packed.world);
        await this.directorSessionEffect({ type: "groveEntered", groveId }, story);
      }
    }

    // C1: resume while exploring — restart the session clock
    if (this.session.phase === "exploring") {
      try {
        this.deps.engine.startSessionClock();
      } catch {
        pushAudioBreadcrumb("start-session-clock-failed");
      }
    }

    if (this.session.phase === "idle") {
      await this.deps.location.setMode("foreground");
    } else if (this.deps.location.isAppActive()) {
      await this.deps.location.setMode("high");
    } else {
      await this.deps.location.setMode("foreground");
    }

    // Wire last so ticks/fixes cannot interleave with bootstrap.
    this.wireLocation();
    this.wireEngine();
    this.wireAudioSessionRemotes();

    this.appSub = AppState.addEventListener("change", (next: AppStateStatus) => {
      if (next !== "active") return;
      // R2b: re-read permission + settings on the serial queue, then resume FGS.
      void this.serial(async () => {
        await this.reloadSettingsNow();
        await this.deps.location.onAppBecameActive();
      });
    });

    this.bootstrapped = true;
  }

  getDirector(): DirectorState {
    return this.director;
  }

  /** Live snapshot for the Data screen (release-visible). */
  getAudioDiagnosticsSnapshot(): {
    contextState: string;
    masterGain: number;
    focusMode: string;
    busy: string;
    sessionStarted: boolean;
    narration: { id: string; paused: boolean; positionMs: number } | null;
    directorSuspended: boolean;
    sessionPhase: SessionState["phase"];
    playing: boolean;
    /** Master-bus RMS in dBFS; null if analyser unavailable. */
    outDb: number | null;
    breadcrumbs: readonly { at: number; message: string }[];
  } {
    const audioSession = this.deps.engine.getSession();
    const diag = this.deps.engine.getDiagnostics();
    return {
      contextState: diag.contextState ?? "unknown",
      masterGain: this.deps.engine.getMasterGainLinear?.() ?? 1,
      focusMode: audioSession.getMode(),
      busy: audioSession.getBusy(),
      sessionStarted: audioSession.isStarted(),
      narration: this.deps.engine.getNarrationDiag?.() ?? null,
      directorSuspended: this.director.suspended,
      sessionPhase: this.session.phase,
      playing: this.session.playing != null && this.session.playing.pausedAt === null,
      outDb: this.deps.engine.getOutputLevelDb?.() ?? null,
      breadcrumbs: getAudioBreadcrumbs(),
    };
  }

  /**
   * Step 4b: release-visible one-liner for logcat (no coordinates / marker codes).
   * `diag ctx=… master=… started=… narr=<id8>|none paused=… pos=… out=… phase=… playing=…`
   */
  private pushDiagBreadcrumb(): void {
    const s = this.getAudioDiagnosticsSnapshot();
    const narr =
      s.narration?.id != null && s.narration.id.length > 0
        ? s.narration.id.slice(0, 8)
        : "none";
    const paused = s.narration != null ? String(s.narration.paused) : "false";
    const pos =
      s.narration != null ? Math.round(s.narration.positionMs) : 0;
    const out =
      s.outDb != null && Number.isFinite(s.outDb)
        ? String(Math.round(s.outDb))
        : "n/a";
    pushAudioBreadcrumb(
      `diag ctx=${s.contextState} master=${s.masterGain.toFixed(3)} started=${s.sessionStarted} narr=${narr} paused=${paused} pos=${pos} out=${out} phase=${s.sessionPhase} playing=${s.playing}`,
    );
  }

  /**
   * F5: stop audio + location, clear session/director kv. Packs stay installed.
   */
  async resetSessionKeepPacks(): Promise<void> {
    await this.serial(() => this.resetSessionKeepPacksNow());
  }

  private async resetSessionKeepPacksNow(): Promise<void> {
    pushAudioBreadcrumb("resetSessionKeepPacks");
    try {
      await this.stopExploringNow();
    } catch {
      // may already be idle
    }
    await this.deps.location.setMode("idle");
    await this.deps.location.setMode("foreground");
    await deleteKv(this.deps.db, SESSION_KV_KEY);
    await deleteKv(this.deps.db, DIRECTOR_KV_KEY);
    this.session = loadSessionState(null);
    this.director = initialDirectorState({
      seed: 1,
      wallAtMs: Date.now(),
      dayKey: localDayKey(new Date(), this.packed?.timeZone ?? "UTC"),
    });
    this.director = {
      ...this.director,
      settings: this.directorSettingsFromKv(),
    };
    this.m7World.clear();
    this.narrationVoiceId = null;
    this.pauseOwner = null;
    this.deferredInterruptionEnded = false;
    useSessionStore.getState().setSession(this.session, null);
    useSessionStore.getState().resetUi();
  }

  /**
   * Dev: clear one grove's completions, unlocks and progress, then rebuild
   * session/map state. Gated by the caller (dev data screen / walk deep link).
   */
  async resetGrove(groveId: string): Promise<void> {
    await this.serial(() => this.resetGroveNow(groveId));
  }

  private async resetGroveNow(groveId: string): Promise<void> {
    pushAudioBreadcrumb(`dev resetGrove ${tail8(groveId)}`);
    if (!this.packed) await this.reloadPacks();
    const fragmentIds = (this.packed?.world.fragments ?? [])
      .filter((f) => f.groveId === groveId)
      .map((f) => f.id);
    await deleteProgressForFragments(this.deps.db, fragmentIds);
    await this.resetSessionKeepPacksNow();
    await this.reloadPacks();
    useSessionStore.getState().bumpProgressVersion("reset");
  }

  /** Tests only — production Provider never disposes the process singleton. */
  dispose(): void {
    this.disposed = true;
    this.deps.engine.stopSessionClock();
    this.appSub?.remove();
    for (const u of this.unsubs) u();
    this.unsubs = [];
    this.deps.location.setFixListener(null);
  }

  private wireLocation(): void {
    this.deps.location.setFixListener((fix) => {
      void this.serial(() =>
        this.dispatchNow({
          type: "fix",
          at: fix.at,
          lat: fix.lat,
          lng: fix.lng,
          accuracyM: fix.accuracyM,
        }),
      );
    });
    this.deps.location.setStopRequestListener(() => {
      void this.serial(() => this.dispatchNow({ type: "stop", at: Date.now() }));
    });
  }

  private wireEngine(): void {
    const { engine } = this.deps;
    this.unsubs.push(
      engine.onTick((audioSec) => {
        this.latestTickAudioSec = audioSec;
        if (this.tickScheduled) return;
        this.tickScheduled = true;
        void this.serial(async () => {
          this.tickScheduled = false;
          const sec = this.latestTickAudioSec;
          if (sec == null) return;
          await this.onAudioClockNow(sec);
        });
      }),
    );
    this.unsubs.push(
      engine.onVoiceEnded((e) => {
        // Enqueue and return at once — never await from the engine (deadlock).
        void this.serial(() => this.onVoiceEndedNow(e));
      }),
    );
    this.unsubs.push(
      engine.onNarrationProgress((p) => {
        this.latestProgress = p;
        if (this.progressScheduled) return;
        this.progressScheduled = true;
        void this.serial(async () => {
          this.progressScheduled = false;
          const latest = this.latestProgress;
          if (!latest) return;
          await this.onNarrationProgressNow(latest);
        });
      }),
    );
    this.unsubs.push(
      engine.onInterruption((phase) => {
        void this.serial(() => this.onInterruptionNow(phase));
      }),
    );
    this.unsubs.push(
      engine.onRouteChange((route) => {
        void this.serial(() => this.onRouteNow(route));
      }),
    );
  }

  /** F6: subscribe via engine so we don't overwrite its remote handler / skip-back. */
  private wireAudioSessionRemotes(): void {
    this.unsubs.push(
      this.deps.engine.onRemoteCommand((command) => {
        void this.serial(() => this.handleRemoteNow(command));
      }),
    );
  }

  private async handleRemoteNow(command: string): Promise<void> {
    if (this.disposed) return;
    if (command === "stopExploring") {
      pushAudioBreadcrumb("remote:stopExploring");
      await this.dispatchNow({ type: "stop", at: Date.now() });
      return;
    }
    if (!this.session.playing) return;
    if (command === "pause") {
      pushAudioBreadcrumb("remote:pause");
      this.pauseOwner = "listener";
      await this.dispatchNow({ type: "narrationPaused", at: Date.now() });
      await this.deps.engine.getSession().userPause();
      const overlay = useSessionStore.getState().overlay;
      if (overlay) {
        useSessionStore.getState().setOverlay({ ...overlay, paused: true });
      }
      return;
    }
    if (command === "play") {
      pushAudioBreadcrumb("remote:play");
      // Same path as overlay resume: remount at resumePointMs (2–12 s back).
      await this.resumeNow();
      return;
    }
    // skipBackward: engine already sought; sync engine voice id (RC6).
    if (command === "skipBackward") {
      this.syncNarrationVoiceIdFromEngine();
    }
  }

  async reloadSettings(): Promise<void> {
    await this.serial(() => this.reloadSettingsNow());
  }

  /** kv exploring + audio → DirectorSettings (route preserved). */
  private directorSettingsFromKv(
    route: DirectorSettings["route"] = this.director.settings.route,
  ): DirectorSettings {
    const base = m7DirectorSettings(route);
    return {
      ...base,
      hushOn: this.settings.hushOn,
      beaconsEnabled: this.settings.beaconsEnabled,
      chimeOn: this.settings.chimeOn,
      busGainDb: {
        ...base.busGainDb,
        music: this.settings.musicGainDb,
        surroundings: this.settings.surroundingsGainDb,
      },
      // §9.6: no battery/thermal signal in B1 — stay false (propose expo-battery).
      batterySaver: false,
      thermal: false,
    };
  }

  private async reloadSettingsNow(): Promise<void> {
    const accessible = parseBoolKv(
      await getKv(this.deps.db, ACCESSIBLE_TRIGGER_KEY),
      DEFAULT_EXPLORING_SETTINGS.accessibleTrigger,
    );
    const userWantsLocation = parseBoolKv(
      await getKv(this.deps.db, LOCATION_AVAILABLE_KEY),
      DEFAULT_EXPLORING_SETTINGS.locationAvailable,
    );
    // R2b: without foreground permission, treat as unavailable (switch still
    // applies when permission is granted).
    const permitted = await this.deps.location.hasForegroundPermission();
    const locationAvailable = userWantsLocation && permitted;
    const beaconsEnabled = parseBoolKv(
      await getKv(this.deps.db, BEACONS_ENABLED_KEY),
      DEFAULT_EXPLORING_SETTINGS.beaconsEnabled,
    );
    const hushOn = parseBoolKv(
      await getKv(this.deps.db, HUSH_ON_KEY),
      DEFAULT_EXPLORING_SETTINGS.hushOn,
    );
    const chimeOn = parseBoolKv(
      await getKv(this.deps.db, CHIME_ON_KEY),
      DEFAULT_EXPLORING_SETTINGS.chimeOn,
    );
    const musicGainDb = parseGainDbKv(
      await getKv(this.deps.db, MUSIC_GAIN_DB_KEY),
      DEFAULT_EXPLORING_SETTINGS.musicGainDb,
    );
    const surroundingsGainDb = parseGainDbKv(
      await getKv(this.deps.db, SURROUNDINGS_GAIN_DB_KEY),
      DEFAULT_EXPLORING_SETTINGS.surroundingsGainDb,
    );
    this.settings = {
      ...DEFAULT_EXPLORING_SETTINGS,
      accessibleTrigger: accessible,
      locationAvailable,
      beaconsEnabled,
      hushOn,
      chimeOn,
      musicGainDb,
      surroundingsGainDb,
    };
    this.director = {
      ...this.director,
      settings: this.directorSettingsFromKv(this.director.settings.route),
    };
    if (this.packed) {
      this.packed = {
        ...this.packed,
        world: {
          ...this.packed.world,
          settings: {
            accessibleTrigger: this.settings.accessibleTrigger,
            locationAvailable: this.settings.locationAvailable,
            accuracyToleranceM: this.settings.accuracyToleranceM,
          },
        },
      };
    }
  }

  async reloadPacks(): Promise<void> {
    await this.serial(() => this.reloadPacksNow());
  }

  private async reloadPacksNow(): Promise<void> {
    this.m7World.clear();
    const beforeFp = await this.installedPacksFingerprint();
    const completions = (await listCompletions(this.deps.db)).map((row) => ({
      fragmentId: row.fragment_id,
      revisionNo: row.revision_no,
      timeWindow: row.time_window as "day" | "night",
      onSite: row.on_site === 1,
    }));
    const unlocks = (await listUnlocks(this.deps.db)).map((row) => ({
      fragmentId: row.fragment_id,
    }));
    let reveals = (await listReveals(this.deps.db)).map((row) => ({
      fragmentId: row.fragment_id,
    }));

    if (this.deps.packedForTest) {
      const base = this.deps.packedForTest;
      const backfill = revealsToWrite(
        base.world.fragments,
        base.world.externalPrerequisites,
        completions,
        unlocks,
        reveals,
      );
      if (backfill.length > 0) {
        const now = new Date().toISOString();
        for (const fragmentId of backfill) {
          await upsertReveal(this.deps.db, fragmentId, now);
        }
        reveals = (await listReveals(this.deps.db)).map((row) => ({
          fragmentId: row.fragment_id,
        }));
      }
      this.packed = {
        ...base,
        world: {
          ...base.world,
          completions,
          unlocks,
          reveals,
          settings: {
            accessibleTrigger: this.settings.accessibleTrigger,
            locationAvailable: this.settings.locationAvailable,
            accuracyToleranceM: this.settings.accuracyToleranceM,
          },
        },
      };
      // Test packs are fixed fixtures — manifests never change → no pack bump.
      return;
    }

    const packs = await listPacks(this.deps.db);
    const assets = await listAssets(this.deps.db);
    const assetUris: Record<string, string> = {};
    for (const asset of assets) {
      const u = asset.local_uri;
      assetUris[asset.sha] =
        u.startsWith("file:") || u.startsWith("content:") || u.startsWith("http")
          ? u
          : u.startsWith("/")
            ? `file://${u}`
            : `file:///${u}`;
    }
    // Provisional pack so we can backfill sticky reveals from live unlock/reveal math.
    let packed = buildPackedSession({
      packs,
      completions,
      unlocks,
      reveals,
      settings: this.settings,
      assetUris,
    });
    const backfill = revealsToWrite(
      packed.world.fragments,
      packed.world.externalPrerequisites,
      completions,
      unlocks,
      reveals,
    );
    if (backfill.length > 0) {
      const now = new Date().toISOString();
      for (const fragmentId of backfill) {
        await upsertReveal(this.deps.db, fragmentId, now);
      }
      reveals = (await listReveals(this.deps.db)).map((row) => ({
        fragmentId: row.fragment_id,
      }));
      packed = buildPackedSession({
        packs,
        completions,
        unlocks,
        reveals,
        settings: this.settings,
        assetUris,
      });
    }
    this.packed = packed;
    const afterFp = packRowsFingerprint(packs);
    if (afterFp !== beforeFp) {
      useSessionStore.getState().bumpProgressVersion("pack");
    }
  }

  /** Installed pack identity/version set — unchanged on completion-only reloads. */
  private async installedPacksFingerprint(): Promise<string> {
    if (this.deps.packedForTest) {
      return "packedForTest";
    }
    const packs = await listPacks(this.deps.db);
    return packRowsFingerprint(packs);
  }

  async scanCode(code: string): Promise<void> {
    await this.serial(() => this.scanCodeNow(code));
  }

  private async scanCodeNow(code: string): Promise<void> {
    const markerHash = await hashMarkerCode(code);
    // Hash only — never log the raw code (AGENTS.md).
    pushAudioBreadcrumb(`scan hash=${markerHash.slice(0, 8)}`);
    await this.dispatchNow({ type: "scan", at: Date.now(), markerHash });
  }

  async stopExploring(): Promise<void> {
    await this.serial(() => this.stopExploringNow());
  }

  private async stopExploringNow(): Promise<void> {
    await this.dispatchNow({ type: "stop", at: Date.now() });
  }

  /** Explicit start from the grove sheet; clears R2b auto-start suppress. */
  async startExploringHere(groveId: string): Promise<void> {
    await this.serial(() =>
      this.dispatchNow({
        type: "manualStart",
        at: Date.now(),
        groveId,
      }),
    );
  }

  /**
   * Flip the overlay at tap time (outside the queue), then enqueue pause/resume
   * with that captured intent so a prefetch decode cannot delay the UI.
   */
  async togglePause(): Promise<void> {
    const overlay = useSessionStore.getState().overlay;
    if (!overlay) return;
    // A2: natural end can leave the overlay up — dismiss instead of a dead Pause.
    if (!this.session.playing) {
      pushAudioBreadcrumb("togglePause:noop no-playing");
      useSessionStore.getState().setOverlay(null);
      return;
    }
    const wantPause = !overlay.paused;
    const nextOverlay: NonNullable<OverlayModel> = {
      ...overlay,
      paused: wantPause,
      busyHint: wantPause ? overlay.busyHint : undefined,
    };
    useSessionStore.getState().setOverlay({
      ...nextOverlay,
      leavingEarlyHint: this.leavingEarlyHintFor(nextOverlay),
    });
    if (wantPause) {
      pushAudioBreadcrumb("togglePause:pause");
      this.pauseOwner = "listener";
      await this.serial(() => this.pauseNow());
    } else {
      pushAudioBreadcrumb("togglePause:resume");
      await this.serial(() => this.resumeNow());
    }
  }

  /** Queued pause — uses session state, not the overlay. */
  private async pauseNow(): Promise<void> {
    if (!this.session.playing) {
      useSessionStore.getState().setOverlay(null);
      return;
    }
    if (this.session.playing.pausedAt !== null) return;
    this.pauseOwner = "listener";
    await this.dispatchNow({ type: "narrationPaused", at: Date.now() });
    await this.deps.engine.getSession().userPause();
    // Re-assert after a queued resumeNow may have cleared optimistic paused.
    const overlay = useSessionStore.getState().overlay;
    if (overlay) {
      const next = { ...overlay, paused: true };
      useSessionStore.getState().setOverlay({
        ...next,
        leavingEarlyHint: this.leavingEarlyHintFor(next),
      });
    }
  }

  /** Queued resume — uses session state, not the overlay. */
  private async resumeNow(): Promise<void> {
    if (!this.session.playing) {
      useSessionStore.getState().setOverlay(null);
      return;
    }
    if (this.session.playing.pausedAt === null) return;
    const overlay = useSessionStore.getState().overlay;
    const audioSession = this.deps.engine.getSession();
    // Apply deferred / pending interruption-ended before audio so remount
    // lands on the resume path, not while still listener-paused.
    const hadDeferred =
      this.deferredInterruptionEnded || this.director.suspended;
    await this.applyDeferredInterruptionEndedIfNeeded();
    // F2: focus-denied start never opened the native session — retry start.
    if (!audioSession.isStarted()) {
      const ok = await audioSession.start({
        title: overlay?.title ?? "",
        artist: "InTell",
      });
      pushAudioBreadcrumb(`resume:start ok=${ok}`);
      if (!ok) {
        if (overlay) {
          useSessionStore.getState().setOverlay({
            ...overlay,
            paused: true,
            busyHint: strings.audioBusyTap,
          });
        }
        return;
      }
      // Session just opened — remount needs it, then mark resumed (start already playing).
      if (!hadDeferred) {
        await this.remountNarrationAtResumePoint();
      }
    } else {
      // Remount while still paused so the old position never plays, then resume output.
      // Deferred interruption-ended already remounted — don't double-play.
      if (!hadDeferred) {
        await this.remountNarrationAtResumePoint();
      }
      await audioSession.userPlay();
    }
    await this.dispatchNow({ type: "narrationResumed", at: Date.now() });
    this.pauseOwner = null;
    const after = useSessionStore.getState().overlay;
    if (after) {
      const next = { ...after, paused: false, busyHint: undefined };
      useSessionStore.getState().setOverlay({
        ...next,
        leavingEarlyHint: this.leavingEarlyHintFor(next),
      });
    }
  }

  /**
   * Remount the current fragment at the listening-pass resume point (last
   * breath ≥2 s before pause, never more than 12 s back).
   */
  private async remountNarrationAtResumePoint(): Promise<void> {
    const playing = this.session.playing;
    const story = useSessionStore.getState().story;
    const overlay = useSessionStore.getState().overlay;
    if (!playing || !story || !this.packed) return;
    const asset =
      this.packed.meta[playing.fragmentId]?.narrationByWindow[
        playing.version.timeWindow
      ];
    const breaths =
      asset?.breathPointsMs ?? this.director.narration.breathPointsMs ?? [];
    const startAtMs = resumePointMs(
      breaths,
      this.director.narration.positionMs,
    );
    pushAudioBreadcrumb(`resume:remount startAtMs=${Math.round(startAtMs)}`);
    await this.directorSessionEffect(
      {
        type: "play",
        fragmentId: playing.fragmentId,
        revisionNo: playing.revisionNo,
        sha: asset?.sha,
        title: asset?.title ?? overlay?.title ?? "",
        breathPointsMs: breaths,
        durationMs: asset?.durationMs,
        startAtMs,
      },
      story,
    );
  }

  skipBack(): void {
    void this.serial(() => this.skipBackNow());
  }

  private async skipBackNow(): Promise<void> {
    const position = this.director.narration.positionMs;
    const next = backSkipMs(position);
    this.deps.engine.seekNarration?.(next);
    this.syncNarrationVoiceIdFromEngine();
  }

  /** RC6: keep narrationVoiceId aligned after seek / remount outside applyCommands. */
  private syncNarrationVoiceIdFromEngine(): void {
    const diag = this.deps.engine.getNarrationDiag?.();
    if (diag?.id) this.narrationVoiceId = diag.id;
  }

  /** Inject a location fix (tests / mock GPX). */
  async injectFix(fix: {
    at: number;
    lat: number;
    lng: number;
    accuracyM: number;
  }): Promise<void> {
    await this.serial(() =>
      this.dispatchNow({
        type: "fix",
        at: fix.at,
        lat: fix.lat,
        lng: fix.lng,
        accuracyM: fix.accuracyM,
      }),
    );
  }

  /** Simulate engine narration end (tests). */
  async injectNarrationEnded(
    reason: "natural" | "stopped" | "interrupted",
    playedMs: number,
  ): Promise<void> {
    await this.serial(() =>
      this.dispatchNow({
        type: "narrationEnded",
        at: Date.now(),
        reason,
        playedMs,
      }),
    );
  }

  async dispatch(event: SessionEvent): Promise<void> {
    await this.serial(() => this.dispatchNow(event));
  }

  private async dispatchNow(event: SessionEvent): Promise<void> {
    if (this.disposed) return;
    if (!this.packed) await this.reloadPacksNow();
    if (!this.packed) return;

    // C2: recompute Day/Night before every step (not only on audio ticks).
    if (!this.inWindowSync && event.type !== "windowChanged") {
      this.inWindowSync = true;
      try {
        await this.dispatchWindowIfNeeded(
          event.at,
          this.lastWindow === null,
        );
      } finally {
        this.inWindowSync = false;
      }
      if (!this.packed) return;
    }

    const wasExploring = this.session.phase === "exploring";
    const queuedBefore = this.session.queued?.fragmentId ?? null;

    if (event.type === "narrationEnded") {
      pushAudioBreadcrumb(`narrationEnded ${event.reason}`);
    }

    const world = {
      ...this.packed.world,
      settings: {
        accessibleTrigger: this.settings.accessibleTrigger,
        locationAvailable: this.settings.locationAvailable,
        accuracyToleranceM: this.settings.accuracyToleranceM,
      },
    };

    const enriched = withSessionId(event, this.session.phase, newSessionId);
    const result = stepSession(this.session, enriched, world);
    this.session = result.state;
    useSessionStore.getState().setSession(this.session, result.story);

    // Shared only emits stopNarration on session end — clear the playing
    // overlay on every narration end so Pause can't linger as a no-op.
    if (event.type === "narrationEnded") {
      useSessionStore.getState().setOverlay(null);
      this.pauseOwner = null;
      this.deferredInterruptionEnded = false;
    }

    for (const effect of result.effects) {
      if (effect.type === "sessionStarted") {
        pushAudioBreadcrumb("sessionStarted");
      } else if (effect.type === "sessionEnded") {
        const suppressTails = this.session.suppressStartInGroveIds
          .map((id) => tail8(id))
          .filter((t) => t.length > 0);
        const suppressPart =
          suppressTails.length > 0
            ? ` suppress=${suppressTails.join(",")}`
            : "";
        pushAudioBreadcrumb(
          `sessionEnded reason=${effect.reason}${suppressPart}`,
        );
      } else if (effect.type === "groveEntered") {
        pushAudioBreadcrumb(`groveEntered ${tail8(effect.groveId)}`);
      } else if (effect.type === "play") {
        pushAudioBreadcrumb(
          `play ${tail8(effect.fragmentId)} ${effect.version.timeWindow}`,
        );
      } else if (effect.type === "showTeaser") {
        pushAudioBreadcrumb(
          `showTeaser ${effect.reason} ${tail8(effect.fragmentId)}`,
        );
      } else if (effect.type === "stopNarration") {
        pushAudioBreadcrumb("stopNarration");
      } else if (effect.type === "writeUnlocks") {
        for (const fragmentId of effect.fragmentIds) {
          pushAudioBreadcrumb(`unlocked ${tail8(fragmentId)}`);
        }
      } else if (effect.type === "recordCompletion") {
        pushAudioBreadcrumb(`completed ${tail8(effect.fragmentId)}`);
      }
      // Step 4b: one diag line after every session effect (logcat evidence).
      this.pushDiagBreadcrumb();
    }
    const queuedAfter = result.state.queued?.fragmentId ?? null;
    if (queuedAfter && queuedAfter !== queuedBefore) {
      pushAudioBreadcrumb(`queued ${tail8(queuedAfter)}`);
    }

    if (event.type === "fix") {
      // Remember for director location feeds (and windowChanged). Never to disk.
      this.lastFixPoint = { lat: event.lat, lng: event.lng };
      const at = event.at;
      if (at - this.lastFixAccBreadcrumbAt >= 10_000) {
        this.lastFixAccBreadcrumbAt = at;
        const acc = Math.round(event.accuracyM);
        pushAudioBreadcrumb(`fix acc=${acc}`);
      }
      this.refreshLeavingEarlyHint();
    }

    // C1: start silent session clock when we become exploring
    if (this.session.phase === "exploring" && !wasExploring) {
      try {
        this.deps.engine.startSessionClock();
      } catch {
        pushAudioBreadcrumb("start-session-clock-failed");
      }
      if (!this.unsubHeading) {
        this.unsubHeading = subscribeHeading((deg) => {
          this.onHeadingDeg(deg);
        });
      }
    }

    await applySessionEffects(result.effects, {
      db: this.deps.db,
      nowIso: () => new Date().toISOString(),
      setLocationMode: async (mode) => {
        useSessionStore.getState().setLocationMode(mode);
        // B6: balanced collapses to high inside LocationService
        await this.deps.location.setMode(mode);
      },
      onPlay: async (play) => {
        await this.handlePlayNow(play, result.story);
      },
      onStopNarration: async () => {
        useSessionStore.getState().setOverlay(null);
        this.narrationVoiceId = null;
        await this.directorSessionEffect({ type: "stopNarration" }, result.story);
      },
      onTeaser: (teaser) => useSessionStore.getState().setTeaser(teaser),
      onAfterglow: (afterglow) => useSessionStore.getState().setAfterglow(afterglow),
      onUnlockBanner: () => useSessionStore.getState().setUnlockBanner(true),
      resolveTeaserCopy: (fragmentId, reason) => {
        const meta = this.packed?.meta[fragmentId];
        const teaserText = meta?.teaser ?? "";
        // R2b: wrongTime → time message (prereqs are already met). Authored
        // otherTimeHint / "Requires …" stays for locked (unmet prereqs) only —
        // and locked teasers don't use otherTimeHint on the sheet.
        if (reason === "wrongTime") {
          const hasDay = meta?.narrationByWindow.day != null;
          const hasNight = meta?.narrationByWindow.night != null;
          const window =
            this.lastWindow ?? this.packed?.world.timeWindow ?? "day";
          const otherTimeHint =
            window === "night" && hasDay && !hasNight
              ? strings.playsByDay
              : window === "day" && hasNight && !hasDay
                ? strings.playsAtNight
                : window === "day"
                  ? strings.playsAtNight
                  : strings.playsByDay;
          return { teaserText, otherTimeHint };
        }
        return { teaserText };
      },
      onAnalytics: () => useSessionStore.getState().bumpAnalytics(),
    });

    const progressTouched = result.effects.some(
      (e) =>
        e.type === "recordCompletion" ||
        e.type === "writeUnlocks" ||
        e.type === "writeReveals",
    );
    // Map/Chronicles read SQLite directly — bump before session pack rebuild.
    if (progressTouched) {
      useSessionStore.getState().bumpProgressVersion("completion");
      // ADR 0015: quiet Wi‑Fi prefetch of unlocked Prior Tellings (≤ 5 MB / grove).
      void import("../chronicles/historyAssets")
        .then((m) => m.prefetchUnlockedHistoryForGroves())
        .catch(() => undefined);
    }

    for (const effect of result.effects) {
      if (effect.type === "sessionEnded") {
        await this.onSessionEnded(result.story);
      }
      if (
        effect.type === "stopNarration" ||
        effect.type === "startAfterglow" ||
        effect.type === "groveEntered" ||
        effect.type === "showTeaser"
      ) {
        await this.directorSessionEffect(effect as DirectorSessionEffect, result.story);
      }
    }

    // C1 backup: session tick + afterglow on every accepted fix (GPS may outlive silent gaps)
    if (
      event.type === "fix" &&
      this.session.phase === "exploring" &&
      !this.endingSession
    ) {
      await this.runSessionTimers(event.at);
    }

    // R2: keep the director's world current — location on each accepted fix and
    // on windowChanged (Day/Night for preloads, depth, insideGrove). Coords stay
    // in memory only; directorJsonForDisk still scrubs them.
    if (
      (event.type === "fix" || event.type === "windowChanged") &&
      this.session.phase === "exploring" &&
      !this.endingSession
    ) {
      await this.feedDirectorLocationNow(event.at);
    }

    // B4: only persist while exploring (or right after a transition that wrote effects)
    if (this.session.phase === "exploring" || result.effects.length > 0) {
      await setKv(this.deps.db, SESSION_KV_KEY, sessionJsonForDisk(this.session));
      await setKv(this.deps.db, DIRECTOR_KV_KEY, directorJsonForDisk(this.director));
    }

    if (progressTouched) {
      await this.reloadPacksNow();
      // Rebuild director world with new unlocks so chords unlock mid-session.
      if (this.session.phase === "exploring" && !this.endingSession) {
        await this.feedDirectorLocationNow(event.at);
      }
    }
  }

  private async onSessionEnded(story: StoryState): Promise<void> {
    if (this.endingSession) return;
    this.endingSession = true;
    try {
      this.pauseOwner = null;
      this.deferredInterruptionEnded = false;
      this.lastFixPoint = null;
      this.lastHeadingDeg = null;
      this.lastWobbleKickAtMs = 0;
      this.unsubHeading?.();
      this.unsubHeading = null;
      // C1: stop silent heartbeats
      this.deps.engine.stopSessionClock();
      // B7: fade-stop narration, end media session, stop location ≤ 5 s
      if (this.deps.engine.stopAll) {
        await this.deps.engine.stopAll(400);
      } else {
        this.deps.engine.pauseNarration();
      }
      await this.deps.engine.getSession().stop();
      useSessionStore.getState().setOverlay(null);
      useSessionStore.getState().resetUi();
      this.narrationVoiceId = null;
      await this.directorSessionEffect(
        { type: "sessionEnded", sessionId: this.session.sessionId ?? "", at: Date.now() },
        story,
      );
      await this.deps.location.setMode("idle");
      await this.deps.location.setMode("foreground");
    } finally {
      this.endingSession = false;
    }
  }

  private stillWantPlay(fragmentId: string): boolean {
    return (
      this.session.phase === "exploring" &&
      this.session.playing?.fragmentId === fragmentId
    );
  }

  /** ADR 0014: show leave-early copy while paused or outside the circle. */
  private leavingEarlyHintFor(
    overlay: NonNullable<OverlayModel>,
  ): string | undefined {
    if (overlay.paused) return strings.leavingEarlyHint;
    const f = this.packed?.world.fragments.find(
      (frag) => frag.id === overlay.fragmentId,
    );
    const last =
      this.session.recentFixes[this.session.recentFixes.length - 1];
    if (!f || !last || f.visibility === "physical") return undefined;
    if (f.radiusM === undefined) return undefined;
    const r = this.packed!.world.settings.accessibleTrigger
      ? Math.max(f.radiusM, ACCESSIBLE_RADIUS_M)
      : f.radiusM;
    const outside =
      distanceMeters({ lat: last.lat, lng: last.lng }, f) > r;
    return outside ? strings.leavingEarlyHint : undefined;
  }

  private refreshLeavingEarlyHint(): void {
    const overlay = useSessionStore.getState().overlay;
    if (!overlay) return;
    const hint = this.leavingEarlyHintFor(overlay);
    if (overlay.leavingEarlyHint === hint) return;
    useSessionStore.getState().setOverlay({
      ...overlay,
      leavingEarlyHint: hint,
    });
  }

  private async abandonPlay(
    play: PlayRequest,
    focusAcquired: boolean,
  ): Promise<void> {
    pushAudioBreadcrumb(`play-abandoned ${tail8(play.fragmentId)}`);
    const overlay = useSessionStore.getState().overlay;
    if (
      overlay?.fragmentId === play.fragmentId &&
      this.session.playing?.fragmentId !== play.fragmentId
    ) {
      useSessionStore.getState().setOverlay(null);
    }
    // Defense in depth: release focus/notification if start won a race with stop.
    if (focusAcquired && this.session.phase !== "exploring") {
      try {
        await this.deps.engine.getSession().stop();
      } catch {
        // best-effort
      }
    }
  }

  private async handlePlayNow(play: PlayRequest, story: StoryState): Promise<void> {
    const meta = this.packed?.meta[play.fragmentId];
    const asset = meta?.narrationByWindow[play.version.timeWindow];
    const title = asset?.title ?? "";
    const tier =
      this.packed?.world.fragments.find((f) => f.id === play.fragmentId)?.tier ?? "leaf";

    useSessionStore.getState().setPlayRequest(play);
    useSessionStore.getState().setOverlay({
      title,
      tier,
      progress: 0,
      paused: false,
      fragmentId: play.fragmentId,
    });
    useSessionStore.getState().setTeaser(null);

    try {
      await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    } catch {
      // G3 best-effort
    }
    if (!this.stillWantPlay(play.fragmentId)) {
      await this.abandonPlay(play, false);
      return;
    }

    const audioSession = this.deps.engine.getSession();
    if (!audioSession.isStarted()) {
      const ok = await audioSession.start({ title, artist: "InTell" });
      pushAudioBreadcrumb(`handlePlay:start ok=${ok} title=${title}`);
      if (!this.stillWantPlay(play.fragmentId)) {
        await this.abandonPlay(play, ok);
        return;
      }
      // F2: focus denied — pause UI, do not hand the director a playing narration.
      if (!ok) {
        await this.dispatchNow({ type: "narrationPaused", at: Date.now() });
        useSessionStore.getState().setOverlay({
          title,
          tier,
          progress: 0,
          paused: true,
          fragmentId: play.fragmentId,
          busyHint: strings.audioBusyTap,
        });
        return;
      }
    } else {
      await audioSession.update({ title, artist: "InTell" }, "playing");
      if (!this.stillWantPlay(play.fragmentId)) {
        await this.abandonPlay(play, true);
        return;
      }
      await audioSession.userPlay();
      if (!this.stillWantPlay(play.fragmentId)) {
        await this.abandonPlay(play, true);
        return;
      }
    }

    pushAudioBreadcrumb(
      `handlePlay:directorPlay fragment=${tail8(play.fragmentId)}`,
    );
    await this.directorSessionEffect(
      {
        type: "play",
        fragmentId: play.fragmentId,
        revisionNo: play.revisionNo,
        sha: asset?.sha,
        title,
        breathPointsMs: asset?.breathPointsMs,
        durationMs: asset?.durationMs,
      },
      story,
    );
  }

  private async directorSessionEffect(
    effect: DirectorSessionEffect,
    story: StoryState,
  ): Promise<void> {
    if (!this.packed) return;
    const groveId =
      this.session.currentGroveId ?? this.packed.world.groves[0]?.id ?? "unknown";
    const world = await this.directorWorld(groveId);
    const audioSec = this.safeAudioSec();
    const wallAtMs = Date.now();
    const first = directorStep(
      this.director,
      { type: "story", story, audioSec, wallAtMs },
      world,
    );
    this.director = first.state;
    const second = directorStep(
      this.director,
      { type: "sessionEffect", effect, audioSec, wallAtMs },
      world,
    );
    this.director = second.state;
    // MOB-2: apply every step's commands (matches admin Simulator).
    await this.applyCommands([...first.commands, ...second.commands]);
    if (this.session.phase === "exploring") {
      await setKv(this.deps.db, DIRECTOR_KV_KEY, directorJsonForDisk(this.director));
    }
  }

  /** AUDIO-ANCHOR-1: one-shot crumbs when the bar clock arms / chord was held. */
  private emitAnchorArmCrumbs(): void {
    const armedAt = this.director.lastAnchorArmedAtSec;
    const stemsReadyMs = this.director.lastAnchorStemsReadyMs;
    if (armedAt != null && stemsReadyMs != null) {
      pushAudioBreadcrumb(
        `anchor armed at=${armedAt.toFixed(3)} stemsReadyMs=${stemsReadyMs}`,
      );
    }
    const held = this.director.lastChordHoldWaitedMs;
    if (held != null && held > 0) {
      pushAudioBreadcrumb(`chord held until anchor waitedMs=${held}`);
    }
    if (armedAt != null || held != null) {
      this.director = {
        ...this.director,
        lastAnchorArmedAtSec: null,
        lastAnchorStemsReadyMs: null,
        lastChordHoldWaitedMs: null,
      };
    }
  }

  private async applyCommands(
    commands: Parameters<typeof applyDirectorCommands>[0],
  ): Promise<void> {
    this.emitAnchorArmCrumbs();
    try {
      this.voices = await applyDirectorCommands(
        commands,
        {
          // ExploringEngine widens onRemoteCommand; director only needs AudioEngine mix APIs.
          engine: this.deps.engine as Parameters<
            typeof applyDirectorCommands
          >[1]["engine"],
          resolveUri: (sha) => this.packed?.assetUris[sha] ?? null,
          resolveDurationMs: (sha) => {
            if (!this.packed) return null;
            for (const meta of Object.values(this.packed.meta)) {
              for (const asset of Object.values(meta.narrationByWindow)) {
                if (asset?.sha === sha && asset.durationMs > 0) {
                  return asset.durationMs;
                }
              }
            }
            return null;
          },
          setNowPlaying: (title) => {
            void this.deps.engine.getSession().update({ title, artist: "InTell" }, "playing");
          },
          onHapticTrigger: undefined,
          // Prefetch load failures arrive after applyCommands returns — enqueue.
          onAssetFailed: (sha) => {
            void this.serial(() => this.reportAssetFailed(sha));
          },
          onBuffersReady: (shas) => {
            void this.serial(() => this.reportBuffersReady(shas));
          },
          onMusicLoopStarted: (startedAtSec) => {
            // Real sample-0 time — keep the bar grid on the stems, not the arm time.
            if (this.director.musicLoopAnchorSec !== startedAtSec) {
              this.director = {
                ...this.director,
                musicLoopAnchorSec: startedAtSec,
              };
            }
          },
          reduceMotion: getReduceMotionCached(),
          tempoBpm: this.directorTempoBpm,
          meterBeats: this.directorMeterBeats,
          musicLoopAnchorSec: this.director.musicLoopAnchorSec,
        },
        this.voices,
      );
      // RC6: track the *engine* voice id (not the director command id).
      const playCmd = [...commands].reverse().find((c) => c.type === "playNarration");
      if (playCmd && playCmd.type === "playNarration") {
        const voice = this.voices.get(playCmd.id) as { id: string } | undefined;
        if (voice?.id) this.narrationVoiceId = voice.id;
        this.narrationSeekStartMs = playCmd.startAtMs ?? 0;
        this.narrationMountWallAtMs = Date.now();
        this.narrationPlayingSha = playCmd.sha;
      }
    } catch (e) {
      const message = e instanceof Error ? e.message : "failed";
      pushAudioBreadcrumb(`applyCommands ${message}`);
      const sha =
        e && typeof e === "object" && "sha" in e
          ? String((e as { sha: string }).sha)
          : null;
      if (sha) await this.reportAssetFailed(sha);
    }
  }

  private async reportBuffersReady(shas: readonly string[]): Promise<void> {
    if (!this.packed || shas.length === 0) return;
    const groveId =
      this.session.currentGroveId ?? this.packed.world.groves[0]?.id ?? "unknown";
    const world = await this.directorWorld(groveId);
    const result = directorStep(
      this.director,
      {
        type: "buffersReady",
        shas,
        audioSec: this.safeAudioSec(),
        wallAtMs: Date.now(),
      },
      world,
    );
    this.director = result.state;
    await this.applyCommands(result.commands);
    if (this.session.phase === "exploring") {
      await setKv(this.deps.db, DIRECTOR_KV_KEY, directorJsonForDisk(this.director));
    }
  }

  private async reportAssetFailed(sha: string): Promise<void> {
    if (!this.packed) return;
    const groveId =
      this.session.currentGroveId ?? this.packed.world.groves[0]?.id ?? "unknown";
    const world = await this.directorWorld(groveId);
    const result = directorStep(
      this.director,
      {
        type: "assetFailed",
        sha,
        audioSec: this.safeAudioSec(),
        wallAtMs: Date.now(),
      },
      world,
    );
    this.director = result.state;
    await this.applyCommands(result.commands);
  }

  private safeAudioSec(): number {
    try {
      return this.deps.engine.getContextCurrentTime();
    } catch {
      return this.lastHeartbeatAudioSec;
    }
  }

  /**
   * Session tick + afterglow drain (C1). Used by the audio clock and as a
   * backup on every accepted location fix.
   */
  private async runSessionTimers(at: number): Promise<void> {
    if (this.disposed || this.session.phase !== "exploring") return;
    await this.dispatchNow({ type: "tick", at });
    if (
      this.session.afterglowEndsAt !== null &&
      at >= this.session.afterglowEndsAt
    ) {
      await this.dispatchNow({ type: "afterglowElapsed", at });
      useSessionStore.getState().setAfterglow(null);
      useSessionStore.getState().setUnlockBanner(false);
    }
  }

  /** B4 / C1: engine audio-clock tick — session tick + director heartbeat while exploring. */
  private async onAudioClockNow(audioSec: number): Promise<void> {
    if (this.disposed || this.session.phase !== "exploring") return;
    this.audioClockRunCount += 1;
    this.lastHeartbeatAudioSec = audioSec;
    const at = Date.now();

    await this.runSessionTimers(at);

    // Step 4b: while exploring or narration is live, one `diag` line every 5 s.
    const narrLive =
      this.session.playing != null && this.session.playing.pausedAt === null;
    if (
      (this.session.phase === "exploring" || narrLive) &&
      at - this.lastDiagBreadcrumbAt >= 5_000
    ) {
      this.lastDiagBreadcrumbAt = at;
      this.pushDiagBreadcrumb();
    }

    if (!this.packed) return;
    const groveId =
      this.session.currentGroveId ?? this.packed.world.groves[0]?.id ?? "unknown";
    const world = await this.directorWorld(groveId);
    const result = directorStep(
      this.director,
      {
        type: "heartbeat",
        audioSec,
        wallAtMs: at,
      },
      world,
    );
    this.director = result.state;
    await this.applyCommands(result.commands);
  }

  private async onVoiceEndedNow(e: {
    voiceId: string;
    kind: string;
    reason: "ended" | "cancelled";
  }): Promise<void> {
    if (!this.packed) return;
    const groveId =
      this.session.currentGroveId ?? this.packed.world.groves[0]?.id ?? "unknown";
    const world = await this.directorWorld(groveId);
    const audioSec = this.safeAudioSec();
    const wallAtMs = Date.now();

    if (e.kind !== "heartbeat") {
      const voiceKind =
        e.kind === "narration"
          ? ("narration" as const)
          : e.kind === "oneshot"
            ? ("accent" as const)
            : e.kind === "bed"
              ? ("bed" as const)
              : e.kind === "stem"
                ? ("stem" as const)
                : ("moment" as const);
      const dir = directorStep(
        this.director,
        {
          type: "voiceEnded",
          voiceId: e.voiceId,
          kind: voiceKind,
          audioSec,
          wallAtMs,
        },
        world,
      );
      this.director = dir.state;
      await this.applyCommands(dir.commands);
    }

    // RC6: replacements report "cancelled" and must not end the session's
    // narration (unless we are tearing down the exploring session). Natural
    // "ended" completes even if narrationVoiceId lagged the engine (sync
    // onended during playNarration) — the engine contract is that only a true
    // natural end uses "ended".
    if (e.kind !== "narration" || !this.session.playing) return;
    if (e.reason === "cancelled") {
      if (!this.endingSession) return;
      if (
        this.narrationVoiceId != null &&
        e.voiceId !== this.narrationVoiceId
      ) {
        return;
      }
    } else if (
      this.narrationVoiceId != null &&
      e.voiceId !== this.narrationVoiceId
    ) {
      // Stale "ended" from a swept/replaced id — ignore.
      return;
    }

    const at = Date.now();
    // Rate field-check: wall time from this (re)mount only — not session
    // startedAt (which includes pre-remount and interruption time; A10 FP).
    const mountWallPlayedMs =
      this.narrationMountWallAtMs > 0
        ? Math.max(0, at - this.narrationMountWallAtMs)
        : 0;
    const sessionWallPlayedMs =
      this.session.playing != null
        ? Math.max(
            0,
            at -
              this.session.playing.startedAt -
              this.session.playing.pausedTotalMs,
          )
        : 0;
    const playedMs = Math.max(
      0,
      this.director.narration.positionMs || sessionWallPlayedMs,
    );
    const reason =
      e.reason === "ended"
        ? "natural"
        : this.endingSession
          ? "stopped"
          : "interrupted";

    // Field check: mount wall vs remaining asset from that mount's startAtMs.
    if (reason === "natural" && this.narrationPlayingSha) {
      this.checkPlaybackRateMismatch(mountWallPlayedMs);
    }

    this.narrationVoiceId = null;
    this.narrationPlayingSha = null;
    this.narrationSeekStartMs = 0;
    this.narrationMountWallAtMs = 0;
    await this.dispatchNow({
      type: "narrationEnded",
      at,
      reason,
      playedMs,
    });
  }

  /**
   * Walk field check: if natural playback wall time (excluding pause and the
   * resume seek) drifts >3% from the remaining asset duration, breadcrumb it.
   * Catches 44.1→48 kHz (~9%) rate bugs the duration guard misses.
   */
  private checkPlaybackRateMismatch(wallPlayedMs: number): void {
    const sha = this.narrationPlayingSha;
    if (!sha || !this.packed) return;
    let durationMs: number | null = null;
    for (const meta of Object.values(this.packed.meta)) {
      for (const asset of Object.values(meta.narrationByWindow)) {
        if (asset?.sha === sha && asset.durationMs > 0) {
          durationMs = asset.durationMs;
          break;
        }
      }
      if (durationMs != null) break;
    }
    if (durationMs == null || durationMs <= 0) return;
    const expectedMs = Math.max(0, durationMs - this.narrationSeekStartMs);
    if (expectedMs <= 0) return;
    const drift = Math.abs(wallPlayedMs - expectedMs) / expectedMs;
    if (drift > 0.03) {
      pushAudioBreadcrumb(
        `playback-rate-mismatch ${sha.slice(0, 8)} expected=${Math.round(expectedMs)} played=${Math.round(wallPlayedMs)}`,
      );
    }
  }

  private async onNarrationProgressNow(p: {
    positionMs: number;
    durationMs: number;
  }): Promise<void> {
    if (!this.packed || this.session.phase !== "exploring") return;
    const groveId =
      this.session.currentGroveId ?? this.packed.world.groves[0]?.id ?? "unknown";
    const world = await this.directorWorld(groveId);
    const result = directorStep(
      this.director,
      {
        type: "narrationProgress",
        positionMs: p.positionMs,
        durationMs: p.durationMs,
        audioSec: this.safeAudioSec(),
        wallAtMs: Date.now(),
      },
      world,
    );
    this.director = result.state;
    // MOB-2: apply progress-step commands (preloads / M7 stems).
    await this.applyCommands(result.commands);
    if (result.commands.length > 0 && this.session.phase === "exploring") {
      await setKv(this.deps.db, DIRECTOR_KV_KEY, directorJsonForDisk(this.director));
    }
    const overlay = useSessionStore.getState().overlay;
    if (overlay && p.durationMs > 0) {
      const next = {
        ...overlay,
        progress: Math.min(1, p.positionMs / p.durationMs),
      };
      useSessionStore.getState().setOverlay({
        ...next,
        leavingEarlyHint: this.leavingEarlyHintFor(next),
      });
    }
  }

  private async onInterruptionNow(phase: "began" | "ended"): Promise<void> {
    if (!this.packed) return;
    const groveId =
      this.session.currentGroveId ?? this.packed.world.groves[0]?.id ?? "unknown";
    const world = await this.directorWorld(groveId);
    const audioSec = this.safeAudioSec();
    const wallAtMs = Date.now();

    if (phase === "began") {
      // B3 guard: only pause session when something is playing
      if (this.session.playing && this.session.playing.pausedAt === null) {
        await this.dispatchNow({ type: "narrationPaused", at: Date.now() });
        const overlay = useSessionStore.getState().overlay;
        if (overlay) useSessionStore.getState().setOverlay({ ...overlay, paused: true });
      }
      // Ownership: becoming-noisy / userPaused → listener; focus loss → system.
      // Never overwrite an existing listener pause with system.
      if (this.pauseOwner !== "listener") {
        const mode = this.deps.engine.getSession().getMode();
        if (mode === "noisyPaused" || mode === "userPaused") {
          this.pauseOwner = "listener";
        } else {
          this.pauseOwner = "system";
        }
      }
      const result = directorStep(
        this.director,
        {
          type: "interruption",
          phase: "began",
          shouldResume: true,
          audioSec,
          wallAtMs,
        },
        world,
      );
      this.director = result.state;
      // Focus path already fade-suspended the engine (B·S3); don't double-pause.
      await this.applyCommands(
        result.commands.filter((c) => c.type !== "suspend" && c.type !== "resume"),
      );
      return;
    }

    // ended
    if (this.pauseOwner === "listener") {
      // Defer remount until the listener resumes (resumeNow remounts while still paused).
      this.deferredInterruptionEnded = true;
      return;
    }
    // Listener resume may already have applied the director step (userPlay → ended
    // enqueued behind togglePause). Skip a second remount.
    if (!this.director.suspended && !this.deferredInterruptionEnded) {
      return;
    }
    this.deferredInterruptionEnded = false;
    await this.applyInterruptionEndedDirector(world, audioSec, wallAtMs);
    if (this.session.playing && this.session.playing.pausedAt !== null) {
      await this.dispatchNow({ type: "narrationResumed", at: Date.now() });
      const overlay = useSessionStore.getState().overlay;
      if (overlay) {
        useSessionStore.getState().setOverlay({
          ...overlay,
          paused: false,
          busyHint: undefined,
        });
      }
    }
    this.pauseOwner = null;
  }

  private async applyDeferredInterruptionEndedIfNeeded(): Promise<void> {
    if (!this.deferredInterruptionEnded && !this.director.suspended) return;
    this.deferredInterruptionEnded = false;
    if (!this.packed) return;
    const groveId =
      this.session.currentGroveId ?? this.packed.world.groves[0]?.id ?? "unknown";
    const world = await this.directorWorld(groveId);
    await this.applyInterruptionEndedDirector(
      world,
      this.safeAudioSec(),
      Date.now(),
    );
  }

  private async applyInterruptionEndedDirector(
    world: Awaited<ReturnType<ExploringRuntime["directorWorld"]>>,
    audioSec: number,
    wallAtMs: number,
  ): Promise<void> {
    const result = directorStep(
      this.director,
      {
        type: "interruption",
        phase: "ended",
        shouldResume: true,
        audioSec,
        wallAtMs,
      },
      world,
    );
    this.director = result.state;
    // F3: focus path owns resumeAfterFade; filter director resume to avoid a double resume.
    // Keep playNarration remounts (resume at last breath point — R1 tuning later).
    await this.applyCommands(
      result.commands.filter(
        (c) => c.type !== "suspend" && c.type !== "resume",
      ),
    );
  }

  private async onRouteNow(route: AudioRoute): Promise<void> {
    if (!this.packed) return;
    const groveId =
      this.session.currentGroveId ?? this.packed.world.groves[0]?.id ?? "unknown";
    const world = await this.directorWorld(groveId);
    const result = directorStep(
      this.director,
      {
        type: "settings",
        settings: { ...this.directorSettingsFromKv(route), route },
        audioSec: this.safeAudioSec(),
        wallAtMs: Date.now(),
      },
      world,
    );
    this.director = result.state;
    await this.applyCommands(result.commands);
  }

  /**
   * R2 / M6-reset-step4 follow-up: give the director its `location` input so
   * preloads and the threshold motif use the right Day/Night, depth and grove.
   * No-op until a fix has been accepted this session. Coordinates stay in memory.
   */
  private async feedDirectorLocationNow(at: number): Promise<void> {
    if (!this.packed || !this.lastFixPoint) return;
    if (this.session.phase !== "exploring") return;

    const point = { lat: this.lastFixPoint.lat, lng: this.lastFixPoint.lng };
    const groveId =
      this.session.currentGroveId ?? this.packed.world.groves[0]?.id ?? null;
    if (!groveId) return;

    const grove =
      this.packed.world.groves.find((g) => g.id === groveId) ??
      this.packed.world.groves[0];
    if (!grove) return;

    const insideGrove = pointInPolygon(point, grove.boundary);
    const depthM = insideGrove
      ? distanceInsideMeters(point, grove.boundary)
      : undefined;
    const timeWindow =
      this.lastWindow ?? this.packed.world.timeWindow ?? "day";
    // Calendar month 1–12 (ambience nesting / wildlife mute).
    const month = new Date(at).getMonth() + 1;

    const world = await this.directorWorld(groveId);
    const result = directorStep(
      this.director,
      {
        type: "location",
        point,
        // Location course stays null (pre–SOUND-V2). Heading drives wobble separately.
        courseDeg: null,
        depthM,
        month,
        timeWindow,
        insideGrove,
        audioSec: this.safeAudioSec(),
        wallAtMs: at,
      },
      world,
    );
    this.director = result.state;
    await this.applyCommands(result.commands);
    this.maybeStemClockOffsetBreadcrumb();
  }

  /** Log stem playhead vs bar-clock offset while music plays (≤ every 30 s). */
  private maybeStemClockOffsetBreadcrumb(): void {
    const anchor = this.director.musicLoopAnchorSec;
    const groupId = this.director.musicGroupId;
    if (anchor == null || !groupId) return;
    const now = Date.now();
    if (now - this.lastStemOffsetBreadcrumbAt < 30_000) return;
    const engine = this.deps.engine as {
      stemClockOffsetMs?: (
        id: string,
        anchorSec: number,
        nowSec?: number,
      ) => number | null;
    };
    const offset = engine.stemClockOffsetMs?.(
      groupId,
      anchor,
      this.safeAudioSec(),
    );
    if (offset == null || !Number.isFinite(offset)) return;
    this.lastStemOffsetBreadcrumbAt = now;
    pushAudioBreadcrumb(
      `stemClockOffsetMs=${offset.toFixed(1)} anchor=${tail8(groupId)}`,
    );
  }

  /**
   * HeadingService → foundation wobble (never logs heading; never feeds courseDeg).
   * Deadband 5°, at most 4 kicks/sec; gated by speaker route and Reduce Motion.
   */
  private onHeadingDeg(deg: number): void {
    const prev = this.lastHeadingDeg;
    this.lastHeadingDeg = deg;
    if (prev == null) return;
    if (this.session.phase !== "exploring" || this.endingSession) return;
    const turn = shortestTurnDeg(prev, deg);
    if (Math.abs(turn) < 5) return;
    const now = Date.now();
    if (now - this.lastWobbleKickAtMs < 250) return;
    this.lastWobbleKickAtMs = now;
    const kick = foundationWobbleKick(turn);
    if (!kick) return;
    const diagRoute = this.deps.engine.getDiagnostics().route;
    const route: "headphones" | "speaker" | "external" =
      diagRoute === "speaker"
        ? "speaker"
        : diagRoute === "bluetooth"
          ? "external"
          : "headphones";
    if (
      !foundationWobbleAllowed({
        route,
        reduceMotion: getReduceMotionCached(),
      })
    ) {
      return;
    }
    const groupId = this.director.musicGroupId;
    if (!groupId) return;
    const engine = this.deps.engine as ExploringEngine & {
      kickFoundationWobble?: (
        id: string,
        p: { peakPan: number; settleMs: number },
      ) => void;
    };
    engine.kickFoundationWobble?.(groupId, {
      peakPan: kick.peakPan,
      settleMs: kick.settleMs,
    });
  }

  /** B5: Day/Night from region sun reference. */
  private async dispatchWindowIfNeeded(at: number, force: boolean): Promise<void> {
    if (!this.packed?.sunReference || !this.packed.timeZone) return;
    const window = currentTimeWindow(
      new Date(at),
      this.packed.sunReference,
      this.packed.timeZone,
    );
    if (!force && window === this.lastWindow) return;
    if (window === this.lastWindow && !force) return;
    const prev = this.lastWindow;
    this.lastWindow = window;
    if (this.packed) {
      this.packed = {
        ...this.packed,
        world: { ...this.packed.world, timeWindow: window },
      };
    }
    if (force && prev === null) {
      // First computation — still dispatch so the machine has the window
    }
    if (prev !== null || force) {
      await this.dispatchNow({ type: "windowChanged", at, timeWindow: window });
    }
  }
}
