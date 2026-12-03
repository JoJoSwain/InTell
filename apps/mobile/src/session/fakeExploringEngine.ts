/**
 * Test double for ExploringRuntime (B8). Not used in production.
 */
import type {
  AudioRoute,
  BufferHandle,
  BusId,
  EngineDiagnostics,
  LoopGroupHandle,
  NowPlayingMeta,
  VoiceHandle,
} from "@intell/shared";
import {
  BUS_DEFAULT_DB,
  VoiceLedger,
  mintVoiceIncarnation,
  nextIncarnationSeq,
  logicalVoiceId,
} from "@intell/shared";
import type { AudioSessionController } from "../audio/session/AudioSessionController";
import type { ExploringEngine, VoiceEndedEvent } from "./enginePort";

const KNOWN_BUSES = new Set<string>(Object.keys(BUS_DEFAULT_DB));

type RemoteCmd =
  | "play"
  | "pause"
  | "skipForward"
  | "skipBackward"
  | "next"
  | "stopExploring";

export class FakeAudioSession {
  started = false;
  stopped = false;
  focusRequests = 0;
  /** When true, the next start() returns false (F2). */
  denyNextStart = false;
  /**
   * When set, `start()` awaits this before completing (R1: stop-during-handlePlay).
   * Cleared after the wait.
   */
  startBarrier: Promise<void> | null = null;
  /** True while `start()` is blocked on `startBarrier`. */
  startWaiting = false;
  private busy: "ok" | "audioBusy" | "notificationDenied" = "ok";
  private mode:
    | "userPaused"
    | "playing"
    | "ducked"
    | "suspendedTransient"
    | "suspendedLoss"
    | "noisyPaused" = "userPaused";
  private remote: ((c: string) => void | Promise<void>) | null = null;

  isStarted(): boolean {
    return this.started;
  }

  getMode(): string {
    return this.mode;
  }

  getBusy(): string {
    return this.busy;
  }

  setRemoteHandler(handler: ((c: string) => void | Promise<void>) | null): void {
    this.remote = handler;
  }

  async start(_meta: { title: string; artist: string }): Promise<boolean> {
    this.focusRequests += 1;
    if (this.startBarrier) {
      this.startWaiting = true;
      const barrier = this.startBarrier;
      this.startBarrier = null;
      await barrier;
      this.startWaiting = false;
    }
    if (this.denyNextStart) {
      this.denyNextStart = false;
      this.busy = "audioBusy";
      this.started = false;
      return false;
    }
    this.started = true;
    this.stopped = false;
    this.busy = "ok";
    this.mode = "playing";
    return true;
  }

  async update(
    _meta: { title: string; artist: string },
    _state: string,
  ): Promise<void> {
    // no-op
  }

  async requestFocus(): Promise<boolean> {
    this.focusRequests += 1;
    return true;
  }

  /** Wired by FakeExploringEngine to log resume order + unmute remount. */
  onUserPlay: (() => void) | null = null;
  onUserPause: (() => void) | null = null;

  async userPlay(): Promise<boolean> {
    this.mode = "playing";
    this.onUserPlay?.();
    return true;
  }

  async userPause(): Promise<void> {
    this.mode = "userPaused";
    this.onUserPause?.();
  }

  async stop(): Promise<void> {
    this.started = false;
    this.stopped = true;
    this.mode = "userPaused";
  }

  /** Test helper: fire a remote command through the wired session handler. */
  async emitRemote(command: string): Promise<void> {
    await this.remote?.(command);
  }
}

