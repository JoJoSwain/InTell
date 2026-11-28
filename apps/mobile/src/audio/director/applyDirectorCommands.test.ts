/**
 * RC7: per-command isolation — one failure must not block playNarration.
 */
import type { DirectorCommand, NowPlayingMeta } from "@intell/shared";
import { BUS_DEFAULT_DB } from "@intell/shared";
import { getAudioBreadcrumbs, clearAudioBreadcrumbs } from "../session/audioBreadcrumbs";
import { FakeExploringEngine } from "../../session/fakeExploringEngine";
import { applyDirectorCommands } from "./applyDirectorCommands";

const META: NowPlayingMeta = {
  title: "Walk 2 QR",
  artist: "InTell",
};

const SHA =
  "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb";

describe("applyDirectorCommands (RC7)", () => {
  beforeEach(() => {
    clearAudioBreadcrumbs();
  });

  it("strict fake throws on unknown bus", () => {
    const engine = new FakeExploringEngine();
    expect(() => engine.setGain("not-a-bus" as never, 0, 0)).toThrow(
      /Unknown bus/,
    );
    for (const bus of Object.keys(BUS_DEFAULT_DB)) {
      expect(() => engine.setGain(bus as never, 0, 0)).not.toThrow();
    }
  });

  it("failing setBusGain does not block later playNarration", async () => {
    const engine = new FakeExploringEngine();
    const original = engine.setGain.bind(engine);
    engine.setGain = ((target, gainDb, rampMs) => {
      if (typeof target === "string" && target === "moment") {
        throw new Error("Unknown bus moment");
      }
      return original(target, gainDb, rampMs);
    }) as typeof engine.setGain;

    const assetFailed: string[] = [];
    const commands: DirectorCommand[] = [
      { type: "load", sha: SHA, decodeHz: 24_000 },
      { type: "setBusGain", bus: "story", gainDb: 0, rampMs: 0 },
      { type: "setBusGain", bus: "moment", gainDb: -8, rampMs: 0 },
      {
        type: "playNarration",
        id: "narr-cmd-1",
        sha: SHA,
        meta: META,
        startAtMs: 0,
      },
    ];

    const voices = await applyDirectorCommands(commands, {
      engine: engine as never,
      resolveUri: () => "file:///tmp/a.m4a",
      onAssetFailed: (sha) => {
        assetFailed.push(sha);
      },
    });

    expect(voices.get("narr-cmd-1")?.id).toBeTruthy();
    expect(engine.playedNarration.some((p) => p.title === "Walk 2 QR")).toBe(
      true,
    );
    expect(engine.getNarrationDiag()?.id).toBeTruthy();
    const crumbs = getAudioBreadcrumbs().map((c) => c.message);
    expect(crumbs.some((m) => m.startsWith("cmd-fail setBusGain"))).toBe(true);
    expect(crumbs.some((m) => m.includes("cmd playNarration"))).toBe(true);
    expect(assetFailed).toEqual([]);
  });

  it("no-uri is breadcrumbed and does not throw", async () => {
    const engine = new FakeExploringEngine();
    await applyDirectorCommands(
      [{ type: "load", sha: SHA, decodeHz: 24_000 }],
      {
        engine: engine as never,
        resolveUri: () => null,
      },
    );
    const crumbs = getAudioBreadcrumbs().map((c) => c.message);
    expect(crumbs.some((m) => m.startsWith("no-uri load"))).toBe(true);
    expect(engine.loads).toEqual([]);
  });

  it("playNarration never passes sampleRate to load", async () => {
    const engine = new FakeExploringEngine();
    await applyDirectorCommands(
      [
        {
          type: "playNarration",
          id: "narr-cmd-1",
          sha: SHA,
          meta: META,
          startAtMs: 0,
        },
      ],
      {
        engine: engine as never,
        resolveUri: () => "file:///tmp/a.m4a",
        resolveDurationMs: () => 2_000,
      },
    );
    expect(engine.loadCalls.length).toBeGreaterThan(0);
    for (const call of engine.loadCalls) {
      expect(call.sampleRate).toBeUndefined();
    }
  });

  it("duration mismatch invalidates and re-decodes without sampleRate", async () => {
    const engine = new FakeExploringEngine();
    engine.defaultLoadDurationMs = 2_000;
    // First decode looks like a stale 24 kHz buffer (half duration).
    engine.nextLoadDurationMs = 1_000;

    await applyDirectorCommands(
      [
        {
          type: "playNarration",
          id: "narr-cmd-1",
          sha: SHA,
          meta: META,
          startAtMs: 0,
        },
      ],
      {
        engine: engine as never,
        resolveUri: () => "file:///tmp/a.m4a",
        resolveDurationMs: () => 2_000,
      },
    );

    expect(engine.loadCalls.length).toBe(2);
    expect(engine.loadCalls.every((c) => c.sampleRate === undefined)).toBe(
      true,
    );
    const crumbs = getAudioBreadcrumbs().map((c) => c.message);
    expect(
      crumbs.some((m) =>
        m.startsWith(`decode-duration-mismatch ${SHA.slice(0, 8)}`),
      ),
    ).toBe(true);
    expect(engine.playedNarration.length).toBe(1);
  });

  it("prefetch + playNarration of the same sha decode once (coalesced)", async () => {
    const engine = new FakeExploringEngine();
    let release!: () => void;
    engine.loadBarrier = new Promise<void>((r) => {
      release = r;
    });

    const loadCmd: DirectorCommand = {
      type: "load",
      sha: SHA,
      decodeHz: 48_000,
    };
    const playCmd: DirectorCommand = {
      type: "playNarration",
      id: "narr-cmd-1",
      sha: SHA,
      meta: META,
      startAtMs: 0,
    };

    // Start prefetch (fire-and-forget inside apply); it hits the barrier.
    const prefetch = applyDirectorCommands([loadCmd], {
      engine: engine as never,
      resolveUri: () => "file:///tmp/a.m4a",
      resolveDurationMs: () => 2_000,
    });
    // Let the prefetch enter load() and wait on the barrier.
    await Promise.resolve();
    await Promise.resolve();
    expect(engine.loadWaiting).toBe(true);

    // playNarration joins the in-flight decode instead of starting a second one.
    const play = applyDirectorCommands([playCmd], {
      engine: engine as never,
      resolveUri: () => "file:///tmp/a.m4a",
      resolveDurationMs: () => 2_000,
    });

    release();
    await prefetch;
    await play;

    expect(engine.decodeStarts).toBe(1);
    expect(engine.playedNarration.length).toBe(1);
  });
});
