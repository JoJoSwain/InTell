import nightStyle from "../map/styles/night.json";
import { BEIGE, DEEP_BLUE, INK, PANEL } from "../chronicles/geometry";
import { DEEP_BLUE as INTRO_BLUE } from "../brandIntro/timeline";
import { chromeShadow, cream, deepBlue, ink, surface, tokens } from "./tokens";

type StyleRule = {
  elementType?: string;
  featureType?: string;
  stylers: { color?: string }[];
};

/**
 * Former literals and the token they now resolve to.
 * A change here is a visual change.
 */
const VALUE_TABLE: { name: string; before: string; after: string }[] = [
  { name: "ink", before: "#1B2A33", after: ink },
  { name: "deepBlue", before: "#295E7C", after: deepBlue },
  { name: "cream", before: "#F7F0E5", after: cream },
  { name: "surface", before: "#FFFDF9", after: surface },
  { name: "chromeShadow.shadowColor", before: "#163447", after: chromeShadow.shadowColor },
  { name: "day.shadow unchanged", before: "#1B2A33", after: tokens.day.shadow },
  { name: "chronicles INK", before: "#1B2A33", after: INK },
  { name: "chronicles DEEP_BLUE", before: "#295E7C", after: DEEP_BLUE },
  { name: "chronicles BEIGE", before: "#F7F0E5", after: BEIGE },
  { name: "chronicles PANEL", before: "#FFFDF9", after: PANEL },
  { name: "brand intro DEEP_BLUE", before: "#295E7C", after: INTRO_BLUE },
];

describe("token consolidation values", () => {
  it("resolves every moved literal to the same hex", () => {
    for (const row of VALUE_TABLE) {
      expect(row.after).toBe(row.before);
    }
  });

  it("keeps the chrome lift numbers that HomeScreen used", () => {
    expect(chromeShadow).toEqual({
      shadowColor: "#163447",
      shadowOffset: { width: 0, height: 2 },
      shadowOpacity: 0.18,
      shadowRadius: 6,
      elevation: 3,
    });
  });

  it("keeps night map land equal to deep blue", () => {
    const land = (nightStyle as StyleRule[]).find(
      (rule) => rule.elementType === "geometry" && !rule.featureType,
    );
    expect(land?.stylers[0]?.color).toBe(deepBlue);
    expect(land?.stylers[0]?.color).toBe(tokens.day.primary);
  });
});
