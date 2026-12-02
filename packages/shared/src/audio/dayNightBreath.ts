/**
 * Day/Night music breath FSM (SOUND-V2 Part 3 / ADR 0009).
 * Hearing is scheduled on the audio clock; phases advance on director ticks.
 */

import type { TimeWindow } from "../time/timeWindow";
import {
  DAYNIGHT_FADE_IN_MS,
  DAYNIGHT_FADE_OUT_MS,
  DAYNIGHT_REST_MS,
} from "./soundFeatures";
import type { HushStateMs } from "./hush";

export type BreathPhase =
  | "idle"
  | "waitingStory"
  | "waitingHush"
  | "fadingOut"
  | "resting"
  | "fadingIn"
  | "hushSwap";

export type BreathState = {
  phase: BreathPhase;
  targetWindow: TimeWindow | null;
  /** Audio-clock sec when fade-out ramp was issued. */
  fadeOutStartSec: number | null;
  /** Audio-clock sec when new cue should start (fadeOut + 6 + 2). */
  newCueStartSec: number | null;
  /** Wall ms when current phase began (FSM bookkeeping). */
  phaseStartedAtMs: number | null;
};

export function initialBreathState(): BreathState {
  return {
    phase: "idle",
    targetWindow: null,
    fadeOutStartSec: null,
    newCueStartSec: null,
    phaseStartedAtMs: null,
  };
}

export type BreathStepInput = {
  breath: BreathState;
  musicWindow: TimeWindow;
  timeWindow: TimeWindow;
  narrationPlaying: boolean;
  afterglowActive: boolean;
  hush: HushStateMs;
  audioSec: number;
  wallAtMs: number;
};

export type BreathStepResult = {
  breath: BreathState;
  musicWindow: TimeWindow;
  /** True once when fade-out (+ pre-scheduled stop/start) should be issued. */
  scheduleFadeOut: boolean;
  /** True once when hush-quiet swap should retarget cue. */
  hushSwapNow: boolean;
  /**
   * Bookkeeping only: audio clock has reached the pre-scheduled new-cue start.
   * Hearing does not depend on this flag — start was issued at scheduleFadeOut.
   */
  scheduleFadeIn: boolean;
  /** Window flipped back to musicWindow during fade/rest — cancel pre-scheduled start. */
  cancelScheduledStart: boolean;
  fadeOutStartSec: number | null;
  newCueStartSec: number | null;
};

function storyBlocks(input: BreathStepInput): boolean {
  return input.narrationPlaying || input.afterglowActive;
}

/**
 * Advance the breath. Emits one-shot schedule flags the tick a transition starts.
 */
