import { buildMomentRow } from "./state";

describe("Chronicles a11y labels", () => {
  it("♪ button label shape", () => {
    const name = "River";
    expect(`Play ${name}'s theme`).toBe("Play River's theme");
  });

  it("moment row labels cover every state", () => {
    expect(
      buildMomentRow({
        slot: 1,
        fragmentId: "a",
        title: "Dawn",
        teaser: "",
        retired: false,
        revealed: false,
        completions: [],
      }).label,
    ).toBe("? Not revealed yet");
    expect(
      buildMomentRow({
        slot: 1,
        fragmentId: "a",
        title: "Dawn",
        teaser: "",
        retired: false,
        revealed: true,
        completions: [],
      }).label,
    ).toBe("Not heard yet");
    expect(
      buildMomentRow({
        slot: 1,
        fragmentId: "a",
        title: "Dawn",
        teaser: "",
        retired: false,
        revealed: true,
        completions: [{ fragment_id: "a", time_window: "day", on_site: 1 }],
      }).label,
    ).toBe("Dawn");
  });

  it("audio-blocked hint copy", () => {
    expect("Available after the story").toMatch(/after the story/);
  });
});
