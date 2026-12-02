import { describe, expect, it } from "vitest";
import { AFTERGLOW_MS } from "./DuckingPolicy";
import {
  DAYNIGHT_FADE_IN_MS,
  DAYNIGHT_FADE_OUT_MS,
  DAYNIGHT_REST_MS,
} from "./soundFeatures";
import { initialBreathState, breathStep } from "./dayNightBreath";
import { initialHushStateMs } from "./hush";

const hushIdle = initialHushStateMs();

describe("dayNightBreath", () => {
  it("stays idle when windows match", () => {
    const r = breathStep({
      breath: initialBreathState(),
      musicWindow: "day",
      timeWindow: "day",
      narrationPlaying: false,
      afterglowActive: false,
      hush: hushIdle,
      audioSec: 0,
      wallAtMs: 0,
    });
    expect(r.breath.phase).toBe("idle");
    expect(r.scheduleFadeOut).toBe(false);
  });

  it("waits through narration then fades out", () => {
    let breath = initialBreathState();
    let musicWindow: "day" | "night" = "day";
    const r1 = breathStep({
      breath,
      musicWindow,
      timeWindow: "night",
      narrationPlaying: true,
      afterglowActive: false,
      hush: hushIdle,
      audioSec: 10,
      wallAtMs: 1000,
    });
    expect(r1.breath.phase).toBe("waitingStory");
    expect(r1.scheduleFadeOut).toBe(false);
    breath = r1.breath;
    musicWindow = r1.musicWindow;

    const r2 = breathStep({
      breath,
      musicWindow,
      timeWindow: "night",
      narrationPlaying: false,
      afterglowActive: false,
      hush: hushIdle,
      audioSec: 20,
      wallAtMs: 2000,
    });
    expect(r2.scheduleFadeOut).toBe(true);
    expect(r2.fadeOutStartSec).toBe(20);
    expect(r2.newCueStartSec).toBe(
      20 + DAYNIGHT_FADE_OUT_MS / 1000 + DAYNIGHT_REST_MS / 1000,
    );
  });

  it("waits through afterglow", () => {
    const r = breathStep({
      breath: initialBreathState(),
      musicWindow: "day",
      timeWindow: "night",
      narrationPlaying: false,
      afterglowActive: true,
      hush: hushIdle,
      audioSec: 1,
      wallAtMs: AFTERGLOW_MS,
    });
    expect(r.breath.phase).toBe("waitingStory");
  });

  it("swaps silently during hush hold", () => {
    const hush = {
      ...hushIdle,
      phase: "holding" as const,
      phaseStartedAt: 0,
    };
    const r = breathStep({
      breath: initialBreathState(),
      musicWindow: "day",
      timeWindow: "night",
      narrationPlaying: false,
      afterglowActive: false,
      hush,
      audioSec: 5,
      wallAtMs: 5000,
    });
    expect(r.hushSwapNow).toBe(true);
    expect(r.musicWindow).toBe("night");
    expect(r.breath.phase).toBe("idle");
  });

  it("schedules fade-in after out + rest", () => {
    const fadeOutStart = 0;
    const newStart =
      fadeOutStart + DAYNIGHT_FADE_OUT_MS / 1000 + DAYNIGHT_REST_MS / 1000;
    let breath = {
      ...initialBreathState(),
      phase: "resting" as const,
      targetWindow: "night" as const,
      fadeOutStartSec: fadeOutStart,
      newCueStartSec: newStart,
      phaseStartedAtMs: 0,
    };
    const before = breathStep({
      breath,
      musicWindow: "day",
      timeWindow: "night",
      narrationPlaying: false,
      afterglowActive: false,
      hush: hushIdle,
      audioSec: newStart - 0.1,
      wallAtMs: 1000,
    });
    expect(before.scheduleFadeIn).toBe(false);

    const at = breathStep({
      breath,
      musicWindow: "day",
      timeWindow: "night",
      narrationPlaying: false,
      afterglowActive: false,
      hush: hushIdle,
      audioSec: newStart,
      wallAtMs: 2000,
    });
    expect(at.scheduleFadeIn).toBe(true);
    expect(at.musicWindow).toBe("night");
    expect(at.breath.phase).toBe("fadingIn");

    const done = breathStep({
      breath: at.breath,
      musicWindow: at.musicWindow,
      timeWindow: "night",
      narrationPlaying: false,
      afterglowActive: false,
      hush: hushIdle,
      audioSec: newStart + DAYNIGHT_FADE_IN_MS / 1000 + 0.01,
      wallAtMs: 3000,
    });
    expect(done.breath.phase).toBe("idle");
  });

  it("cancels a pre-scheduled start when the window flips back", () => {
    const fade = breathStep({
      breath: initialBreathState(),
      musicWindow: "day",
      timeWindow: "night",
      narrationPlaying: false,
      afterglowActive: false,
      hush: hushIdle,
      audioSec: 10,
      wallAtMs: 10_000,
    });
    expect(fade.scheduleFadeOut).toBe(true);
    const back = breathStep({
      breath: fade.breath,
      musicWindow: "day",
      timeWindow: "day",
      narrationPlaying: false,
      afterglowActive: false,
      hush: hushIdle,
      audioSec: 12,
      wallAtMs: 12_000,
    });
    expect(back.cancelScheduledStart).toBe(true);
    expect(back.breath.phase).toBe("idle");
  });
});