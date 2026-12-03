import { simpleCardMetrics } from "./geometry";

describe("simpleCardMetrics (ADR 0011 §8)", () => {
  it("matches exact proportions at 80, 110, and 360 wide", () => {
    const cases = [80, 110, 360] as const;
    for (const w of cases) {
      const m = simpleCardMetrics(w);
      expect(m.width).toBe(w);
      expect(m.height).toBeCloseTo(w * 1.4, 10);
      expect(m.radius).toBeCloseTo(0.067 * w, 10);
      expect(m.outline).toBeCloseTo(Math.max(1.25, 0.007 * w), 10);
      expect(m.offsetLine).toBeCloseTo(Math.max(0.75, 0.0028 * w), 10);
      expect(m.offsetInset).toBeCloseTo(Math.max(3, 0.028 * w), 10);
      expect(m.artInset).toBeCloseTo(m.offsetInset + 0.02 * w, 10);
      expect(m.artRadius).toBeCloseTo(Math.max(1.5, m.radius - m.artInset), 10);
      expect(m.groveDot).toBeCloseTo(0.2 * w, 10);
    }
  });

  it("enforces outline and offset floors at bubble width 80", () => {
    const m = simpleCardMetrics(80);
    expect(m.outline).toBe(1.25);
    expect(m.offsetLine).toBe(0.75);
    expect(m.offsetInset).toBe(Math.max(3, 0.028 * 80));
  });
});
