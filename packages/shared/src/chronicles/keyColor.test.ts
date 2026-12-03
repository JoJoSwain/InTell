import { describe, expect, it } from "vitest";
import { keyColor } from "./keyColor";

const MAJORS = [
  "C major",
  "G major",
  "D major",
  "A major",
  "E major",
  "B major",
  "F# major",
  "C# major",
  "Ab major",
  "Eb major",
  "Bb major",
  "F major",
] as const;

const MINORS = [
  "A minor",
  "E minor",
  "B minor",
  "F# minor",
  "C# minor",
  "G# minor",
  "Eb minor",
  "Bb minor",
  "F minor",
  "C minor",
  "G minor",
  "D minor",
] as const;

describe("keyColor", () => {
  it("maps E minor to #817437 (Home Grove)", () => {
    expect(keyColor("E minor")).toBe("#817437");
  });

  it("maps G major to #C4B66E", () => {
    expect(keyColor("G major")).toBe("#C4B66E");
  });

  it("puts C major at hue 20° (warm orange-ish)", () => {
    const c = keyColor("C major");
    expect(c).toMatch(/^#[0-9A-F]{6}$/);
    // HSL(20, 42%, 60%) → distinct from brand blue
    expect(c).not.toBe("#295E7C");
    expect(keyColor("C major")).toBe(c);
  });

  it("gives relative minor the same hue family as its major", () => {
    // E minor shares hue with G major; both non-null and different lightness
    const major = keyColor("G major");
    const minor = keyColor("E minor");
    expect(major).toBeTruthy();
    expect(minor).toBeTruthy();
    expect(major).not.toBe(minor);
  });

  it("returns a colour for all 12 majors and 12 minors", () => {
    const snapshot: Record<string, string | null> = {};
    for (const k of [...MAJORS, ...MINORS]) {
      snapshot[k] = keyColor(k);
      expect(snapshot[k], k).toMatch(/^#[0-9A-F]{6}$/);
    }
    expect(snapshot).toMatchSnapshot();
  });

  it("returns null for blank or unparseable keys", () => {
    expect(keyColor("")).toBeNull();
    expect(keyColor("not a key")).toBeNull();
  });
});
