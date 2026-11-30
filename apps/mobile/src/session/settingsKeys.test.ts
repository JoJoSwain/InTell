import {
  DEFAULT_EXPLORING_SETTINGS,
  MIXER_GAIN_DB_MAX,
  MIXER_GAIN_DB_MIN,
  parseBoolKv,
  parseGainDbKv,
  regionHasChimeCue,
} from "./settingsKeys";

describe("settingsKeys audio", () => {
  it("beacons default true when kv missing", () => {
    expect(parseBoolKv(null, DEFAULT_EXPLORING_SETTINGS.beaconsEnabled)).toBe(
      true,
    );
  });

  it("clamps mixer gains to −24…0", () => {
    expect(parseGainDbKv("-30", 0)).toBe(MIXER_GAIN_DB_MIN);
    expect(parseGainDbKv("6", 0)).toBe(MIXER_GAIN_DB_MAX);
    expect(parseGainDbKv("-12", 0)).toBe(-12);
    expect(parseGainDbKv(null, -3)).toBe(-3);
  });

  it("detects arrival/chime uiCues", () => {
    expect(regionHasChimeCue([{ key: "hush_listen" }])).toBe(false);
    expect(regionHasChimeCue([{ key: "arrival" }])).toBe(true);
    expect(regionHasChimeCue([{ key: "story_chime" }])).toBe(true);
  });
});
