import { readFileSync } from "fs";
import { join } from "path";
import dayBeigeStyle from "../map/styles/day-beige.json";
import { contrastRatio } from "./contrast";
import {
  DEFAULT_LOOK_LAB,
  LOOK_LAB_DEEP_LINK,
  lookLabEnabled,
  parseLookLabKv,
  parseLookLabParams,
  resolveLookLab,
  selectDayStyleKey,
  serializeLookLab,
  showGroveChip,
  isBoldSpheres,
  isIconNav,
  isReplaceplaceLogo,
} from "./lookLab";
import { tokens } from "./tokens";

describe("lookLab parse", () => {
  it("parses the documented deep-link params", () => {
    expect(
      parseLookLabParams({
        base: "beige",
        spheres: "bold",
        nav: "icons",
        chip: "off",
        logo: "replaceplace",
      }),
    ).toEqual({
      base: "beige",
      spheres: "bold",
      nav: "icons",
      chip: "off",
      logo: "replaceplace",
    });
  });

  it("falls back to defaults for unknowns", () => {
    expect(parseLookLabParams({ base: "neon", spheres: "cube" })).toEqual(DEFAULT_LOOK_LAB);
  });

  it("round-trips kv JSON", () => {
    const state = parseLookLabParams({
      base: "beige",
      spheres: "bold",
      nav: "icons",
      chip: "off",
      logo: "replaceplace",
    });
    expect(parseLookLabKv(serializeLookLab(state))).toEqual(state);
    expect(parseLookLabKv(null)).toEqual(DEFAULT_LOOK_LAB);
    expect(parseLookLabKv("{")).toEqual(DEFAULT_LOOK_LAB);
  });

  it("forces defaults when the lab is off", () => {
    const lab = parseLookLabParams({ base: "beige", spheres: "bold" });
    expect(resolveLookLab(lab, false)).toEqual(DEFAULT_LOOK_LAB);
    expect(resolveLookLab(lab, true).base).toBe("beige");
  });

  it("documents the exact deep link", () => {
    expect(LOOK_LAB_DEEP_LINK).toBe(
      "intell://dev/look?base=beige&spheres=bold&nav=icons&chip=off&logo=replaceplace",
    );
  });
});

describe("lookLabEnabled", () => {
  it("is off when neither __DEV__ nor the flag is set", () => {
    expect(lookLabEnabled({ isDev: false, flag: undefined })).toBe(false);
    expect(lookLabEnabled({ isDev: false, flag: "" })).toBe(false);
    expect(lookLabEnabled({ isDev: false, flag: "0" })).toBe(false);
  });

  it("is on with __DEV__ or EXPO_PUBLIC_LOOK_LAB=1", () => {
    expect(lookLabEnabled({ isDev: true, flag: undefined })).toBe(true);
    expect(lookLabEnabled({ isDev: false, flag: "1" })).toBe(true);
    expect(lookLabEnabled({ isDev: true, flag: "1" })).toBe(true);
  });

  it("keeps today's defaults when the lab is off even if kv would say otherwise", () => {
    const lab = parseLookLabParams({
      base: "beige",
      spheres: "bold",
      nav: "icons",
      chip: "off",
      logo: "replaceplace",
    });
    expect(resolveLookLab(lab, lookLabEnabled({ isDev: false, flag: undefined }))).toEqual(
      DEFAULT_LOOK_LAB,
    );
    expect(
      resolveLookLab(lab, lookLabEnabled({ isDev: false, flag: "1" })).spheres,
    ).toBe("bold");
  });
});

describe("lookLab selectors", () => {
  const beigeBold = parseLookLabParams({
    base: "beige",
    spheres: "bold",
    nav: "icons",
    chip: "off",
    logo: "replaceplace",
  });

  it("picks day style, spheres, nav, chip, logo", () => {
    expect(selectDayStyleKey(DEFAULT_LOOK_LAB)).toBe("day");
    expect(selectDayStyleKey(beigeBold)).toBe("day-beige");
    expect(isBoldSpheres(beigeBold)).toBe(true);
    expect(isIconNav(beigeBold)).toBe(true);
    expect(isReplaceplaceLogo(beigeBold)).toBe(true);
    expect(showGroveChip(beigeBold, true)).toBe(false);
    expect(showGroveChip(DEFAULT_LOOK_LAB, true)).toBe(true);
    expect(showGroveChip(DEFAULT_LOOK_LAB, false)).toBe(false);
  });
});

