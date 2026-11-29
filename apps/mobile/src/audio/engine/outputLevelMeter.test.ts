import {
  OUTPUT_LEVEL_WINDOW_MS,
  RollingOutputLevelMeter,
} from "./outputLevelMeter";

function buffer(level: number, n = 128): Float32Array {
  const buf = new Float32Array(n);
  buf.fill(level);
  return buf;
}

describe("RollingOutputLevelMeter", () => {
  it("reports -100 only when the whole ~1.5 s window is silent", () => {
    const meter = new RollingOutputLevelMeter();
    expect(meter.pushTimeDomain(0, buffer(0))).toBe(-100);

    // Phrase, then a pause shorter than the window — must not snap to -100.
    expect(meter.pushTimeDomain(100, buffer(0.1))).toBeGreaterThan(-40);
    expect(meter.pushTimeDomain(400, buffer(0))).toBeGreaterThan(-40);
    expect(meter.pushTimeDomain(800, buffer(0))).toBeGreaterThan(-40);

    // After the phrase ages out of the window, silence alone → -100.
    expect(
      meter.pushTimeDomain(100 + OUTPUT_LEVEL_WINDOW_MS + 50, buffer(0)),
    ).toBe(-100);
  });

  it("holds level across pauses between synthetic phrases", () => {
    const meter = new RollingOutputLevelMeter();
    // Phrase A
    meter.pushTimeDomain(0, buffer(0.2));
    meter.pushTimeDomain(200, buffer(0.2));
    // Pause between phrases
    const midPause = meter.pushTimeDomain(600, buffer(0));
    expect(midPause).toBeGreaterThan(-40);
    // Phrase B
    const phraseB = meter.pushTimeDomain(900, buffer(0.15));
    expect(phraseB).toBeGreaterThan(-40);
    // Another pause still inside the window of phrase B
    expect(meter.pushTimeDomain(1200, buffer(0))).toBeGreaterThan(-40);
  });
});