export class FakeExploringEngine implements ExploringEngine {
  readonly session = new FakeAudioSession();
  audioSec = 0;
  loads: string[] = [];
  /** Full load args for play-path contract tests (URI + decode Hz). */
  loadCalls: { sha: string; uri: string; sampleRate?: number }[] = [];
  playedNarration: { sha: string; title: string; startAtMs?: number }[] = [];
  /**
   * Resume-path ops for order asserts: `remount` (playNarration while
   * userPaused) then `userPlay`. Cleared via `clearResumeLog()`.
   */
  resumeLog: ("remount" | "userPlay")[] = [];
  /** Voice ids that produced a frame after the latest userPlay. */
  framesAfterUserPlay: string[] = [];
  private userPlaySeen = false;
  /** Narration attempts refused while still suspended (C4). */
  refusedNarration = 0;
  stopAllCalls: number[] = [];
  seekCalls: number[] = [];
  /** How many emitTick calls notified subscribers (C1). */
  tickNotifyCount = 0;
  /** Count of resumeNarration calls (F3). */
  resumeNarrationCalls = 0;
  /** Master gain after stopAll is ~0 until narration restores it (C4). */
  masterLinear = 1;
  private sessionClock = false;
  /** MOB-7: false until exploring session / first play. */
  private contextStarted = false;
  /** Models AudioContext suspended after fadeMasterAndSuspend / stopAll (C4). */
  private contextSuspended = false;
  private narrationVoiceId: string | null = null;
  private narrationPaused = false;
  private narrationPositionMs = 0;
  private lastNarration: { h: BufferHandle; meta: NowPlayingMeta } | null =
    null;
  /** Simulated master RMS dBFS while a narration voice is live. */
  private outputLevelDb = -90;
  private tickSubs = new Set<(t: number) => void>();
  private voiceEndedSubs = new Set<
    (e: VoiceEndedEvent) => void | Promise<void>
  >();
  private progressSubs = new Set<
    (p: { positionMs: number; durationMs: number }) => void
  >();
  private interruptionSubs = new Set<(e: "began" | "ended") => void>();
  private routeSubs = new Set<(r: AudioRoute) => void>();
  private remoteSubs = new Set<(c: RemoteCmd) => void>();

