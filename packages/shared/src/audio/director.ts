/**
 * AudioDirector — pure reducer that decides what plays (A6 / M7 shared logic).
 *
 * Public API for Lane B M7:
 * - `directorStep(state, input, world) → { state, commands }`
 * - `initialDirectorState`, `parseDirectorState`, `serializeDirectorState`
 * - Types: `DirectorState`, `DirectorInput`, `DirectorCommand`, `DirectorWorld`
 *
 * No clocks, timers, I/O or Math.random inside. Time arrives on every input.
 * Randomness comes from the seeded RNG carried in state.
 */
import { distanceMeters } from "../geo/polygon";
import {
  activeProfiles,
  eligibleLayers,
  nextOneShot,
  pickBed,
  type AmbienceLayerInput,
} from "./ambience";
import { accentAllowed, resumePointMs } from "./breath";
import { barDurationSec, nextBarBoundarySec } from "./barClock";
// MUSIC_LOOP_START_LOOKAHEAD_S imported via soundFeatures below
import { breathStep } from "./dayNightBreath";
import { chooseChord, chordMix, chordVoiceId, resolveChordSha } from "./chord";
import {
  AFTERGLOW_MS,
  computeDuckingLevels,
  DUCK_ATTACK_MS,
  DUCK_RELEASE_MS,
} from "./DuckingPolicy";
import { depthConditionLatched, insideTierBuffersLatched } from "./depthBloom";
import { diffMix, type TargetMix } from "./directorDiff";
import type {
  DirectorCommand,
  DirectorInput,
  DirectorState,
  DirectorWorld,
  PendingAccent,
} from "./directorTypes";
import {
  hushStepMs,
  HUSH_CUE_GAIN_DB,
  HUSH_DUCK_DB,
  HUSH_FADE_OUT_MS,
} from "./hush";
import { localDayKey, lockedTeaserStep } from "./lockedTeaser";
import { mixLevelFor, shedLayers } from "./mixHealth";
import {
  selectMusicCue,
  selectMusicCueDeferred,
  stemGainInfo,
  type StoryState,
} from "./music";
import {
  ONESHOT_LOOKAHEAD_SEC,
  ONESHOT_MAX_PENDING,
} from "./oneshotSchedule";
import { pickResolve } from "./resolve";
import { createSeededRng, type SeededRng } from "./seededRng";
import { scheduleSwells } from "./swellSchedule";
import {
  CHORD_FADE_MS,
  CHORD_PRELOAD_RELEASE_M,
  CHORD_PRELOAD_WITHIN_M,
  CHORD_SWITCH_DWELL_BARS,
  DAYNIGHT_FADE_IN_MS,
  DAYNIGHT_FADE_OUT_MS,
  DAYNIGHT_REST_MS,
  CHORD_HOLD_TIMEOUT_S,
  MUSIC_EDGE_GRACE_S,
  MUSIC_LOOP_START_LOOKAHEAD_S,
  STEM_DEPTH_RAMP_MS,
  STEM_GAIN_RAMP_MS,
} from "./soundFeatures";
import { thresholdMotifStep } from "./thresholdMotif";
import { allocateVoices, type VoiceRequest } from "./voices";

export {
  DIRECTOR_HEARTBEAT_SEC,
  initialDirectorState,
  parseDirectorState,
  serializeDirectorState,
  defaultDirectorSettings,
  emptyStory,
} from "./directorTypes";
/** Re-export production one-shot horizon (single source: oneshotSchedule). */
export { ONESHOT_LOOKAHEAD_SEC, ONESHOT_MAX_PENDING } from "./oneshotSchedule";
export type {
  DirectorCommand,
  DirectorFragment,
  DirectorInput,
  DirectorMusicCue,
  DirectorSessionEffect,
  DirectorSettings,
  DirectorState,
  DirectorWorld,
  PendingAccent,
} from "./directorTypes";
export type { TargetMix } from "./directorDiff";
export { emptyTargetMix, diffMix } from "./directorDiff";

function withClocks(
  state: DirectorState,
  audioSec: number,
  wallAtMs: number,
): DirectorState {
  return { ...state, audioClockSec: audioSec, wallAtMs };
}

function makeRng(state: DirectorState): { rng: SeededRng; used: () => number } {
  const base = createSeededRng(state.rngSeed);
  for (let i = 0; i < state.rngCursor; i++) base();
  let used = 0;
  const rng: SeededRng = () => {
    used += 1;
    return base();
  };
  return { rng, used: () => used };
}

function usableSha(state: DirectorState, sha: string | null | undefined): boolean {
  if (!sha) return false;
  return !state.failedShas.includes(sha);
}

/**
 * Next bar line on the grove music clock. Null until musicLoopAnchorSec is
 * armed (stems decoded + lookahead) so chords never schedule against a fake
 * clock — walk HG4 Root hit `anchor=none` before startLoopGroup (AUDIO-ANCHOR-1).
 */
function chordBarWhenSec(
  state: DirectorState,
  world: DirectorWorld,
): number | null {
  if (state.musicLoopAnchorSec == null) return null;
  return nextBarBoundarySec({
    anchorSec: state.musicLoopAnchorSec,
    nowSec: state.audioClockSec,
    tempoBpm: world.tempoBpm,
    meterBeats: world.meterBeats,
  });
}

/** One-bar crossfade when tempo is known; else CHORD_FADE_MS. */
function chordFadeMs(world: DirectorWorld): number {
  const bar = world.tempoBpm != null
    ? barDurationSec(world.tempoBpm, world.meterBeats ?? 4)
    : null;
  if (bar == null || !(bar > 0)) return CHORD_FADE_MS;
  return Math.round(bar * 1000);
}

function storyOwnsChord(state: DirectorState): boolean {
  if (state.narration.playing) return true;
  return (
    state.afterglowEndsAtMs != null && state.wallAtMs < state.afterglowEndsAtMs
  );
}

function musicBreathGroupGain(state: DirectorState): number {
  const phase = state.breath.phase;
  if (
    phase === "fadingOut" ||
    phase === "resting" ||
    (phase === "fadingIn" && state.breath.newCueStartSec != null)
  ) {
    if (
      phase === "fadingIn" &&
      state.breath.newCueStartSec != null &&
      state.audioClockSec >= state.breath.newCueStartSec
    ) {
      return 0;
    }
    return Number.NEGATIVE_INFINITY;
  }
  return 0;
}

