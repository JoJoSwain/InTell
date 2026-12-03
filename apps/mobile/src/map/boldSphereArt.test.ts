import {
  BOLD_SPHERE_FRAMES,
  boldSphereFrameIndex,
  boldSphereImageName,
} from "./boldSphereArt";

describe("boldSphereImageName", () => {
  it("aliases changed to pulse art", () => {
    expect(boldSphereImageName("root", "day", "changed", 2)).toBe(
      "sphere-bold-root-day-pulse-2",
    );
    expect(boldSphereImageName("leaf", "night", "pulse", 1)).toBe(
      "sphere-bold-leaf-night-pulse-1",
    );
  });

  it("uses still names for locked and completed", () => {
    expect(boldSphereImageName("branch", "day", "locked", 3)).toBe(
      "sphere-bold-branch-day-locked",
    );
    expect(boldSphereImageName("root", "night", "completed", 0)).toBe(
      "sphere-bold-root-night-completed",
    );
  });

  it("freezes to frame 0 under Reduce Motion or pulse cap", () => {
    expect(
      boldSphereImageName("root", "day", "pulse", 3, { reduceMotion: true }),
    ).toBe("sphere-bold-root-day-pulse-0");
    expect(
      boldSphereImageName("root", "day", "changed", 3, { pulsesCapped: true }),
    ).toBe("sphere-bold-root-day-pulse-0");
  });
});

describe("boldSphereFrameIndex", () => {
  it("stays within 0..FRAMES-1", () => {
    for (let i = 0; i < 32; i += 1) {
      const frame = boldSphereFrameIndex(i, 16);
      expect(frame).toBeGreaterThanOrEqual(0);
      expect(frame).toBeLessThan(BOLD_SPHERE_FRAMES);
    }
  });
});