  async init(): Promise<void> {
    // Wire session remotes into engine subscribers (mirrors RNAudioApiEngine).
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
        this.seekNarration(Math.max(0, this.narrationPositionMs - 10_000));
        for (const cb of this.remoteSubs) cb("skipBackward");
        return;
      }
      if (command === "stopExploring") {
        for (const cb of this.remoteSubs) cb("stopExploring");
      }
    });
    this.session.onUserPlay = () => {
      this.resumeLog.push("userPlay");
      this.userPlaySeen = true;
      this.narrationPaused = false;
      this.contextSuspended = false;
      this.masterLinear = 1;
      if (this.narrationVoiceId) this.outputLevelDb = -25;
    };
    this.session.onUserPause = () => {
      this.narrationPaused = true;
      this.contextSuspended = true;
      this.masterLinear = 0.0001;
      this.outputLevelDb = -90;
    };
  }

  clearResumeLog(): void {
    this.resumeLog = [];
    this.framesAfterUserPlay = [];
    this.userPlaySeen = false;
  }

  /**
   * Simulate one audible frame from the live narration voice (only when
   * output is resumed — not while remounted under userPaused).
   */
  emitNarrationFrame(): void {
    if (
      !this.narrationVoiceId ||
      this.narrationPaused ||
      this.session.getMode() !== "playing"
    ) {
      return;
    }
    if (this.userPlaySeen) {
      this.framesAfterUserPlay.push(this.narrationVoiceId);
    }
  }

  getSession(): AudioSessionController {
    return this.session as unknown as AudioSessionController;
  }

  getContextCurrentTime(): number {
    return this.audioSec;
  }

  /**
   * When set, the next `load()` awaits this before completing (R1 review:
   * pause-during-decode / prefetch tests). Cleared after the wait.
   */
  loadBarrier: Promise<void> | null = null;
  /** True while `load()` is blocked on `loadBarrier`. */
  loadWaiting = false;
  /** When true, the next load rejects after any barrier. */
  failNextLoad = false;
  /**
   * When set, the next `load()` returns this durationMs once (duration-mismatch
   * guard tests). Cleared after use.
   */
  nextLoadDurationMs: number | null = null;
  /** Default durationMs for loads (matches fixture narration). */
  defaultLoadDurationMs = 2_000;
  /**
   * Context rate reported to loadAtContextRate. Tests often use 48000; R1
   * regression tests may use 44100. Only returned after ensureAudioContext.
   */
  contextSampleRate = 48_000;
  /** When false, getContextSampleRate throws until ensureAudioContext (R1). */
  contextReady = false;
  /** When true, ensureAudioContext throws (R1 director-step must not throw). */
  failEnsureAudioContext = false;
  /**
   * When set, the next `load()` reports this as the buffer sampleRate once
   * (decode-rate-mismatch guard). Cleared after use.
   */
  nextLoadBufferSampleRate: number | null = null;
  /**
   * When set, the next `load()` reports this as buffer length once (loop lens).
   * Cleared after use. Prefer `lengthSamplesBySha` for multi-stem groups.
   */
  nextLoadLengthSamples: number | null = null;
  /** Per-sha exact sample counts for loop-lens tests (overrides duration math). */
  lengthSamplesBySha = new Map<string, number>();
  /**
   * When true, `padBufferToExactBars` rewrites length to `padTargetSamples`
   * (or length+1) so loop-lens can assert `padded=yes`.
   */
  padActuallyChanges = false;
  padTargetSamples: number | null = null;
  private bufferSampleRateBySha = new Map<string, number>();
  private bufferLengthBySha = new Map<string, number>();
  private invalidated = new Set<string>();
  /** Mirrors RNAudioApiEngine: coalesce concurrent loads of the same sha. */
  private inflightLoads = new Map<string, Promise<BufferHandle>>();
  /** How many decode bodies actually ran (not coalesced joins). */
  decodeStarts = 0;
  /** Test log of buffer invalidations (bed unload). */
  invalidatedShas: string[] = [];

  ensureAudioContext(): void {
    if (this.failEnsureAudioContext) {
      throw new Error("ensureAudioContext failed");
    }
    this.contextReady = true;
    this.contextStarted = true;
  }

  getContextSampleRate(): number {
    // Match RN: ensure first, never invent a rate without a context (R1).
    this.ensureAudioContext();
    return this.contextSampleRate;
  }

  getBufferSampleRate(sha: string): number | undefined {
    return this.bufferSampleRateBySha.get(sha);
  }

  getBufferLengthSamples(sha: string): number | undefined {
    return this.bufferLengthBySha.get(sha);
  }

  async load(sha: string, uri: string, sampleRate?: number): Promise<BufferHandle> {
    this.loads.push(sha);
    this.loadCalls.push({ sha, uri, sampleRate });
    const pending = this.inflightLoads.get(sha);
    if (pending) return pending;
    const decode = this.runLoad(sha, sampleRate);
    this.inflightLoads.set(sha, decode);
    try {
      return await decode;
    } finally {
      this.inflightLoads.delete(sha);
    }
  }

  private async runLoad(
    sha: string,
    sampleRate?: number,
  ): Promise<BufferHandle> {
    this.decodeStarts += 1;
    if (this.loadBarrier) {
      this.loadWaiting = true;
      const barrier = this.loadBarrier;
      this.loadBarrier = null;
      await barrier;
      this.loadWaiting = false;
    }
    if (this.failNextLoad) {
      this.failNextLoad = false;
      throw new Error(`load failed: ${sha}`);
    }
    let durationMs = this.defaultLoadDurationMs;
    if (this.nextLoadDurationMs != null) {
      durationMs = this.nextLoadDurationMs;
      this.nextLoadDurationMs = null;
    }
    let bufRate = sampleRate ?? this.contextSampleRate;
    if (this.nextLoadBufferSampleRate != null) {
      bufRate = this.nextLoadBufferSampleRate;
      this.nextLoadBufferSampleRate = null;
    }
    this.bufferSampleRateBySha.set(sha, bufRate);
    let lengthSamples =
      this.lengthSamplesBySha.get(sha) ??
      Math.round((durationMs / 1000) * bufRate);
    if (this.nextLoadLengthSamples != null) {
      lengthSamples = this.nextLoadLengthSamples;
      this.nextLoadLengthSamples = null;
    }
    this.bufferLengthBySha.set(sha, lengthSamples);
    this.invalidated.delete(sha);
    return { sha, durationMs };
  }

  invalidateBuffer(sha: string): void {
    this.invalidated.add(sha);
    this.invalidatedShas.push(sha);
    this.inflightLoads.delete(sha);
    this.bufferSampleRateBySha.delete(sha);
  }

  playNarration(
    h: BufferHandle,
    meta: NowPlayingMeta,
    startAtMs?: number,
  ): VoiceHandle {
    // Remount while listener-paused: cancel old voice silently; keep output
    // muted until userPlay so the old offset never plays after resume.
    const remountWhilePaused = this.session.getMode() === "userPaused";
    if (remountWhilePaused) {
      this.resumeLog.push("remount");
    }

    // C4 narration start: focus → resume → restore master (prepareMixStart minus spike).
    // Stay muted when remounting under userPaused (output resumes on userPlay).
    this.contextStarted = true;
    void this.session.requestFocus();
    if (!remountWhilePaused) {
      this.contextSuspended = false;
      this.masterLinear = 1;
      this.narrationPaused = false;
      this.outputLevelDb = -25;
    } else {
      this.narrationPaused = true;
      this.outputLevelDb = -90;
    }

    // RC6: replacing a live narration stops the old voice as "cancelled".
    const previousId = this.narrationVoiceId;
    const id = `narr-${this.playedNarration.length + 1}`;
    this.narrationVoiceId = id;
    this.lastNarration = { h, meta };
    if (startAtMs != null) this.narrationPositionMs = startAtMs;
    this.playedNarration.push({ sha: h.sha, title: meta.title, startAtMs });
    if (previousId) {
      queueMicrotask(() => {
        void this.emitVoiceEndedKeepCurrent({
          voiceId: previousId,
          kind: "narration",
          reason: "cancelled",
          appState: "active",
        });
      });
    }
    return { id };
  }

  /**
   * Test helper: play without the C4 prepare path. Refuses while suspended /
   * muted after stopAll (models pre-fix silence).
   */
  playNarrationWhileSuspended(
    h: BufferHandle,
    meta: NowPlayingMeta,
  ): VoiceHandle | null {
    if (this.contextSuspended || this.masterLinear < 0.5) {
      this.refusedNarration += 1;
      return null;
    }
    return this.playNarration(h, meta);
  }

  pauseNarration(): void {
    this.contextSuspended = true;
    this.masterLinear = 0.0001;
    this.narrationPaused = true;
    this.outputLevelDb = -90;
  }

  resumeNarration(): void {
    this.resumeNarrationCalls += 1;
    this.contextSuspended = false;
    this.masterLinear = 1;
    this.narrationPaused = false;
    if (this.narrationVoiceId) this.outputLevelDb = -25;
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
    this.oneshots.push({ sha: h.sha, bus: p.bus });
    return { id: `oneshot-${this.oneshots.length}` };
  }

  /** Test log of bed crossfades. */
  bedCrossfades: { toSha: string; bus: BusId }[] = [];
  /** Test log of loop group starts. */
  loopStarts: { bus: BusId; stemCount: number; id: string }[] = [];
  /** Test log of chords (SOUND-V2). */
  chords: { id: string; sha: string; logicalId: string }[] = [];
  oneshots: { sha: string; bus: BusId }[] = [];
  /** Test log of stops (loop / chord instance ids). */
  stops: { id: string; kind: "loop" | "chord"; whenSec?: number }[] = [];
  /** Live instances (incarnation ids) — fading ones stay until releaseFading. */
  liveInstances = new Set<string>();
  /** Instances scheduled to fade (still in ledger until released). */
  fadingInstances = new Set<string>();
  readonly voiceLedger = new VoiceLedger();
  private incarnationCounters = new Map<string, number>();
  private logicalCurrent = new Map<string, string>();
  cmdFails: string[] = [];

  startLoopGroup(
    bus: BusId = "music",
    stems: {
      h: BufferHandle;
      gainDb: number;
      loopStartMs: number;
      loopEndMs: number;
    }[] = [],
    opts?: { whenSec?: number; fadeInMs?: number; id?: string },
  ): LoopGroupHandle {
    const logicalId = opts?.id ?? `loop-${this.loopStarts.length + 1}`;
    const incarnation = mintVoiceIncarnation(
      logicalId,
      nextIncarnationSeq(this.incarnationCounters, logicalId),
    );
    // Mirror RN: if whenSec is already past, start at "now" and report it.
    const startedAtSec =
      opts?.whenSec != null
        ? Math.max(opts.whenSec, this.audioSec)
        : this.audioSec;
    try {
      for (let i = 0; i < Math.max(stems.length, 1); i += 1) {
        const stemId = incarnation.stemId(i);
        this.voiceLedger.create(stemId, "stem", null);
        this.voiceLedger.markStarted(stemId, startedAtSec);
        this.liveInstances.add(stemId);
      }
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      this.cmdFails.push(`startLoopGroup ${msg}`);
      throw e;
    }
    this.logicalCurrent.set(logicalId, incarnation.id);
    this.liveInstances.add(incarnation.id);
    this.loopStarts.push({
      bus,
      stemCount: stems.length,
      id: incarnation.id,
    });
    return {
      id: incarnation.id,
      stemCount: stems.length,
      startedAtSec,
    };
  }

  /** Test log of music-loop pad attempts (role-gated in loadAtContextRate). */
  padCalls: { sha: string; tempoBpm: number }[] = [];

  padBufferToExactBars(
    sha: string,
    opts: { tempoBpm: number; meterBeats?: number },
  ): BufferHandle | null {
    this.padCalls.push({ sha, tempoBpm: opts.tempoBpm });
    if (!this.padActuallyChanges) return null;
    const prev = this.bufferLengthBySha.get(sha);
    if (prev == null) return null;
    const next =
      this.padTargetSamples ?? prev + 1;
    if (next === prev) return null;
    this.bufferLengthBySha.set(sha, next);
    const rate = this.bufferSampleRateBySha.get(sha) ?? this.contextSampleRate;
    return { sha, durationMs: (next / rate) * 1000 };
  }

  setLoopGroupGain(): void {
    // no-op
  }

  scheduleSwells(): void {
    // no-op
  }

  cancelSwells(): void {
    // no-op
  }

  kickFoundationWobble(): void {
    // no-op
  }

  cancelScheduledLoopGroup(): void {
    // no-op
  }

  crossfadeBed(
    bus: BusId,
    _from: VoiceHandle | null,
    to: BufferHandle,
    _p: {
      gainDb: number;
      fadeMs: number;
      loopStartMs: number;
      loopEndMs: number;
    },
  ): VoiceHandle {
    this.bedCrossfades.push({ toSha: to.sha, bus });
    return { id: `bed-${this.bedCrossfades.length}` };
  }

  setGain(
    target: VoiceHandle | LoopGroupHandle | BusId,
    _gainDb?: number,
    _rampMs?: number,
  ): void {
    // RC7: match real engine — unknown bus throws so tests catch missing buses.
    if (typeof target === "string" && !KNOWN_BUSES.has(target)) {
      throw new Error(`Unknown bus ${target}`);
    }
  }

  setStemGain(): void {
    // no-op
  }

  startChord(
    h: BufferHandle,
    p: { id?: string; gainDb: number; fadeMs?: number; whenSec?: number },
  ): VoiceHandle {
    const logicalId = p.id ?? `chord-${this.chords.length + 1}`;
    const incarnation = mintVoiceIncarnation(
      logicalId,
      nextIncarnationSeq(this.incarnationCounters, logicalId),
    );
    try {
      this.voiceLedger.create(incarnation.id, "oneshot", null);
      this.voiceLedger.markStarted(incarnation.id, p.whenSec ?? 0);
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      this.cmdFails.push(`startChord ${msg}`);
      throw e;
    }
    this.logicalCurrent.set(logicalId, incarnation.id);
    this.liveInstances.add(incarnation.id);
    this.chords.push({ id: incarnation.id, sha: h.sha, logicalId });
    return { id: incarnation.id };
  }

  updateChord(_id: string, _p: { gainDb: number; rampMs?: number }): void {
    // no-op
  }

  stopChord(id: string, _fadeMs: number, whenSec?: number): void {
    const instanceId =
      this.liveInstances.has(id) || this.fadingInstances.has(id)
        ? id
        : (this.logicalCurrent.get(logicalVoiceId(id)) ?? id);
    this.stops.push({ id: instanceId, kind: "chord", whenSec });
    this.liveInstances.delete(instanceId);
    this.fadingInstances.add(instanceId);
    const logical = logicalVoiceId(id);
    if (this.logicalCurrent.get(logical) === instanceId) {
      this.logicalCurrent.delete(logical);
    }
    try {
      this.voiceLedger.setExpectedEnd(instanceId, (whenSec ?? 0) + 4);
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      this.cmdFails.push(`stopChord ${msg}`);
    }
  }

  /** Finish a fading instance (simulates onEnded after fade). */
  releaseFading(instanceId: string): void {
    this.fadingInstances.delete(instanceId);
    this.voiceLedger.markReleased(instanceId);
    const logical = logicalVoiceId(instanceId);
    const seqMatch = instanceId.match(/#(\d+)$/);
    const seq = seqMatch?.[1];
    if (seq) {
      for (let i = 0; i < 8; i += 1) {
        const stemId = `${logical}-stem-${i}#${seq}`;
        this.fadingInstances.delete(stemId);
        this.liveInstances.delete(stemId);
        this.voiceLedger.markReleased(stemId);
      }
    }
  }

  /** @deprecated SOUND-V2 */
  startBeacon(
    h: BufferHandle,
    p: { id?: string; gainDb: number; pan?: number; lowpassHz?: number },
  ): VoiceHandle {
    return this.startChord(h, { id: p.id, gainDb: p.gainDb });
  }

  /** @deprecated SOUND-V2 */
  updateBeacon(
    id: string,
    p: { gainDb: number; pan?: number; lowpassHz?: number },
  ): void {
    this.updateChord(id, { gainDb: p.gainDb });
  }

  /** @deprecated SOUND-V2 */
  stopBeacon(id: string, fadeMs: number): void {
    this.stopChord(id, fadeMs);
  }

  stop(
    target?: VoiceHandle | LoopGroupHandle,
    _fadeMs?: number,
    whenSec?: number,
  ): void {
    if (!target || typeof target === "string") return;
    const instanceId = target.id;
    this.stops.push({
      id: instanceId,
      kind: "stemCount" in target ? "loop" : "chord",
      whenSec,
    });
    this.liveInstances.delete(instanceId);
    this.fadingInstances.add(instanceId);
    const logical = logicalVoiceId(instanceId);
    if (this.logicalCurrent.get(logical) === instanceId) {
      this.logicalCurrent.delete(logical);
    }
    if ("stemCount" in target) {
      for (let i = 0; i < target.stemCount; i += 1) {
        const stemId = `${logical}-stem-${i}#${instanceId.split("#").pop()}`;
        this.liveInstances.delete(stemId);
        this.fadingInstances.add(stemId);
        try {
          this.voiceLedger.setExpectedEnd(stemId, (whenSec ?? 0) + 1);
        } catch (e) {
          const msg = e instanceof Error ? e.message : String(e);
          this.cmdFails.push(`stop ${msg}`);
        }
      }
    } else {
      try {
        this.voiceLedger.setExpectedEnd(instanceId, (whenSec ?? 0) + 1);
      } catch (e) {
        const msg = e instanceof Error ? e.message : String(e);
        this.cmdFails.push(`stop ${msg}`);
      }
    }
  }

  async stopAll(fadeMs: number): Promise<void> {
    this.stopAllCalls.push(fadeMs);
    const previousId = this.narrationVoiceId;
    this.narrationVoiceId = null;
    this.outputLevelDb = -90;
    // fadeMasterAndSuspend: context suspended, master ~0
    this.contextSuspended = true;
    this.masterLinear = 0.0001;
    if (previousId) {
      await this.emitVoiceEndedKeepCurrent({
        voiceId: previousId,
        kind: "narration",
        reason: "cancelled",
        appState: "active",
      });
    }
  }

  seekNarration(positionMs: number): void {
    this.seekCalls.push(positionMs);
    this.narrationPositionMs = positionMs;
    // RC6: real engine remounts via playNarration (old voice → cancelled).
    if (!this.lastNarration) return;
    this.playNarration(this.lastNarration.h, this.lastNarration.meta, positionMs);
  }

  startSessionClock(): void {
    this.sessionClock = true;
    this.ensureAudioContext();
    // C4: resume suspended context without focus or master restore
    this.contextSuspended = false;
  }

  isContextStarted(): boolean {
    return this.contextStarted;
  }

  stopSessionClock(): void {
    this.sessionClock = false;
  }

  isSessionClockRunning(): boolean {
    return this.sessionClock;
  }

  isContextSuspended(): boolean {
    return this.contextSuspended;
  }

  getMasterGainLinear(): number {
    return this.masterLinear;
  }

  getOutputLevelDb(): number | null {
    return this.outputLevelDb;
  }

  getNarrationDiag(): {
    id: string;
    paused: boolean;
    positionMs: number;
  } | null {
    if (!this.narrationVoiceId) return null;
    return {
      id: this.narrationVoiceId,
      paused: this.narrationPaused,
      positionMs: this.narrationPositionMs,
    };
  }

  onTick(cb: (ctxTimeSec: number) => void): () => void {
    this.tickSubs.add(cb);
    return () => this.tickSubs.delete(cb);
  }

  onVoiceEnded(cb: (e: VoiceEndedEvent) => void | Promise<void>): () => void {
    this.voiceEndedSubs.add(cb);
    return () => this.voiceEndedSubs.delete(cb);
  }

  onNarrationProgress(
    cb: (p: { positionMs: number; durationMs: number }) => void,
  ): () => void {
    this.progressSubs.add(cb);
    return () => this.progressSubs.delete(cb);
  }

  onInterruption(cb: (e: "began" | "ended") => void): () => void {
    this.interruptionSubs.add(cb);
    return () => this.interruptionSubs.delete(cb);
  }

  onRouteChange(cb: (route: AudioRoute) => void): () => void {
    this.routeSubs.add(cb);
    return () => this.routeSubs.delete(cb);
  }

  onRemoteCommand(cb: (c: RemoteCmd) => void): () => void {
    this.remoteSubs.add(cb);
    return () => this.remoteSubs.delete(cb);
  }

  getDiagnostics(): EngineDiagnostics {
    return {
      uptimeMs: 0,
      activeVoices: this.narrationVoiceId ? 1 : 0,
      loopGroups: [],
      route: "headphones",
      contextState: this.contextSuspended ? "suspended" : "running",
      focusHeld: this.session.focusRequests > 0,
      audioHealth: "ok",
    };
  }

  async dispose(): Promise<void> {
    this.tickSubs.clear();
  }

  /**
   * Advance the fake audio clock and notify tick subscribers.
   * No-op until `startSessionClock()` (C1) — mirrors production heartbeats.
   * No-op while context is still suspended after stopAll (C4).
   */
  emitTick(audioSec: number): void {
    if (!this.sessionClock || this.contextSuspended) return;
    this.audioSec = audioSec;
    this.tickNotifyCount += 1;
    for (const cb of this.tickSubs) cb(audioSec);
  }

  async emitVoiceEnded(partial?: Partial<VoiceEndedEvent>): Promise<void> {
    const e: VoiceEndedEvent = {
      voiceId: partial?.voiceId ?? this.narrationVoiceId ?? "narr-1",
      kind: partial?.kind ?? "narration",
      appState: partial?.appState ?? "active",
      reason: partial?.reason ?? "ended",
    };
    if (e.kind === "narration" && e.voiceId === this.narrationVoiceId) {
      this.narrationVoiceId = null;
      this.outputLevelDb = -90;
    }
    await this.emitVoiceEndedKeepCurrent(e);
  }

  /** Emit without clearing the current narration voice id (RC6 replacements). */
  private async emitVoiceEndedKeepCurrent(e: VoiceEndedEvent): Promise<void> {
    await Promise.all(
      [...this.voiceEndedSubs].map((cb) => Promise.resolve(cb(e))),
    );
  }

  emitInterruption(phase: "began" | "ended"): void {
    for (const cb of this.interruptionSubs) cb(phase);
  }

  emitProgress(positionMs: number, durationMs: number): void {
    this.narrationPositionMs = positionMs;
    for (const cb of this.progressSubs) cb({ positionMs, durationMs });
  }

  emitRoute(route: AudioRoute): void {
    for (const cb of this.routeSubs) cb(route);
  }
}