function fillAccentHorizon(
  state: DirectorState,
  world: DirectorWorld,
  layers: { layer: AmbienceLayerInput; weight: number; density: number }[],
  rng: SeededRng,
): { pending: PendingAccent[]; oneshotByLayerId: Record<string, { nextAtSec: number | null }>; lastOneShotAtSec: number | null; accentSeq: number; rngUsedExtra: number } {
  // nextOneShot consumes rng; track via makeRng outside — here we only use passed rng
  let oneshotByLayerId = { ...state.oneshotByLayerId };
  let pending = state.pendingAccents.filter(
    (a) => a.whenSec > state.audioClockSec && usableSha(state, a.sha),
  );
  let lastOneShotAtSec = state.lastOneShotAtSec;
  let accentSeq = state.accentSeq;
  const horizon = state.audioClockSec + ONESHOT_LOOKAHEAD_SEC;

  // Drop expired
  pending = pending.filter((a) => a.whenSec > state.audioClockSec);

  for (const { layer, weight, density } of layers) {
    if (layer.kind !== "oneshot") continue;
    if (pending.length >= ONESHOT_MAX_PENDING) break;
    if (!layer.assets.some((a) => usableSha(state, a.sha))) continue;

    let layerState = oneshotByLayerId[layer.id] ?? { nextAtSec: null };
    // Advance nextOneShot until we fill horizon or hit pending cap
    let guard = 0;
    while (pending.length < ONESHOT_MAX_PENDING && guard < 32) {
      guard += 1;
      const recent = pending
        .filter((p) => p.layerId === layer.id)
        .map((p) => p.sha);
      const result = nextOneShot({
        layer,
        profileWeight: weight,
        density,
        nowSec: state.audioClockSec,
        recentShas: recent,
        concurrent: pending.filter((p) => p.layerId === layer.id).length,
        globalConcurrent: pending.length,
        narrationPlaying: state.narration.playing,
        narrationStartedAtSec: state.narration.startedAtSec,
        narrationEndsAtSec: state.narration.endsAtSec,
        lastOneShotAtSec,
        state: layerState,
        rng,
      });
      layerState = result.state;
      oneshotByLayerId = { ...oneshotByLayerId, [layer.id]: layerState };

      if (!result.shot) {
        // If next is beyond horizon, stop this layer
        if (
          layerState.nextAtSec != null &&
          layerState.nextAtSec > horizon
        ) {
          break;
        }
        // Blocked or just armed — if nextAt is in the past relative to advances,
        // nextOneShot already re-drew; break to avoid spin when always blocked
        if (
          layerState.nextAtSec != null &&
          layerState.nextAtSec > state.audioClockSec &&
          layerState.nextAtSec <= horizon &&
          !result.shot
        ) {
          // Force schedule at nextAtSec by synthesizing when due is in horizon
          // nextOneShot only fires when nowSec >= nextAtSec. Peek-schedule:
          if (layerState.nextAtSec > state.audioClockSec) {
            const peek = nextOneShot({
              layer,
              profileWeight: weight,
              density,
              nowSec: layerState.nextAtSec,
              recentShas: recent,
              concurrent: pending.filter((p) => p.layerId === layer.id).length,
              globalConcurrent: pending.length,
              narrationPlaying: state.narration.playing,
              narrationStartedAtSec: state.narration.startedAtSec,
              narrationEndsAtSec: state.narration.endsAtSec,
              lastOneShotAtSec,
              state: layerState,
              rng,
            });
            oneshotByLayerId = {
              ...oneshotByLayerId,
              [layer.id]: peek.state,
            };
            layerState = peek.state;
            if (peek.shot && usableSha(state, peek.shot.sha)) {
              // Breath-gate at fire time: if narration playing, only keep if
              // we can't know future breath — keep pending; host drops via
              // accentAllowed at whenSec when we rebuild mix.
              accentSeq += 1;
              const id = `accent:${accentSeq}`;
              pending.push({
                id,
                layerId: layer.id,
                sha: peek.shot.sha,
                whenSec: peek.shot.atSec,
                gainDb: peek.shot.gainDb,
                pan: peek.shot.pan,
                rate: peek.shot.rate,
              });
              lastOneShotAtSec = peek.shot.atSec;
              continue;
            }
          }
          break;
        }
        break;
      }

      if (!usableSha(state, result.shot.sha)) continue;
      accentSeq += 1;
      pending.push({
        id: `accent:${accentSeq}`,
        layerId: layer.id,
        sha: result.shot.sha,
        whenSec: result.shot.atSec,
        gainDb: result.shot.gainDb,
        pan: result.shot.pan,
        rate: result.shot.rate,
      });
      lastOneShotAtSec = result.shot.atSec;
    }
  }

  // Cap and horizon trim
  pending = pending
    .filter((a) => a.whenSec <= horizon && a.whenSec > state.audioClockSec)
    .slice(0, ONESHOT_MAX_PENDING);

  return {
    pending,
    oneshotByLayerId,
    lastOneShotAtSec,
    accentSeq,
    rngUsedExtra: 0,
  };
}

