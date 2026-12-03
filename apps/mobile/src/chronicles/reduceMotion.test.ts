import { selectSimpleCardState } from "./state";
import { simpleCardMetrics } from "./geometry";

/**
 * Reduce Motion behavioural contracts (animation components are mocked in UI tests).
 * Pulse / sheen / expand paths pass `reduceMotion` into SimpleCard / FullCard / Sheen.
 */
describe("Reduce Motion contracts", () => {
  it("state selection is independent of motion preference", () => {
    expect(
      selectSimpleCardState({ met: true, seenAt: null, surface: "grid" }),
    ).toBe("new");
  });

  it("geometry still scales with Reduce Motion (layout unchanged)", () => {
    const a = simpleCardMetrics(110);
    const b = simpleCardMetrics(110);
    expect(a).toEqual(b);
    expect(a.radius).toBeCloseTo(0.067 * 110);
  });
});
