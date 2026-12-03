import { keyColor } from "@intell/shared";
import { MUTED } from "./geometry";
import { resolveKeyColor } from "./keyColorResolve";

describe("resolveKeyColor", () => {
  it("returns the circle-of-fifths colour when the key parses", () => {
    expect(resolveKeyColor("E minor")).toBe(keyColor("E minor"));
    expect(resolveKeyColor("E minor")).toBe("#817437");
  });

  it("falls back to muted #8FA4B0 when missing or unparseable", () => {
    expect(resolveKeyColor(undefined)).toBe(MUTED);
    expect(resolveKeyColor(null)).toBe(MUTED);
    expect(resolveKeyColor("")).toBe(MUTED);
    expect(resolveKeyColor("not-a-key")).toBe(MUTED);
    expect(MUTED).toBe("#8FA4B0");
  });
});