function buildTargetMix(state: DirectorState, world: DirectorWorld): TargetMix {
  const shed = new Set(shedLayers(state.mix));
  const duck = computeDuckingLevels({
    narrationActive: state.narration.playing,
    route: state.settings.route,
    afterglowActive:
      state.afterglowEndsAtMs != null &&
      state.wallAtMs < state.afterglowEndsAtMs,
  });

  const busDb = { ...duck.busDb };
  for (const bus of Object.keys(busDb) as (keyof typeof busDb)[]) {
    busDb[bus] = (busDb[bus] ?? 0) + (state.settings.busGainDb[bus] ?? 0);
  }
  const hushActive =
    state.hush.phase === "fadingOut" ||
    state.hush.phase === "cue" ||
    state.hush.phase === "holding";
  if (hushActive) {
    busDb.music += HUSH_DUCK_DB;
    busDb.surroundings += HUSH_DUCK_DB;
  }
  const placeRamp = state.narration.playing ? DUCK_ATTACK_MS : DUCK_RELEASE_MS;
  const hushRamp =
    state.hush.phase === "fadingOut"
      ? HUSH_FADE_OUT_MS
      : state.hush.phase === "fadingIn"
        ? state.hush.fadeInMs
        : placeRamp;

  const busRampMs = {
    story: 0,
    music: hushRamp,
    surroundings: hushRamp,
    ui: 0,
    moment: state.narration.playing ? DUCK_ATTACK_MS : DUCK_RELEASE_MS,
  };

  // Music
  let music: TargetMix["music"] = null;
  if (!shed.has("music") && state.currentCueId) {
    const cue = world.musicCues.find((c) => c.id === state.currentCueId);
    if (cue) {
      const stems = cue.stems
        .filter((s) => usableSha(state, s.assetSha))
        .map((s, i) => {
          // shed "extra stems" keeps foundation (index 0)
          if (shed.has("extraStems") && i > 0) {
            return {
              sha: s.assetSha,
              gainDb: Number.NEGATIVE_INFINITY,
              loopStartMs: 0,
              loopEndMs: 0,
              rampMs: STEM_GAIN_RAMP_MS,
            };
          }
          const info = stemGainInfo(s, state.story);
          let gainDb = info.gainDb;
          const isFoundation =
            s.role === "foundation" ||
            ((s.role == null || s.role === "") && i === 0);
          if (isFoundation) {
            const eg = state.musicEdgeGain;
            gainDb =
              eg <= 0
                ? Number.NEGATIVE_INFINITY
                : gainDb + 20 * Math.log10(eg);
          }
          const prevGain = state.lastEmitted.music?.stems[i]?.gainDb;
          const gainDiffers =
            prevGain === undefined ||
            Number.isFinite(prevGain) !== Number.isFinite(gainDb) ||
            (Number.isFinite(prevGain) &&
              Number.isFinite(gainDb) &&
              Math.abs(prevGain - gainDb) > 0.1);
          return {
            sha: s.assetSha,
            gainDb,
            loopStartMs: 0,
            loopEndMs: 0,
            rampMs:
              info.viaMinDepth && gainDiffers
                ? STEM_DEPTH_RAMP_MS
                : STEM_GAIN_RAMP_MS,
          };
        });
      const stemsReady =
        stems.length > 0 &&
        stems.every((s) => state.loadedShas.includes(s.sha));
      const groupId = `music:${cue.id}`;
      // lastEmitted tracks whether startLoopGroup already ran for this group.
      const alreadyPlaying = state.lastEmitted.music?.groupId === groupId;
      // Hold the mix until stems are decoded; once armed, keep music in the
      // mix every tick so diffMix does not stop the group.
      if (stemsReady || alreadyPlaying) {
        const startWhenSec =
          state.breath.phase === "fadingIn" &&
          state.breath.newCueStartSec != null
            ? state.breath.newCueStartSec
            : !alreadyPlaying && state.musicLoopAnchorSec != null
              ? state.musicLoopAnchorSec
              : undefined;
        music = {
          cueId: cue.id,
          groupId,
          stems,
          crossfadeMs: state.breath.phase === "idle" ? cue.crossfadeMs : 0,
          edgeGain: state.musicEdgeGain,
          groupGainDb: musicBreathGroupGain(state),
          startWhenSec,
          startFadeInMs:
            startWhenSec != null && state.breath.phase === "fadingIn"
              ? DAYNIGHT_FADE_IN_MS
              : undefined,
        };
      }
    }
  }

  // Beds
  const beds: TargetMix["beds"] = [];
  {
    let bedCount = 0;
    for (const [layerId, bed] of Object.entries(state.bedByLayerId)) {
      if (!usableSha(state, bed.sha)) continue;
      if (shed.has("secondBed") && bedCount >= 1) break;
      beds.push({
        id: `bed:${layerId}`,
        sha: bed.sha,
        gainDb: bed.gainDb,
        fadeMs: bed.fadeMs,
        loopStartMs: 0,
        loopEndMs: 0,
      });
      bedCount += 1;
    }
  }

  // Accents — breath gate when narration playing; shed accents
  let accentsPending: TargetMix["accentsPending"] = [];
  if (!shed.has("accents") && !hushActive) {
    accentsPending = state.pendingAccents
      .filter((a) => usableSha(state, a.sha))
      .filter((a) => {
        if (!state.narration.playing) return true;
        // At schedule time we approximate with current position; drop if not in pause
        return accentAllowed(
          state.narration.positionMs,
          state.narration.breathPointsMs,
        );
      })
      .map((a) => ({
        id: a.id,
        sha: a.sha,
        whenSec: a.whenSec,
        gainDb: a.gainDb,
        pan: a.pan,
        rate: a.rate,
      }));
  }

  // Chord (SOUND-V2) — shed only; no hush / narration gates.
  // Hold until the music-loop bar clock is armed (AUDIO-ANCHOR-1).
  let chord: TargetMix["chord"] = null;
  const chordWhenSec = chordBarWhenSec(state, world);
  if (
    !shed.has("chord") &&
    state.currentChordId &&
    chordWhenSec != null
  ) {
    const frag = world.fragments.find((f) => f.id === state.currentChordId);
    if (frag) {
      const sha = resolveChordSha({
        versionChordSha: frag.chordShaByWindow?.[state.musicWindow],
        fragmentBeaconSha: frag.beaconSha,
        tierFallbackSha: world.groveBeaconByTier[frag.tier],
      });
      if (sha && usableSha(state, sha)) {
        const mix = chordMix(state.point, {
          id: frag.id,
          tier: frag.tier,
          lat: frag.lat,
          lng: frag.lng,
          radiusM: frag.radiusM,
        });
        if (
          Number.isFinite(mix.gainDb) &&
          state.breath.phase !== "fadingOut" &&
          state.breath.phase !== "resting"
        ) {
          chord = {
            id: chordVoiceId(frag.id, sha),
            fragmentId: frag.id,
            sha,
            gainDb: mix.gainDb,
            p: mix.p,
            tier: frag.tier,
            distanceM: mix.distanceM,
            whenSec: chordWhenSec,
            fadeMs: chordFadeMs(world),
          };
        }
      }
    }
  }

  const narration: TargetMix["narration"] =
    state.narration.playing &&
    state.narration.sha &&
    usableSha(state, state.narration.sha)
      ? {
          id: `narration:${state.narration.fragmentId ?? "x"}`,
          sha: state.narration.sha,
          startAtMs: state.resumePointMs ?? undefined,
          meta: state.narration.meta ?? {
            title: state.narration.fragmentId ?? "Narration",
            artist: "Replaceplace",
          },
        }
      : null;

  let moment: TargetMix["moment"] = null;
  if (state.resolvePlay && usableSha(state, state.resolvePlay.sha)) {
    moment = {
      id: state.resolvePlay.id,
      sha: state.resolvePlay.sha,
      gainDb: -8,
    };
  } else if (state.motifPlay && usableSha(state, state.motifPlay.sha)) {
    moment = {
      id: state.motifPlay.id,
      sha: state.motifPlay.sha,
      gainDb: -8,
    };
  } else if (state.teaserPlay && usableSha(state, state.teaserPlay.sha)) {
    // Teaser on story bus — represented as narration-like; use moment slot only for resolve/motif
    // Locked teasers play on story per AUDIO_SPEC — put on narration path via separate field
  }

  // Teaser as story oneshot via accents-like: encode in moment? Spec: story bus.
  // We emit via narration stop + playOneShot in diff by stuffing hushCue-like:
  // Use a dedicated approach: if teaserPlay, add as accent on story — handle in evaluate after mix.

  const hushCue: TargetMix["hushCue"] =
    state.hushPlayCue && world.hushListenSha && usableSha(state, world.hushListenSha)
      ? {
          sha: world.hushListenSha,
          gainDb: HUSH_CUE_GAIN_DB,
          whenSec: state.audioClockSec,
        }
      : null;

  const desiredLoaded = new Set<string>();
  const decodeHzBySha: Record<string, number> = {};
  const narrHz = world.engineCaps.narrationDecodeHz;

  if (narration) {
    desiredLoaded.add(narration.sha);
    decodeHzBySha[narration.sha] = narrHz;
  }
  // Prefetch current cue stems even while waiting for decode before start.
  if (state.currentCueId) {
    const pendingCue = world.musicCues.find((c) => c.id === state.currentCueId);
    if (pendingCue) {
      for (const s of pendingCue.stems) {
        if (usableSha(state, s.assetSha)) desiredLoaded.add(s.assetSha);
      }
    }
  }
  if (music) for (const s of music.stems) desiredLoaded.add(s.sha);
  for (const b of beds) desiredLoaded.add(b.sha);
  for (const a of accentsPending) desiredLoaded.add(a.sha);
  if (chord) desiredLoaded.add(chord.sha);
  if (moment) desiredLoaded.add(moment.sha);
  if (hushCue) desiredLoaded.add(hushCue.sha);
  if (state.teaserPlay && usableSha(state, state.teaserPlay.sha)) {
    desiredLoaded.add(state.teaserPlay.sha);
  }

  // Prefetch at most one next playable narration (current + next only)
  const playable = world.fragments
    .filter(
      (f) =>
        f.visibility !== "physical" &&
        f.visibility !== "locked" &&
        !state.story.heard.has(f.id) &&
        f.id !== state.narration.fragmentId,
    )
    .map((f) => ({
      ...f,
      d: distanceMeters(state.point, f),
    }))
    .sort((a, b) => a.d - b.d);
  const nearest = playable[0];
  if (nearest?.narrationShaByWindow?.[state.timeWindow]) {
    const sha = nearest.narrationShaByWindow[state.timeWindow]!;
    if (usableSha(state, sha)) {
      desiredLoaded.add(sha);
      decodeHzBySha[sha] = narrHz;
    }
  }

  // Warm fragment music within 60 m; release beyond 90 m (60–90 keeps warm).
  for (const f of world.fragments) {
    if (f.visibility === "locked") continue;
    const sha = resolveChordSha({
      versionChordSha: f.chordShaByWindow?.[state.musicWindow],
      fragmentBeaconSha: f.beaconSha,
      tierFallbackSha: world.groveBeaconByTier[f.tier],
    });
    if (!sha || !usableSha(state, sha)) continue;
    const d = distanceMeters(state.point, f);
    const isCurrent = chord?.fragmentId === f.id || chord?.sha === sha;
    if (isCurrent) {
      desiredLoaded.add(sha);
      continue;
    }
    if (d <= CHORD_PRELOAD_WITHIN_M) {
      desiredLoaded.add(sha);
    } else if (
      d <= CHORD_PRELOAD_RELEASE_M &&
      state.loadedShas.includes(sha)
    ) {
      desiredLoaded.add(sha);
    }
  }

  return {
    busDb,
    busRampMs,
    music,
    beds,
    accentsPending,
    chord,
    narration,
    moment,
    hushCue,
    desiredLoaded: [...desiredLoaded],
    decodeHzBySha,
    suspended: state.suspended,
  };
}

