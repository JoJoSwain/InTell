import { playChroniclesMoment } from "./playMomentAudio";
import type { CommandApplyDeps } from "../audio/director/applyDirectorCommands";
import type { BufferHandle } from "@intell/shared";

describe("playChroniclesMoment context-rate loading", () => {
  it("loads via loadAtContextRate (passes context sample rate), never bare engine.load", async () => {
    const loadCalls: { sha: string; uri: string; rate?: number }[] = [];
    const handle: BufferHandle = { sha: "abc", durationMs: 500 };
    const engine = {
      load: jest.fn(async (sha: string, uri: string, rate?: number) => {
        loadCalls.push({ sha, uri, rate });
        return handle;
      }),
      playOneShot: jest.fn(() => ({ id: "v1" })),
      getContextSampleRate: () => 48_000,
      getBufferSampleRate: () => 48_000,
    };
    const runtime = {
      getEngine: () => engine,
    };

    const loadBuffer = jest.fn(
      async (deps: CommandApplyDeps, sha: string, uri: string) => {
        const rate = deps.engine.getContextSampleRate?.();
        expect(rate).toBe(48_000);
        // Mimic loadAtContextRate: always pass context rate as 3rd arg.
        const loaded = await deps.engine.load(sha, uri, rate);
        return { handle: loaded, padded: false };
      },
    );

    const result = await playChroniclesMoment({
      runtime: runtime as never,
      sha: "deadbeef",
      resolveUri: () => "file:///leitmotif.m4a",
      audioBlocked: false,
      loadBuffer: loadBuffer as never,
    });

    expect(result).toBe("played");
    expect(loadBuffer).toHaveBeenCalledTimes(1);
    expect(engine.load).toHaveBeenCalledWith(
      "deadbeef",
      "file:///leitmotif.m4a",
      48_000,
    );
    expect(engine.playOneShot).toHaveBeenCalledWith(
      handle,
      expect.objectContaining({ bus: "moment" }),
    );
    // Every load went through context rate — never a 2-arg decode.
    expect(loadCalls.every((c) => c.rate === 48_000)).toBe(true);
  });

  it("uses real loadAtContextRate when no loadBuffer override is passed", async () => {
    const handle: BufferHandle = { sha: "abc", durationMs: 500 };
    const engine = {
      load: jest.fn(async (_sha: string, _uri: string, rate?: number) => {
        expect(rate).toBe(48_000);
        return handle;
      }),
      playOneShot: jest.fn(() => ({ id: "v1" })),
      getContextSampleRate: () => 48_000,
      getBufferSampleRate: () => 48_000,
    };
    const result = await playChroniclesMoment({
      runtime: { getEngine: () => engine } as never,
      sha: "cafe",
      resolveUri: () => "file:///x.m4a",
      audioBlocked: false,
    });
    expect(result).toBe("played");
    expect(engine.load).toHaveBeenCalledWith("cafe", "file:///x.m4a", 48_000);
  });
});