export function breathStep(input: BreathStepInput): BreathStepResult {
  let breath = { ...input.breath };
  let musicWindow = input.musicWindow;
  let scheduleFadeOut = false;
  let hushSwapNow = false;
  let scheduleFadeIn = false;
  let cancelScheduledStart = false;

  const want = input.timeWindow;
  const needsBreath = want !== musicWindow || breath.phase !== "idle";

  if (!needsBreath && breath.phase === "idle") {
    return {
      breath,
      musicWindow,
      scheduleFadeOut: false,
      hushSwapNow: false,
      scheduleFadeIn: false,
      cancelScheduledStart: false,
      fadeOutStartSec: null,
      newCueStartSec: null,
    };
  }

  // Latest window always wins as target
  if (want !== musicWindow) {
    breath.targetWindow = want;
  }

  const enterPhase = (phase: BreathPhase) => {
    breath = {
      ...breath,
      phase,
      phaseStartedAtMs: input.wallAtMs,
    };
  };

  switch (breath.phase) {
    case "idle": {
      if (want === musicWindow) break;
      breath.targetWindow = want;
      if (storyBlocks(input)) {
        enterPhase("waitingStory");
      } else if (
        input.hush.phase === "fadingOut" ||
        input.hush.phase === "cue"
      ) {
        enterPhase("waitingHush");
      } else if (input.hush.phase === "holding") {
        hushSwapNow = true;
        musicWindow = breath.targetWindow ?? want;
        breath = initialBreathState();
      } else {
        enterPhase("fadingOut");
        scheduleFadeOut = true;
        breath.fadeOutStartSec = input.audioSec;
        breath.newCueStartSec =
          input.audioSec +
          DAYNIGHT_FADE_OUT_MS / 1000 +
          DAYNIGHT_REST_MS / 1000;
      }
      break;
    }
    case "waitingStory": {
      if (!storyBlocks(input)) {
        if (
          input.hush.phase === "fadingOut" ||
          input.hush.phase === "cue"
        ) {
          enterPhase("waitingHush");
        } else if (input.hush.phase === "holding") {
          hushSwapNow = true;
          musicWindow = breath.targetWindow ?? want;
          breath = initialBreathState();
        } else {
          enterPhase("fadingOut");
          scheduleFadeOut = true;
          breath.fadeOutStartSec = input.audioSec;
          breath.newCueStartSec =
            input.audioSec +
            DAYNIGHT_FADE_OUT_MS / 1000 +
            DAYNIGHT_REST_MS / 1000;
        }
      }
      break;
    }
    case "waitingHush": {
      if (input.hush.phase === "holding") {
        hushSwapNow = true;
        musicWindow = breath.targetWindow ?? want;
        breath = initialBreathState();
      } else if (
        input.hush.phase === "idle" ||
        input.hush.phase === "fadingIn"
      ) {
        // Hush cancelled / finished without hold — do audible breath
        if (storyBlocks(input)) {
          enterPhase("waitingStory");
        } else {
          enterPhase("fadingOut");
          scheduleFadeOut = true;
          breath.fadeOutStartSec = input.audioSec;
          breath.newCueStartSec =
            input.audioSec +
            DAYNIGHT_FADE_OUT_MS / 1000 +
            DAYNIGHT_REST_MS / 1000;
        }
      }
      break;
    }
    case "hushSwap": {
      // handled atomically in idle/waiting branches
      breath = initialBreathState();
      break;
    }
    case "fadingOut": {
      // Window flipped back before the new cue — cancel pre-scheduled start.
      if (want === musicWindow) {
        cancelScheduledStart = true;
        breath = initialBreathState();
        break;
      }
      breath.targetWindow = want;
      const start = breath.fadeOutStartSec ?? input.audioSec;
      if (input.audioSec >= start + DAYNIGHT_FADE_OUT_MS / 1000) {
        enterPhase("resting");
      }
      break;
    }
    case "resting": {
      if (want === musicWindow) {
        cancelScheduledStart = true;
        breath = initialBreathState();
        break;
      }
      breath.targetWindow = want;
      const newStart =
        breath.newCueStartSec ??
        (breath.fadeOutStartSec ?? input.audioSec) +
          DAYNIGHT_FADE_OUT_MS / 1000 +
          DAYNIGHT_REST_MS / 1000;
      breath.newCueStartSec = newStart;
      if (input.audioSec >= newStart - 0.05) {
        // Bookkeeping only — startLoopGroup was already issued at fade-out.
        scheduleFadeIn = true;
        musicWindow = breath.targetWindow ?? want;
        enterPhase("fadingIn");
      }
      break;
    }
    case "fadingIn": {
      const newStart = breath.newCueStartSec ?? input.audioSec;
      if (input.audioSec >= newStart + DAYNIGHT_FADE_IN_MS / 1000) {
        breath = initialBreathState();
      }
      break;
    }
    default:
      break;
  }

  return {
    breath,
    musicWindow,
    scheduleFadeOut,
    hushSwapNow,
    scheduleFadeIn,
    cancelScheduledStart,
    fadeOutStartSec: breath.fadeOutStartSec,
    newCueStartSec: breath.newCueStartSec,
  };
}

export {
  DAYNIGHT_FADE_OUT_MS,
  DAYNIGHT_FADE_IN_MS,
  DAYNIGHT_REST_MS,
};