function applyVoiceBudget(
  mix: TargetMix,
  crossfading: boolean,
): { mix: TargetMix; granted: string[]; denied: string[] } {
  const requests: VoiceRequest[] = [];
  if (mix.narration) requests.push({ kind: "narration", id: mix.narration.id });
  if (mix.music) {
    mix.music.stems.forEach((_, i) => {
      requests.push({ kind: "stem", id: `${mix.music!.groupId}:stem:${i}` });
    });
  }
  for (const bed of mix.beds) requests.push({ kind: "bed", id: bed.id });
  for (const a of mix.accentsPending) requests.push({ kind: "accent", id: a.id });
  if (mix.chord) requests.push({ kind: "chord", id: mix.chord.id });
  if (mix.moment) requests.push({ kind: "moment", id: mix.moment.id });

  const alloc = allocateVoices(requests, crossfading);
  const denied = new Set(alloc.denied);
  const next: TargetMix = {
    ...mix,
    music: mix.music
      ? {
          ...mix.music,
          stems: mix.music.stems.map((s, i) =>
            denied.has(`${mix.music!.groupId}:stem:${i}`)
              ? { ...s, gainDb: Number.NEGATIVE_INFINITY }
              : s,
          ),
        }
      : null,
    beds: mix.beds.filter((b) => !denied.has(b.id)),
    accentsPending: mix.accentsPending.filter((a) => !denied.has(a.id)),
    chord: mix.chord && !denied.has(mix.chord.id) ? mix.chord : null,
    moment: mix.moment && !denied.has(mix.moment.id) ? mix.moment : null,
    narration:
      mix.narration && !denied.has(mix.narration.id) ? mix.narration : null,
  };
  return { mix: next, granted: alloc.granted, denied: alloc.denied };
}

