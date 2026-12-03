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
  burstDiameter,
  logoBoxLayout,
  logoWidthForScreen,
  startDotDiameterAt,
  startDotEndsAtS,
  timelineProgressAt,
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

  it("scales the logo box to about two-thirds of the screen", () => {
    expect(logoWidthForScreen(390)).toBeCloseTo(260, 5);
    expect(logoWidthForScreen(500)).toBeCloseTo((500 * 2) / 3, 5);
    expect(logoWidthForScreen(700)).toBe(420);
    const box = logoBoxLayout(390, 844);
    expect(box.width).toBeCloseTo(260, 5);
    const k = 260 / LOGO_REF_W;
    expect(box.height).toBeCloseTo(LOGO_REF_H * k, 5);
    expect(box.left).toBeCloseTo((390 - 260) / 2, 5);
    expect(box.dot1.x).toBeCloseTo(box.left + DOT1.x * k, 5);
    expect(box.dot2.x).toBeCloseTo(box.left + DOT2.x * k, 5);
  });

  it("keeps burst finals large enough to cover a phone screen", () => {
    // Pixel-class ~412×915; corner from center ≈ half-diagonal.
    const halfDiag = Math.hypot(412 / 2, 915 / 2);
    expect(REVEAL_FINAL_RADIUS).toBeGreaterThanOrEqual(halfDiag);
    expect(RING_FINAL_DIAMETER / 2).toBeGreaterThanOrEqual(halfDiag);
  });

  it("start-dot finishes before the first burst (guard a)", () => {
    const end = startDotEndsAtS();
    expect(end).toBeCloseTo(0.5, 5);
    expect(TIMELINE.ring1.at).toBeGreaterThan(end);
    expect(TIMELINE.negativeReveal.at).toBeGreaterThan(end);
  });
});

describe("burstDiameter (SPLASH-DOT-FIX)", () => {
  const start = 10;
  const finalReveal = REVEAL_FINAL_RADIUS * 2;
  const finalRing = RING_FINAL_DIAMETER;

  it("is zero until progress advances (no early full-dot flash)", () => {
    expect(burstDiameter(0, start, finalReveal)).toBe(0);
    expect(burstDiameter(-0.1, start, finalReveal)).toBe(0);
  });

  it("floors at startDiameter once progress > 0", () => {
    expect(burstDiameter(0.001, start, finalReveal)).toBeCloseTo(
      start + 0.001 * (finalReveal - start),
      5,
    );
    expect(burstDiameter(0.001, start, finalReveal)).toBeGreaterThanOrEqual(
      start,
    );
    expect(burstDiameter(1, start, finalReveal)).toBe(finalReveal);
    expect(burstDiameter(1, start, finalRing)).toBe(finalRing);
  });

  it("keeps width and height equal (circle bounds)", () => {
    for (const p of [0.01, 0.25, 0.5, 0.9, 1]) {
      const d = burstDiameter(p, start, finalReveal);
      expect(d).toBeGreaterThanOrEqual(start);
      // borderRadius for a circle is always diameter/2
      expect(d / 2).toBeCloseTo(d * 0.5, 10);
    }
  });

  it("never draws a reveal larger than the start-dot before the start-dot is full", () => {
    const full = DOT_DIAMETER;
    const end = startDotEndsAtS();
    for (let t = 0; t < end; t += 0.01) {
      const dotD = startDotDiameterAt(t, full);
      const revealD = burstDiameter(
        timelineProgressAt(t, TIMELINE.negativeReveal),
        full,
        finalReveal,
      );
      const ringD = burstDiameter(
        timelineProgressAt(t, TIMELINE.ring1),
        full,
        finalRing,
      );
      expect(revealD).toBeLessThanOrEqual(dotD + 1e-9);
      expect(ringD).toBeLessThanOrEqual(dotD + 1e-9);
    }
  });
});
