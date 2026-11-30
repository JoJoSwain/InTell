import { afterBrandIntro, resolveLaunchGate } from "./launchGate";
import {
  BRAND_INTRO_MS,
  BRAND_INTRO_REDUCED_MS,
  SKIP_FADE_S,
} from "./timeline";

describe("launch gate after splash", () => {
  it("shows brand on cold start, then welcome or home", () => {
    expect(
      resolveLaunchGate({ brandPlayedThisProcess: false, welcomeDone: false }),
    ).toBe("brand");
    expect(
      resolveLaunchGate({ brandPlayedThisProcess: false, welcomeDone: true }),
    ).toBe("brand");
  });

  it("skips brand on warm resume in the same process", () => {
    expect(
      resolveLaunchGate({ brandPlayedThisProcess: true, welcomeDone: false }),
    ).toBe("welcome");
    expect(
      resolveLaunchGate({ brandPlayedThisProcess: true, welcomeDone: true }),
    ).toBe("home");
  });

  it("routes after intro to welcome (first run) or map (later)", () => {
    expect(afterBrandIntro(false)).toBe("welcome");
    expect(afterBrandIntro(true)).toBe("home");
  });
});

describe("brand intro skip and reduce-motion paths", () => {
  it("pins skip fade and motion durations", () => {
    expect(SKIP_FADE_S).toBe(0.2);
    expect(BRAND_INTRO_MS).toBe(4_500);
    expect(BRAND_INTRO_REDUCED_MS).toBe(2_600);
  });
});