function evaluateContinuous(
  state: DirectorState,
  world: DirectorWorld,
  rng: SeededRng,
  extras: DirectorCommand[],
): DirectorState {
  let next = { ...state };

  next.depthBloomInside = depthConditionLatched(
    next.depthBloomInside,
    next.depthM ?? 0,
    world.depthBloomTextureM,
  );
  next.bufferTiers = insideTierBuffersLatched(
    next.bufferTiers,
    next.point,
    world.fragments.map((f) => ({ tier: f.tier, lat: f.lat, lng: f.lng })),
  );

  next.story = {
    ...next.story,
    timeWindow: next.timeWindow,
    narrationPlaying: next.narration.playing,
    depthM: next.depthM,
    insideTierBuffers: next.bufferTiers,
  };

  // Afterglow expiry clears pending growth deferral flag handling
  const afterglowActive =
    next.pendingGrowthCueId != null &&
    next.afterglowEndsAtMs != null &&
    next.wallAtMs < next.afterglowEndsAtMs;
  if (
    next.pendingGrowthCueId &&
    next.afterglowEndsAtMs != null &&
    next.wallAtMs >= next.afterglowEndsAtMs
  ) {
    next.pendingGrowthCueId = null;
    next.afterglowEndsAtMs = null;
  }

  const breathResult = breathStep({
    breath: next.breath,
    musicWindow: next.musicWindow,
    timeWindow: next.timeWindow,
    narrationPlaying: next.narration.playing,
    afterglowActive,
    hush: next.hush,
    audioSec: next.audioClockSec,
    wallAtMs: next.wallAtMs,
  });
  next.breath = breathResult.breath;
  next.musicWindow = breathResult.musicWindow;

  if (breathResult.cancelScheduledStart) {
    if (next.pendingBreathStartId) {
      extras.push({
        type: "cancelScheduledLoopGroup",
        id: next.pendingBreathStartId,
      });
      next.pendingBreathStartId = null;
    }
    if (next.musicGroupId) {
      extras.push({
        type: "setLoopGroupGain",
        groupId: next.musicGroupId,
        gainDb: 0,
        rampMs: 200,
      });
    }
  }

  if (breathResult.scheduleFadeOut) {
    const fadeOutStart =
      breathResult.fadeOutStartSec ?? next.audioClockSec;
    const newCueStart =
      breathResult.newCueStartSec ??
      fadeOutStart +
        DAYNIGHT_FADE_OUT_MS / 1000 +
        DAYNIGHT_REST_MS / 1000;
    const oldGroupId = next.musicGroupId;
    if (oldGroupId) {
      extras.push({
        type: "setLoopGroupGain",
        groupId: oldGroupId,
        gainDb: Number.NEGATIVE_INFINITY,
        rampMs: DAYNIGHT_FADE_OUT_MS,
      });
      extras.push({
        type: "stop",
        id: oldGroupId,
        fadeMs: 0,
        whenSec: fadeOutStart + DAYNIGHT_FADE_OUT_MS / 1000,
      });
    }
    const chordInMix = state.lastEmitted.chord;
    if (chordInMix) {
      extras.push({
        type: "stopChord",
        id: chordInMix.id,
        fadeMs: DAYNIGHT_FADE_OUT_MS,
        whenSec: fadeOutStart,
      });
    }

    // Pre-schedule the new cue on the audio clock (hearing must not wait on ticks).
    const targetWindow =
      next.breath.targetWindow ?? next.timeWindow;
    const targetStory: StoryState = {
      ...next.story,
      timeWindow: targetWindow,
    };
    const incoming = selectMusicCue({
      cues: world.musicCues,
      point: next.point,
      story: targetStory,
      current: null,
      now: new Date(next.wallAtMs),
    });
    if (incoming.cue) {
      const newGroupId = `music:${incoming.cue.id}`;
      const stems = incoming.cue.stems
        .filter((s) => usableSha(next, s.assetSha))
        .map((s) => {
          const info = stemGainInfo(s, targetStory);
          return {
            sha: s.assetSha,
            gainDb: info.gainDb,
            loopStartMs: 0,
            loopEndMs: 0,
          };
        });
      if (stems.length > 0) {
        extras.push({
          type: "startLoopGroup",
          id: newGroupId,
          bus: "music",
          stems,
          whenSec: newCueStart,
          fadeInMs: DAYNIGHT_FADE_IN_MS,
        });
        next.pendingBreathStartId = newGroupId;
      }
    }
  }

  if (breathResult.hushSwapNow) {
    next.musicLoopAnchorSec = null;
    next.crossfading = false;
    next.pendingBreathStartId = null;
  }
  if (breathResult.scheduleFadeIn && breathResult.newCueStartSec != null) {
    next.musicLoopAnchorSec = breathResult.newCueStartSec;
    if (next.pendingBreathStartId) {
      const cueId = next.pendingBreathStartId.replace(/^music:/, "");
      next.currentCueId = cueId;
      next.musicGroupId = next.pendingBreathStartId;
      next.cueStartedAtMs = next.wallAtMs;
      next.pendingBreathStartId = null;
      next.crossfading = false;
    }
  }

  const musicStory: StoryState = {
    ...next.story,
    timeWindow: next.musicWindow,
  };
  const breathBlocksCueChange =
    next.breath.phase === "waitingStory" ||
    next.breath.phase === "waitingHush" ||
    next.breath.phase === "fadingOut" ||
    next.breath.phase === "resting";

  // Music
  const cueResult = selectMusicCueDeferred({
    cues: world.musicCues,
    point: next.point,
    story: musicStory,
    current:
      next.currentCueId && next.cueStartedAtMs != null
        ? {
            cueId: next.currentCueId,
            startedAt: new Date(next.cueStartedAtMs),
          }
        : null,
    now: new Date(next.wallAtMs),
    pendingGrowthCueId: afterglowActive ? next.pendingGrowthCueId : null,
    afterglowEndsAt: afterglowActive ? next.afterglowEndsAtMs : null,
    at: next.wallAtMs,
  });
  next.musicEdgeGain = cueResult.edgeGain;
  if (cueResult.cue) {
    next.musicOutsideSinceSec = null;
    const allowCueChange =
      !breathBlocksCueChange || breathResult.scheduleFadeIn;
    if (allowCueChange && cueResult.cue.id !== next.currentCueId) {
      // First start is not a crossfade — accents/chord may play.
      // During breath fade-in, currentCueId was already set from pendingBreathStartId.
      if (!breathResult.scheduleFadeIn) {
        const remount =
          next.currentCueId == null ||
          next.musicGroupId !== `music:${cueResult.cue.id}`;
        next.crossfading =
          next.currentCueId != null && cueResult.crossfadeMs > 0;
        next.currentCueId = cueResult.cue.id;
        next.cueStartedAtMs = next.wallAtMs;
        // Do not anchor yet — wait until stems are in loadedShas (below).
        if (remount) {
          next.musicLoopAnchorSec = null;
          next.musicGroupId = null;
        }
      }
    } else if (!allowCueChange && next.currentCueId) {
      next.crossfading = false;
    } else {
      next.crossfading = false;
    }
  } else if (!breathBlocksCueChange) {
    // 15 s grace outside the music hull before clearing the cue.
    if (next.currentCueId) {
      if (next.musicOutsideSinceSec == null) {
        next.musicOutsideSinceSec = next.audioClockSec;
      }
      const outsideFor =
        next.audioClockSec - (next.musicOutsideSinceSec ?? next.audioClockSec);
      if (outsideFor >= MUSIC_EDGE_GRACE_S) {
        next.currentCueId = null;
        next.cueStartedAtMs = null;
        next.crossfading = false;
        next.musicOutsideSinceSec = null;
        next.musicLoopAnchorSec = null;
      } else {
        // Keep cue; edge gain already 0 from selectMusicCue silence path —
        // restore a soft edge so foundation does not hard-cut during grace.
        next.musicEdgeGain = 1;
        next.crossfading = false;
      }
    } else {
      next.musicOutsideSinceSec = null;
      next.crossfading = false;
    }
  }

  // Arm the bar clock only once current-cue stems are actually decoded.
  if (
    next.currentCueId &&
    next.musicLoopAnchorSec == null &&
    next.breath.phase === "idle"
  ) {
    const armCue = world.musicCues.find((c) => c.id === next.currentCueId);
    const stemShas =
      armCue?.stems
        .map((s) => s.assetSha)
        .filter((sha) => usableSha(next, sha)) ?? [];
    if (
      stemShas.length > 0 &&
      stemShas.every((sha) => next.loadedShas.includes(sha))
    ) {
      const holdSince = next.chordHoldSinceSec;
      const waitedMs =
        holdSince != null
          ? Math.round((next.audioClockSec - holdSince) * 1000)
          : 0;
      next.musicLoopAnchorSec =
        next.audioClockSec + MUSIC_LOOP_START_LOOKAHEAD_S;
      next.lastAnchorArmedAtSec = next.musicLoopAnchorSec;
      next.lastAnchorStemsReadyMs = waitedMs;
      next.lastChordHoldWaitedMs = waitedMs > 0 ? waitedMs : null;
      next.chordHoldSinceSec = null;
    }
  }

  // Profiles + beds + accents
  const weights = activeProfiles({
    zones: world.ambienceZones,
    point: next.point,
    landcoverCells: world.landcoverCells,
    classToProfile: world.classToProfile,
  });
  const routeForLayers =
    next.settings.route === "speaker" ? "speaker" : "headphones";
  const hushActive =
    next.hush.phase === "fadingOut" ||
    next.hush.phase === "cue" ||
    next.hush.phase === "holding";

  const oneshotLayers: {
    layer: AmbienceLayerInput;
    weight: number;
    density: number;
  }[] = [];
  const bedByLayerId = { ...next.bedByLayerId };
  const recentBedShas = { ...next.recentBedShas };

  for (const w of weights) {
    const profile = world.ambienceProfiles.find((p) => p.slug === w.profileSlug);
    if (!profile) continue;
    const layers = eligibleLayers({
      profile,
      timeWindow: next.timeWindow,
      month: next.month,
      route: routeForLayers,
      muteAllSurroundingsOnSpeaker: !world.allowsSpeakerWildlife,
      // Hush ducks beds; it does not make them ineligible.
      hushActive: false,
    });
    for (const layer of layers) {
      if (layer.kind === "bed") {
        if (!bedByLayerId[layer.id]) {
          const picked = pickBed({
            layer,
            profileWeight: w.weight,
            recentShas: recentBedShas[layer.id] ?? [],
            rng,
          });
          if (picked && usableSha(next, picked.sha)) {
            bedByLayerId[layer.id] = {
              sha: picked.sha,
              gainDb: picked.gainDb,
              fadeMs: layer.crossfadeMs,
            };
            recentBedShas[layer.id] = [
              ...(recentBedShas[layer.id] ?? []),
              picked.sha,
            ].slice(-4);
          }
        }
      } else if (!hushActive) {
        oneshotLayers.push({
          layer,
          weight: w.weight,
          density: profile.density,
        });
      }
    }
  }
  // Drop beds whose layers are no longer eligible
  const eligibleBedIds = new Set(
    weights.flatMap((w) => {
      const profile = world.ambienceProfiles.find((p) => p.slug === w.profileSlug);
      if (!profile) return [];
      return eligibleLayers({
        profile,
        timeWindow: next.timeWindow,
        month: next.month,
        route: routeForLayers,
        muteAllSurroundingsOnSpeaker: !world.allowsSpeakerWildlife,
        hushActive: false,
      })
        .filter((l) => l.kind === "bed")
        .map((l) => l.id);
    }),
  );
  for (const id of Object.keys(bedByLayerId)) {
    if (!eligibleBedIds.has(id)) delete bedByLayerId[id];
  }
  next.bedByLayerId = bedByLayerId;
  next.recentBedShas = recentBedShas;

  // Accents only schedule into breath pauses while narration plays
  if (
    next.narration.playing &&
    !accentAllowed(next.narration.positionMs, next.narration.breathPointsMs)
  ) {
    next.pendingAccents = [];
  } else {
    const filled = fillAccentHorizon(next, world, oneshotLayers, rng);
    next.pendingAccents = filled.pending;
    next.oneshotByLayerId = filled.oneshotByLayerId;
    next.lastOneShotAtSec = filled.lastOneShotAtSec;
    next.accentSeq = filled.accentSeq;
  }

  // Chord: unlocked + narratable in window + resolvable sha + location (heard ok).
  // No headphones / beaconsEnabled gates. Story/afterglow owns the voice.
  const eligibleChords = world.fragments
    .filter((f) => {
      if (f.visibility === "locked") return false;
      if (!Number.isFinite(f.lat) || !Number.isFinite(f.lng)) return false;
      if (f.narrationShaByWindow?.[next.musicWindow] == null) return false;
      return (
        resolveChordSha({
          versionChordSha: f.chordShaByWindow?.[next.musicWindow],
          fragmentBeaconSha: f.beaconSha,
          tierFallbackSha: world.groveBeaconByTier[f.tier],
        }) != null
      );
    })
    .map((f) => ({
      id: f.id,
      tier: f.tier,
      lat: f.lat,
      lng: f.lng,
      radiusM: f.radiusM,
    }));
  if (storyOwnsChord(next)) {
    next.chordCandidateId = null;
    next.chordCandidateSinceSec = null;
  } else {
    const picked = chooseChord({
      listener: next.point,
      eligible: eligibleChords,
      currentId: next.currentChordId,
    });
    if (picked == null) {
      next.currentChordId = null;
      next.chordCandidateId = null;
      next.chordCandidateSinceSec = null;
    } else if (picked === next.currentChordId) {
      next.chordCandidateId = null;
      next.chordCandidateSinceSec = null;
    } else if (next.currentChordId == null) {
      // First chord: no dwell.
      next.currentChordId = picked;
      next.chordCandidateId = null;
      next.chordCandidateSinceSec = null;
    } else {
      // Δp already satisfied by chooseChord; require ≥1 bar dwell before switch.
      const bar = world.tempoBpm != null
        ? barDurationSec(world.tempoBpm, world.meterBeats ?? 4)
        : null;
      const dwellSec =
        bar != null && bar > 0
          ? bar * CHORD_SWITCH_DWELL_BARS
          : CHORD_FADE_MS / 1000;
      if (next.chordCandidateId !== picked) {
        next.chordCandidateId = picked;
        next.chordCandidateSinceSec = next.audioClockSec;
      } else if (
        next.chordCandidateSinceSec != null &&
        next.audioClockSec - next.chordCandidateSinceSec >= dwellSec
      ) {
        // Defer if the incoming sha is not warm yet — keep current, stay candidate.
        const frag = world.fragments.find((f) => f.id === picked);
        const sha = frag
          ? resolveChordSha({
              versionChordSha: frag.chordShaByWindow?.[next.musicWindow],
              fragmentBeaconSha: frag.beaconSha,
              tierFallbackSha: world.groveBeaconByTier[frag.tier],
            })
          : null;
        // Warm = decoded into the engine cache, not merely requested.
        const warm = sha == null || next.loadedShas.includes(sha);
        if (warm) {
          next.currentChordId = picked;
          next.chordCandidateId = null;
          next.chordCandidateSinceSec = null;
        }
      }
    }
  }

  // AUDIO-ANCHOR-1: hold chords until the bar clock arms; after ~2 s arm from
  // the music start formula anyway (simulator / stalled decode). Still on-grid.
  if (
    next.currentChordId &&
    next.currentCueId &&
    next.musicLoopAnchorSec == null &&
    next.breath.phase === "idle"
  ) {
    if (next.chordHoldSinceSec == null) {
      next.chordHoldSinceSec = next.audioClockSec;
    }
    const waited = next.audioClockSec - next.chordHoldSinceSec;
    if (waited >= CHORD_HOLD_TIMEOUT_S) {
      const waitedMs = Math.round(waited * 1000);
      next.musicLoopAnchorSec =
        next.audioClockSec + MUSIC_LOOP_START_LOOKAHEAD_S;
      next.lastAnchorArmedAtSec = next.musicLoopAnchorSec;
      next.lastAnchorStemsReadyMs = waitedMs;
      next.lastChordHoldWaitedMs = waitedMs;
      next.chordHoldSinceSec = null;
    }
  } else if (!next.currentChordId || next.musicLoopAnchorSec != null) {
    next.chordHoldSinceSec = null;
  }

  // Motif tick
  const motif = thresholdMotifStep(next.motif, {
    type: "tick",
    at: next.wallAtMs,
    narrationPlaying: next.narration.playing,
    depthM: next.depthM ?? 0,
  });
  next.motif = motif.state;
  if (motif.playSha && usableSha(next, motif.playSha)) {
    next.motifPlay = { id: `moment:motif:${motif.playSha}`, sha: motif.playSha };
  }

  // Hush
  const hush = hushStepMs({
    state: next.hush,
    settingOn: next.settings.hushOn,
    insideGrove: next.insideGrove,
    narrationPlaying: next.narration.playing,
    queuedFragment: next.queuedFragment,
    lastNarrationEndedAt: next.lastNarrationEndedAtMs,
    now: next.wallAtMs,
    intervalMin: world.hushIntervalMin,
    rng,
    triggerArrived: next.triggerArrived,
  });
  next.hush = {
    phase: hush.phase,
    phaseStartedAt: hush.phaseStartedAt,
    nextHushAt: hush.nextHushAt,
    holdEndsAt: hush.holdEndsAt,
    fadeInMs: hush.fadeInMs,
  };
  next.hushPlayCue = hush.playCue;
  next.triggerArrived = false;

  // Mix health
  next.mix = mixLevelFor(
    {
      clockStarving: next.clockStarving,
      batterySaver: next.settings.batterySaver,
      thermal: next.settings.thermal,
    },
    next.mix,
    next.wallAtMs,
  );

  // Clear one-shot moment after it has been emitted once
  if (
    next.resolvePlay &&
    next.lastEmitted.moment?.id === next.resolvePlay.id
  ) {
    next.resolvePlay = null;
  }
  if (next.motifPlay && next.lastEmitted.moment?.id === next.motifPlay.id) {
    next.motifPlay = null;
  }

  if (next.currentCueId) {
    next.musicGroupId = `music:${next.currentCueId}`;
  } else {
    next.musicGroupId = null;
  }

  return next;
}

