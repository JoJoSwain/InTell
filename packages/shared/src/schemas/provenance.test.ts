import { describe, expect, it } from "vitest";
import { audioProvenanceSchema } from "./provenance";

describe("audioProvenanceSchema", () => {
  it("accepts recorded with optional fields", () => {
    const parsed = audioProvenanceSchema.parse({
      source: "recorded",
      tool: "Zoom F3",
      date: "2026-12-01",
      terms: "staff production",
    });
    expect(parsed.source).toBe("recorded");
  });

  it("accepts generated / mixed", () => {
    expect(
      audioProvenanceSchema.parse({
        source: "generated",
        tool: "ElevenLabs",
        model: "music-v2.5",
        promptOrSession: "flow-abc",
        referenceFile: "motif-ref.wav",
      }).source,
    ).toBe("generated");
    expect(audioProvenanceSchema.parse({ source: "mixed" }).source).toBe(
      "mixed",
    );
  });

  it("rejects unknown keys and bad source", () => {
    expect(() =>
      audioProvenanceSchema.parse({ source: "recorded", extra: true }),
    ).toThrow();
    expect(() => audioProvenanceSchema.parse({ source: "ai" })).toThrow();
  });
});
