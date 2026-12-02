import { describe, expect, it } from "vitest";
import {
  logicalVoiceId,
  mintVoiceIncarnation,
  nextIncarnationSeq,
} from "./voiceIncarnation";

describe("voiceIncarnation", () => {
  it("mints chord and stem instance ids", () => {
    const chord = mintVoiceIncarnation("chord:frag:abcd1234", 2);
    expect(chord.id).toBe("chord:frag:abcd1234#2");
    expect(chord.stemId(0)).toBe("chord:frag:abcd1234-stem-0#2");

    const music = mintVoiceIncarnation("music:cue-1", 1);
    expect(music.id).toBe("music:cue-1#1");
    expect(music.stemId(0)).toBe("music:cue-1-stem-0#1");
    expect(music.stemId(3)).toBe("music:cue-1-stem-3#1");
  });

  it("strips incarnation suffix for logical id", () => {
    expect(logicalVoiceId("music:cue#3")).toBe("music:cue");
    expect(logicalVoiceId("music:cue-stem-0#3")).toBe("music:cue-stem-0");
    expect(logicalVoiceId("music:cue")).toBe("music:cue");
  });

  it("increments per logical id", () => {
    const counters = new Map<string, number>();
    expect(nextIncarnationSeq(counters, "a")).toBe(1);
    expect(nextIncarnationSeq(counters, "a")).toBe(2);
    expect(nextIncarnationSeq(counters, "b")).toBe(1);
  });
});