function emit(
  prevEmitted: TargetMix,
  state: DirectorState,
  world: DirectorWorld,
  extras: DirectorCommand[],
): { state: DirectorState; commands: DirectorCommand[] } {
  let mix = buildTargetMix(state, world);

  // Teaser on story: inject as playOneShot via accents-like temporary field
  // Encode teaser into moment only if no resolve/motif; else append command manually
  const extra: DirectorCommand[] = [];
  let teaserPlay = state.teaserPlay;
  if (
    teaserPlay &&
    usableSha(state, teaserPlay.sha) &&
    !state.suspended
  ) {
    const already =
      prevEmitted.desiredLoaded.includes(teaserPlay.sha) &&
      state.lastEmitted.desiredLoaded.includes(teaserPlay.sha);
    // Fire once when freshly set
    if (!already || state.teaserPlay?.id !== prevEmitted.narration?.id) {
      extra.push({
        type: "playOneShot",
        id: teaserPlay.id,
        sha: teaserPlay.sha,
        bus: "story",
        gainDb: 0,
        pan: 0,
        rate: 1,
        whenSec: state.audioClockSec,
      });
    }
    // Consume so a later showTeaser without a new grant does not re-fire
    teaserPlay = null;
  }

  const budgeted = applyVoiceBudget(mix, state.crossfading);
  mix = budgeted.mix;
  // Day/Night breath already scheduled stop/start on the audio clock at fade-out.
  // On fade-in bookkeeping, currentCueId flips — don't remount via diffMix.
  let diffPrev = prevEmitted;
  if (
    state.breath.phase === "fadingIn" &&
    mix.music &&
    prevEmitted.music &&
    prevEmitted.music.groupId !== mix.music.groupId
  ) {
    diffPrev = { ...prevEmitted, music: mix.music };
  }
  let commands = [...diffMix(diffPrev, mix), ...extra, ...extras];
  // Prefer extras' scheduled stop/start over any immediate duplicates from diff.
  const scheduledStopIds = new Set(
    extras.filter((c) => c.type === "stop").map((c) => c.id),
  );
  const scheduledStartIds = new Set(
    extras
      .filter((c) => c.type === "startLoopGroup")
      .map((c) => c.id),
  );
  const scheduledStopChordIds = new Set(
    extras.filter((c) => c.type === "stopChord").map((c) => c.id),
  );
  if (
    scheduledStopIds.size > 0 ||
    scheduledStartIds.size > 0 ||
    scheduledStopChordIds.size > 0
  ) {
    const fromExtras = new Set(extras);
    commands = commands.filter((c) => {
      if (fromExtras.has(c)) return true;
      if (c.type === "stop" && scheduledStopIds.has(c.id)) return false;
      if (c.type === "startLoopGroup" && scheduledStartIds.has(c.id)) {
        return false;
      }
      if (c.type === "stopChord" && scheduledStopChordIds.has(c.id)) {
        return false;
      }
      return true;
    });
  }

  const hushActive =
    state.hush.phase === "fadingOut" ||
    state.hush.phase === "cue" ||
    state.hush.phase === "holding";
  const prevHushActive =
    prevEmitted.busDb.music <= mix.busDb.music + 6 &&
    prevEmitted.busDb.surroundings <= mix.busDb.surroundings + 6;

  if (
    prevEmitted.narration &&
    !mix.narration &&
    !state.suspended
  ) {
    commands.push({ type: "cancelSwells" });
  }
  if (hushActive && !prevHushActive) {
    commands.push({ type: "cancelSwells" });
  }
  if (state.suspended && !prevEmitted.suspended) {
    commands.push({ type: "cancelSwells" });
  }

  const playNarr = commands.find((c) => c.type === "playNarration");
  if (playNarr && playNarr.type === "playNarration" && !hushActive) {
    const fragId = state.narration.fragmentId;
    const frag = fragId
      ? world.fragments.find((f) => f.id === fragId)
      : undefined;
    const swellCuesMs =
      frag?.swellCuesMsByWindow?.[state.timeWindow] ?? [];
    const segments = scheduleSwells({
      swellCuesMs,
      narrationStartSec: state.audioClockSec,
      fromPositionMs: state.narration.positionMs,
      narrationActive: true,
    });
    if (segments.length > 0) {
      commands.push({ type: "scheduleSwells", segments });
    }
  }

  // Keep only decoded shas that are still desired (drop released buffers).
  const desired = new Set(mix.desiredLoaded);
  const loadedShas = state.loadedShas.filter((sha) => desired.has(sha));

  return {
    state: {
      ...state,
      teaserPlay,
      lastEmitted: mix,
      activeVoiceIds: budgeted.granted,
      loadedShas,
    },
    commands,
  };
}

