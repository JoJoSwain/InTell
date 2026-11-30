import {
  BRAND_INTRO_MS,
  BRAND_INTRO_REDUCED_MS,
  DOT1,
  DOT2,
  DOT_DIAMETER,
  LOGO_REF_H,
  LOGO_REF_W,
  REDUCED,
  RING_FINAL_DIAMETER,
  REVEAL_FINAL_RADIUS,
  SKIP_FADE_S,
  TIMELINE,
  logoBoxLayout,
  logoWidthForScreen,
} from "./timeline";

describe("brand intro timeline constants", () => {
  it("pins the brief timing table", () => {
    expect(TIMELINE.startDot).toEqual({ at: 0.05, duration: 0.45 });
    expect(TIMELINE.ring1).toEqual({ at: 0.57, duration: 0.8 });
    expect(TIMELINE.negativeReveal).toEqual({ at: 0.65, duration: 0.8 });
    expect(TIMELINE.negativePop).toEqual({ at: 0.85, duration: 0.9 });
    expect(TIMELINE.ring2).toEqual({ at: 2.17, duration: 0.8 });
    expect(TIMELINE.positiveReveal).toEqual({ at: 2.25, duration: 0.8 });
    expect(TIMELINE.positivePop).toEqual({ at: 2.45, duration: 0.9 });
    expect(TIMELINE.fadeOut).toEqual({ at: 3.9, duration: 0.6 });
    expect(SKIP_FADE_S).toBe(0.2);
    expect(RING_FINAL_DIAMETER).toBe(2000);
    expect(REVEAL_FINAL_RADIUS).toBe(1000);
  });

  it("pins reduce-motion and duration constants", () => {
    expect(REDUCED.fadeIn).toEqual({ at: 0, duration: 0.6 });
    expect(REDUCED.fadeOut).toEqual({ at: 2.0, duration: 0.6 });
    expect(BRAND_INTRO_MS).toBe(4_500);
    expect(BRAND_INTRO_REDUCED_MS).toBe(2_600);
  });

  it("pins logo geometry", () => {
    expect(LOGO_REF_W).toBe(360);
    expect(LOGO_REF_H).toBe(90);
    expect(DOT1).toEqual({ x: 11.52, y: 20.02 });
    expect(DOT2).toEqual({ x: 340.87, y: 54.7 });
    expect(DOT_DIAMETER).toBe(10);
  });

  it("scales the logo box to the screen", () => {
    expect(logoWidthForScreen(390)).toBe(360);
    expect(logoWidthForScreen(500)).toBe(420);
    const box = logoBoxLayout(390, 844);
    expect(box.width).toBe(360);
    expect(box.height).toBe(90);
    expect(box.left).toBe(15);
    expect(box.dot1.x).toBeCloseTo(15 + 11.52, 5);
    expect(box.dot2.x).toBeCloseTo(15 + 340.87, 5);
  });
});
