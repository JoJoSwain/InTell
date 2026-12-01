import {
  COMPASS_ACCURACY_ZERO_FALLBACK_MS,
  COMPASS_EASE_MS,
  COMPASS_MIN_DELTA_DEG,
  COMPASS_REDUCE_MIN_DELTA_DEG,
  ingestHeading,
  initialAccuracyHold,
  initialCompassSmooth,
  initialCompassUi,
  lerpHeadingDeg,
  normalizeDeg,
  onPanAway,
  onRecenterTap,
  onUserMapGesture,
  pickRawHeading,
  shouldShowRecenter,
  shortestDeltaDeg,
  snapHeading15,
  tickCompassSmooth,
} from "./compassHeading";

describe("compassHeading math", () => {
  it("normalizes and takes the short way around the wrap", () => {
    expect(normalizeDeg(361)).toBe(1);
    expect(normalizeDeg(-1)).toBe(359);
    expect(shortestDeltaDeg(359, 1)).toBeCloseTo(2);
    expect(shortestDeltaDeg(1, 359)).toBeCloseTo(-2);
    expect(lerpHeadingDeg(359, 1, 0.5)).toBeCloseTo(0, 5);
  });

  it("ignores changes under 5° (normal) and under 15° (Reduce Motion)", () => {
    let state = initialCompassSmooth(0);
    state = ingestHeading(state, 4, 1_000, false);
    expect(state.target).toBe(0);
    state = ingestHeading(state, COMPASS_MIN_DELTA_DEG, 1_000, false);
    expect(state.target).toBe(COMPASS_MIN_DELTA_DEG);

    let reduced = initialCompassSmooth(0);
    reduced = ingestHeading(reduced, 14, 1_000, true);
    expect(reduced.displayed).toBe(0);
    reduced = ingestHeading(reduced, COMPASS_REDUCE_MIN_DELTA_DEG, 1_000, true);
    expect(reduced.displayed).toBe(COMPASS_REDUCE_MIN_DELTA_DEG);
  });

  it("eases over ~250 ms and rate-limits to 5 Hz", () => {
    let state = initialCompassSmooth(0);
    state = ingestHeading(state, 90, 0, false);
    expect(state.easeStartedAt).toBe(0);

    const mid = tickCompassSmooth(state, COMPASS_EASE_MS / 2);
    expect(mid.apply).toBe(true);
    expect(mid.state.displayed).toBeCloseTo(45, 0);

    const end = tickCompassSmooth(mid.state, COMPASS_EASE_MS);
    expect(end.state.displayed).toBeCloseTo(90, 0);
    expect(end.state.easeStartedAt).toBeNull();

    // lastEmitAt was 0 on first ingest — block within 200 ms, allow after.
    const blocked = ingestHeading(end.state, 180, 150, false);
    expect(blocked.target).toBe(90);
    const allowed = ingestHeading(end.state, 180, 250, false);
    expect(allowed.target).toBe(180);
  });

  it("Reduce Motion snaps in 15° steps at most once per second", () => {
    expect(snapHeading15(0, 40)).toBe(45);
    expect(snapHeading15(0, 20)).toBe(15);

    let state = initialCompassSmooth(0);
    state = ingestHeading(state, 30, 0, true);
    expect(state.displayed).toBe(30);
    const soon = ingestHeading(state, 60, 500, true);
    expect(soon.displayed).toBe(30);
    const later = ingestHeading(state, 60, 1_000, true);
    expect(later.displayed).toBe(60);
  });

  it("holds on accuracy 0, then accepts after 3 s straight", () => {
    let hold = initialAccuracyHold();
    const first = pickRawHeading(
      { trueHeading: 10, magHeading: 20, accuracy: 0 },
      hold,
      1_000,
    );
    expect(first.heading).toBeNull();
    hold = first.hold;

    const mid = pickRawHeading(
      { trueHeading: 12, magHeading: 20, accuracy: 0 },
      hold,
      1_000 + COMPASS_ACCURACY_ZERO_FALLBACK_MS - 1,
    );
    expect(mid.heading).toBeNull();
    hold = mid.hold;

    const after = pickRawHeading(
      { trueHeading: 15, magHeading: 20, accuracy: 0 },
      hold,
      1_000 + COMPASS_ACCURACY_ZERO_FALLBACK_MS,
    );
    expect(after.heading).toBe(15);

    const good = pickRawHeading(
      { trueHeading: 40, magHeading: 20, accuracy: 2 },
      after.hold,
      5_000,
    );
    expect(good.heading).toBe(40);
    expect(good.hold.zeroSinceAt).toBeNull();
  });

  it("prefers true heading when accuracy is good", () => {
    const hold = initialAccuracyHold();
    expect(
      pickRawHeading(
        { trueHeading: 10, magHeading: 20, accuracy: 2 },
        hold,
        0,
      ).heading,
    ).toBe(10);
    expect(
      pickRawHeading(
        { trueHeading: -1, magHeading: 45, accuracy: 2 },
        hold,
        0,
      ).heading,
    ).toBe(45);
  });
});

describe("recenter / compass mode cycle", () => {
  it("cycles away → north-up armed → compass → north-up", () => {
    let ui = initialCompassUi();
    expect(shouldShowRecenter(false, ui)).toBe(false);
    expect(shouldShowRecenter(true, ui)).toBe(true);

    const first = onRecenterTap(true, ui);
    expect(first.action).toBe("northUp");
    ui = first.ui;
    expect(ui.armed).toBe(true);
    expect(ui.compassMode).toBe(false);
    expect(shouldShowRecenter(false, ui)).toBe(true);

    const second = onRecenterTap(false, ui);
    expect(second.action).toBe("enterCompass");
    ui = second.ui;
    expect(ui.compassMode).toBe(true);

    const third = onRecenterTap(false, ui);
    expect(third.action).toBe("exitCompass");
    ui = third.ui;
    expect(ui.compassMode).toBe(false);
    expect(ui.armed).toBe(false);
  });

  it("user gesture exits compass; programmatic region change does not", () => {
    let ui = initialCompassUi();
    ui = onRecenterTap(true, ui).ui;
    ui = onRecenterTap(false, ui).ui;
    expect(ui.compassMode).toBe(true);

    const programmatic = onUserMapGesture(ui, false);
    expect(programmatic.exitedCompass).toBe(false);
    expect(programmatic.ui.compassMode).toBe(true);

    const gesture = onUserMapGesture(ui, true);
    expect(gesture.exitedCompass).toBe(true);
    expect(gesture.ui.compassMode).toBe(false);
    expect(gesture.ui.armed).toBe(false);

    // onPanAway is the user-gesture path
    ui = onRecenterTap(true, initialCompassUi()).ui;
    ui = onRecenterTap(false, ui).ui;
    const pan = onPanAway(ui);
    expect(pan.exitedCompass).toBe(true);
  });
});