/**
 * Pure AudioDirector step.
 */
export function directorStep(
  state: DirectorState,
  input: DirectorInput,
  world: DirectorWorld,
): { state: DirectorState; commands: DirectorCommand[] } {
  let next = withClocks(state, input.audioSec, input.wallAtMs);
  const { rng, used } = makeRng(next);
  let remountNarration = false;
  const extras: DirectorCommand[] = [];

  switch (input.type) {
    case "heartbeat":
      break;
    case "story":
      next = {
        ...next,
        story: {
          ...input.story,
          heard: new Set(input.story.heard),
          insideTierBuffers: [...input.story.insideTierBuffers],
        },
      };
      break;
    case "location":
      next = {
        ...next,
        point: { ...input.point },
        courseDeg: input.courseDeg,
        depthM: input.depthM,
        month: input.month,
        timeWindow: input.timeWindow,
        insideGrove: input.insideGrove,
      };
      break;
    case "settings":
      next = {
        ...next,
        settings: { ...next.settings, ...input.settings },
      };
      // chimeOn is intentionally a no-op (G7)
      break;
    case "sessionEffect": {
      const effect = input.effect;
      if (effect.type === "play") {
        next.triggerArrived = true;
        const frag = world.fragments.find((f) => f.id === effect.fragmentId);
        const sha =
          effect.sha ??
          frag?.narrationShaByWindow?.[next.timeWindow] ??
          null;
        next.narration = {
          playing: true,
          fragmentId: effect.fragmentId,
          sha,
          startedAtSec: next.audioClockSec,
          endsAtSec:
            effect.durationMs != null
              ? next.audioClockSec + effect.durationMs / 1000
              : null,
          positionMs: effect.startAtMs ?? 0,
          breathPointsMs: effect.breathPointsMs ?? frag?.breathPointsMs ?? [],
          meta: {
            title: effect.title ?? frag?.title ?? effect.fragmentId,
            artist: "Replaceplace",
          },
        };
        next.resumePointMs = effect.startAtMs ?? null;
        const motif = thresholdMotifStep(next.motif, {
          type: "narrationStarted",
          at: next.wallAtMs,
        });
        next.motif = motif.state;
      } else if (effect.type === "stopNarration") {
        next.narration = {
          ...next.narration,
          playing: false,
          sha: null,
          fragmentId: null,
          startedAtSec: null,
          endsAtSec: null,
          meta: null,
        };
        next.lastNarrationEndedAtMs = next.wallAtMs;
      } else if (effect.type === "startAfterglow") {
        next.narration = {
          ...next.narration,
          playing: false,
          sha: null,
          fragmentId: null,
          startedAtSec: null,
          endsAtSec: null,
          meta: null,
        };
        next.afterglowEndsAtMs = effect.endsAt;
        next.lastNarrationEndedAtMs = next.wallAtMs;
        const cue = world.musicCues.find((c) => c.id === next.currentCueId);
        const frag = world.fragments.find((f) => f.id === effect.fragmentId);
        const pick = pickResolve({
          tier: effect.tier,
          cue: {
            resolveRootSha: cue?.resolveRootSha,
            resolveBranchSha: cue?.resolveBranchSha,
            resolveLeafSha: cue?.resolveLeafSha,
          },
          fragmentResolveSha: frag?.resolveSha ?? undefined,
        });
        if (pick.kind === "asset" && usableSha(next, pick.assetSha)) {
          next.resolvePlay = {
            id: `moment:resolve:${effect.fragmentId}`,
            sha: pick.assetSha,
          };
        }
        // Growth deferral: see if heardAll would change cue
        const heard = new Set(next.story.heard);
        heard.add(effect.fragmentId);
        const storyAfter: StoryState = {
          ...next.story,
          heard,
          lastFragmentId: effect.fragmentId,
          lastTier: effect.tier,
          narrationPlaying: false,
        };
        next.story = storyAfter;
        const would = selectMusicCue({
          cues: world.musicCues,
          point: next.point,
          story: storyAfter,
          current: null,
          now: new Date(next.wallAtMs),
        });
        const current = world.musicCues.find((c) => c.id === next.currentCueId);
        // Defer any higher-priority cue change that appeared after this completion
        // (growth steps are heardAll-driven upgrades).
        if (
          would.cue &&
          would.cue.id !== next.currentCueId &&
          (current == null || would.cue.priority > current.priority)
        ) {
          next.pendingGrowthCueId = would.cue.id;
        }
        const motif = thresholdMotifStep(next.motif, {
          type: "narrationEnded",
          at: next.wallAtMs,
        });
        next.motif = motif.state;
        if (motif.playSha && usableSha(next, motif.playSha)) {
          next.motifPlay = {
            id: `moment:motif:${motif.playSha}`,
            sha: motif.playSha,
          };
        }
      } else if (effect.type === "groveEntered") {
        const motif = thresholdMotifStep(next.motif, {
          type: "groveEntered",
          at: next.wallAtMs,
          depthM: next.depthM ?? 0,
          timeWindow: next.timeWindow,
          motifDaySha: world.motifDaySha ?? undefined,
          motifNightSha: world.motifNightSha ?? undefined,
        });
        next.motif = motif.state;
        if (motif.playSha && usableSha(next, motif.playSha)) {
          next.motifPlay = {
            id: `moment:motif:${motif.playSha}`,
            sha: motif.playSha,
          };
        }
      } else if (effect.type === "showTeaser") {
        const frag = world.fragments.find((f) => f.id === effect.fragmentId);
        const dayKey = localDayKey(new Date(next.wallAtMs), world.timeZone);
        const teaser = lockedTeaserStep(next.teaser, {
          at: next.wallAtMs,
          dayKey,
          reason: effect.reason,
          fragmentId: effect.fragmentId,
          teaserSha:
            frag?.teaserLockedSha ?? world.lockedCueSha ?? undefined,
          narrationPlaying: next.narration.playing,
        });
        next.teaser = teaser.state;
        if (teaser.playSha && usableSha(next, teaser.playSha)) {
          next.teaserPlay = {
            id: `teaser:${effect.fragmentId}`,
            sha: teaser.playSha,
          };
        }
      } else if (effect.type === "sessionEnded") {
        next.narration = {
          playing: false,
          fragmentId: null,
          sha: null,
          startedAtSec: null,
          endsAtSec: null,
          positionMs: 0,
          breathPointsMs: [],
          meta: null,
        };
        next.currentChordId = null;
        next.pendingAccents = [];
        next.afterglowEndsAtMs = null;
        next.pendingGrowthCueId = null;
      }
      break;
    }
    case "voiceEnded":
      next.activeVoiceIds = next.activeVoiceIds.filter(
        (id) => id !== input.voiceId,
      );
      if (input.kind === "moment") {
        if (next.resolvePlay?.id === input.voiceId) next.resolvePlay = null;
        if (next.motifPlay?.id === input.voiceId) next.motifPlay = null;
      }
      if (input.kind === "accent") {
        next.pendingAccents = next.pendingAccents.filter(
          (a) => a.id !== input.voiceId,
        );
      }
      if (next.teaserPlay?.id === input.voiceId) next.teaserPlay = null;
      next.crossfading = false;
      break;
    case "narrationProgress":
      next.narration = {
        ...next.narration,
        positionMs: input.positionMs,
        endsAtSec:
          next.narration.startedAtSec != null
            ? next.narration.startedAtSec + input.durationMs / 1000
            : next.narration.endsAtSec,
      };
      break;
    case "interruption":
      if (input.phase === "began") {
        next.suspended = true;
        if (next.narration.playing) {
          next.resumePointMs = resumePointMs(
            next.narration.breathPointsMs,
            next.narration.positionMs,
          );
          extras.push({ type: "cancelSwells" });
        }
      } else if (input.shouldResume === true) {
        next.suspended = false;
        // Force remount so diff emits playNarration at resumePointMs
        if (next.narration.playing && next.narration.sha) {
          remountNarration = true;
        }
      }
      // unpaired ended → nothing (gap in react-native-audio-api)
      break;
    case "health":
      next = { ...next, clockStarving: input.clockStarving };
      break;
    case "assetFailed":
      if (!next.failedShas.includes(input.sha)) {
        next.failedShas = [...next.failedShas, input.sha];
      }
      // Drop layers using that sha
      if (next.narration.sha === input.sha) {
        next.narration = {
          ...next.narration,
          playing: false,
          sha: null,
        };
      }
      next.pendingAccents = next.pendingAccents.filter(
        (a) => a.sha !== input.sha,
      );
      for (const [id, bed] of Object.entries(next.bedByLayerId)) {
        if (bed.sha === input.sha) delete next.bedByLayerId[id];
      }
      if (next.resolvePlay?.sha === input.sha) next.resolvePlay = null;
      if (next.motifPlay?.sha === input.sha) next.motifPlay = null;
      if (next.teaserPlay?.sha === input.sha) next.teaserPlay = null;
      break;
    case "buffersReady": {
      const merged = new Set(next.loadedShas);
      for (const sha of input.shas) merged.add(sha);
      next.loadedShas = [...merged];
      break;
    }
    default:
      break;
  }

  next = evaluateContinuous(next, world, rng, extras);
  next = { ...next, rngCursor: next.rngCursor + used() };

  const prevEmitted = remountNarration
    ? { ...state.lastEmitted, narration: null }
    : state.lastEmitted;
  return emit(prevEmitted, next, world, extras);
}

/** @deprecated import AFTERGLOW_MS from DuckingPolicy — re-export for tests */
export { AFTERGLOW_MS };