describe("tokens.lab snapshot", () => {
  it("keeps brand-named lab colours", () => {
    expect(tokens.lab).toEqual({
      cream: "#F7F0E5",
      street: "#FFFDF9",
      building: "#EFE7D9",
      park: "#D0DECD",
      water: "#BFD6E2",
      label: "#55636B",
      labelHalo: "#FFFFFF",
      ink: "#1B2A33",
      root: "#A8493A",
      branch: "#B06511",
      leaf: "#D29531",
      changed: "#4D654E",
      rootNight: "#B86A5D",
      branchNight: "#BE813C",
      leafNight: "#DAA856",
      changedNight: "#6D816E",
      outlineNight: "#FFFFFF",
      lockedOpacity: 0.45,
      embarkNightFill: "#F7F0E5",
      embarkNightGlyph: "#295E7C",
    });
  });
});

describe("look lab contrast table", () => {
  const round = (n: number) => Number(n.toFixed(2));
  const lab = tokens.lab;

  it("reports sphere and label ratios (leaf/park/water flagged)", () => {
    const table = {
      rootVsCream: round(contrastRatio(lab.root, lab.cream)),
      branchVsCream: round(contrastRatio(lab.branch, lab.cream)),
      leafVsCream: round(contrastRatio(lab.leaf, lab.cream)), // flagged: < 3
      changedVsCream: round(contrastRatio(lab.changed, lab.cream)),
      inkVsCream: round(contrastRatio(lab.ink, lab.cream)),
      labelVsCream: round(contrastRatio(lab.label, lab.cream)),
      labelVsStreet: round(contrastRatio(lab.label, lab.street)),
      labelVsBuilding: round(contrastRatio(lab.label, lab.building)),
      labelVsPark: round(contrastRatio(lab.label, lab.park)), // flagged: borderline
      labelVsWater: round(contrastRatio(lab.label, lab.water)), // flagged: < 4.5
      nightEmbarkGlyphVsFill: round(
        contrastRatio(lab.embarkNightGlyph, lab.embarkNightFill),
      ),
    };
    expect(table).toEqual({
      rootVsCream: 5.04,
      branchVsCream: 3.93,
      leafVsCream: 2.29,
      changedVsCream: 5.64,
      inkVsCream: 13.01,
      labelVsCream: 5.48,
      labelVsStreet: 6.11,
      labelVsBuilding: 5.05,
      labelVsPark: 4.44,
      labelVsWater: 4.12,
      nightEmbarkGlyphVsFill: 6.21,
    });
    expect(table.leafVsCream).toBeLessThan(3);
    expect(table.labelVsPark).toBeLessThan(4.5);
    expect(table.labelVsWater).toBeLessThan(4.5);
    expect(table.nightEmbarkGlyphVsFill).toBeGreaterThanOrEqual(4.5);
  });
});

describe("day-beige style", () => {
  it("uses cream base, pale streets, sage parks, pale water", () => {
    type StyleRule = {
      elementType?: string;
      featureType?: string;
      stylers: { color?: string; visibility?: string }[];
    };
    const dayBeige = dayBeigeStyle as StyleRule[];
    const geometry = dayBeige.find((r) => r.elementType === "geometry" && !r.featureType);
    expect(geometry?.stylers[0]?.color).toBe(tokens.lab.cream);
    const road = dayBeige.find(
      (r) => r.featureType === "road" && r.elementType === "geometry.fill",
    );
    expect(road?.stylers[0]?.color).toBe(tokens.lab.street);
    const park = dayBeige.find(
      (r) => r.featureType === "poi.park" && r.elementType === "geometry",
    );
    expect(park?.stylers.some((s) => s.color === tokens.lab.park)).toBe(true);
    const water = dayBeige.find(
      (r) => r.featureType === "water" && r.elementType === "geometry.fill",
    );
    expect(water?.stylers[0]?.color).toBe(tokens.lab.water);
    const labels = dayBeige.find(
      (r) => r.elementType === "labels.text.fill" && !r.featureType,
    );
    expect(labels?.stylers[0]?.color).toBe(tokens.lab.label);
  });
});

describe("dev look gate", () => {
  const src = readFileSync(join(__dirname, "../../app/dev/look.tsx"), "utf8");

  it("gates the screen on lookLabEnabled()", () => {
    expect(src).toMatch(/lookLabEnabled\(\)/);
    expect(src).toMatch(/if \(!lookLabEnabled\(\)\) return <Redirect href="\/" \/>/);
  });
});
