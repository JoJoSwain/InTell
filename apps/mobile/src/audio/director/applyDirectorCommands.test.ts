/**
 * RC7: per-command isolation — one failure must not block playNarration.
 * Decode: always pass context.sampleRate; rate + duration mismatch guards.
 */
import type { DirectorCommand, NowPlayingMeta } from "@intell/shared";
import { BUS_DEFAULT_DB } from "@intell/shared";
import { getAudioBreadcrumbs, clearAudioBreadcrumbs } from "../session/audioBreadcrumbs";
import { FakeExploringEngine } from "../../session/fakeExploringEngine";
import {
  applyDirectorCommands,
  clearLoopLensWarnState,
} from "./applyDirectorCommands";
import { exactBarSampleCount } from "@intell/shared";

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
    await applyDirectorCommands(commands, {
      engine: engine as never,
      resolveUri: () => "file:///tmp/a.m4a",
      resolveDurationMs: () => 2_000,
      onAssetFailed: (sha) => {
        assetFailed.push(sha);
      },
    });
    expect(engine.playedNarration.length).toBe(1);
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

  it("every load passes the context sampleRate", async () => {
    const engine = new FakeExploringEngine();
    engine.contextSampleRate = 48_000;
    await applyDirectorCommands(
      [
        { type: "load", sha: SHA, decodeHz: 24_000 },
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
      expect(call.sampleRate).toBe(48_000);
    }
  });

  it("duration mismatch invalidates and re-decodes at the context rate", async () => {
    const engine = new FakeExploringEngine();
    engine.contextSampleRate = 48_000;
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
    expect(engine.loadCalls.every((c) => c.sampleRate === 48_000)).toBe(true);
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

  it("rate mismatch invalidates and re-decodes at the context rate", async () => {
    const engine = new FakeExploringEngine();
    engine.contextSampleRate = 48_000;
    // First decode keeps the file rate (44.1 kHz) — the walk bug.
    engine.nextLoadBufferSampleRate = 44_100;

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
    expect(engine.loadCalls.every((c) => c.sampleRate === 48_000)).toBe(true);
    const crumbs = getAudioBreadcrumbs().map((c) => c.message);
    expect(
      crumbs.some((m) =>
        m.startsWith(`decode-rate-mismatch ${SHA.slice(0, 8)} buf=44100 ctx=48000`),
      ),
    ).toBe(true);
    expect(engine.getBufferSampleRate(SHA)).toBe(48_000);
    expect(engine.playedNarration.length).toBe(1);
  });
});

describe("applyDirectorCommands (M7 layers)", () => {
  beforeEach(() => {
    clearAudioBreadcrumbs();
  });

  it("applies crossfadeBed, surroundings oneshot, startLoopGroup, and chord", async () => {
    const engine = new FakeExploringEngine();
    engine.contextSampleRate = 48_000;
    const bedSha = "d".repeat(64);
    const oneshotSha = "e".repeat(64);
    const stemSha = "f".repeat(64);
    const chordSha = "1".repeat(64);
    const uris: Record<string, string> = {
      [bedSha]: "file:///tmp/bed.m4a",
      [oneshotSha]: "file:///tmp/accent.m4a",
      [stemSha]: "file:///tmp/stem.m4a",
      [chordSha]: "file:///tmp/chord.m4a",
    };

    await applyDirectorCommands(
      [
        {
          type: "crossfadeBed",
          id: "bed1",
          bus: "surroundings",
          fromId: null,
          toSha: bedSha,
          gainDb: 0,
          fadeMs: 500,
          loopStartMs: 0,
          loopEndMs: 4000,
        },
        {
          type: "playOneShot",
          id: "acc1",
          sha: oneshotSha,
          bus: "surroundings",
          gainDb: -6,
          pan: 0.2,
          rate: 1,
          whenSec: 0,
        },
        {
          type: "startLoopGroup",
          id: "music1",
          bus: "music",
          stems: [
            {
              sha: stemSha,
              gainDb: 0,
              loopStartMs: 0,
              loopEndMs: 8000,
            },
          ],
        },
        {
          type: "startChord",
          id: "chord-frag-1",
          sha: chordSha,
          gainDb: -12,
          p: 0.5,
          tier: "branch",
          distanceM: 40,
          fadeMs: 4000,
        },
      ],
      {
        engine: engine as never,
        resolveUri: (sha) => uris[sha] ?? null,
      },
    );

    expect(engine.bedCrossfades).toEqual([
      { toSha: bedSha, bus: "surroundings" },
    ]);
    expect(engine.oneshots.some((o) => o.bus === "surroundings")).toBe(true);
    expect(engine.loopStarts).toEqual([
      { bus: "music", stemCount: 1, id: "music1#1" },
    ]);
    expect(engine.chords).toEqual([
      { id: "chord-frag-1#1", sha: chordSha, logicalId: "chord-frag-1" },
    ]);
    expect(engine.loadCalls.every((c) => c.sampleRate === 48_000)).toBe(true);
    const crumbs = getAudioBreadcrumbs().map((c) => c.message);
    expect(
      crumbs.some((m) =>
        m.startsWith("chord start chord-fr sha=11111111 tier=branch"),
      ),
    ).toBe(true);
  });

  it("out-and-back within 4s chord fade: two incarnations, no cmd-fail", async () => {
    const engine = new FakeExploringEngine();
    engine.contextSampleRate = 48_000;
    const chordSha = "3".repeat(64);
    const logical = "chord:frag:dab44f1b";
    const deps = {
      engine: engine as never,
      resolveUri: () => "file:///tmp/chord.m4a",
    };

    await applyDirectorCommands(
      [
        {
          type: "startChord",
          id: logical,
          sha: chordSha,
          gainDb: -12,
          p: 0.8,
          tier: "root",
          distanceM: 10,
          fadeMs: 4000,
        },
      ],
      deps,
    );
    const firstId = engine.chords[0]!.id;
    expect(firstId).toBe(`${logical}#1`);

    // Step out: 4 s fade begins; instance stays fading.
    await applyDirectorCommands(
      [{ type: "stopChord", id: logical, fadeMs: 4000, whenSec: 10 }],
      deps,
    );
    expect(engine.stops[0]?.id).toBe(firstId);
    expect(engine.fadingInstances.has(firstId)).toBe(true);

    // Step back in within the fade — new incarnation must coexist.
    await applyDirectorCommands(
      [
        {
          type: "startChord",
          id: logical,
          sha: chordSha,
          gainDb: -6,
          p: 1,
          tier: "root",
          distanceM: 5,
          fadeMs: 4000,
          whenSec: 11,
        },
      ],
      deps,
    );
    expect(engine.chords.map((c) => c.id)).toEqual([
      `${logical}#1`,
      `${logical}#2`,
    ]);
    expect(engine.cmdFails).toEqual([]);
    expect(engine.liveInstances.has(`${logical}#2`)).toBe(true);
    expect(engine.fadingInstances.has(firstId)).toBe(true);

    engine.releaseFading(firstId);
    expect(engine.cmdFails).toEqual([]);
  });

  it("remount during scheduled breath fade-out: loop incarnations, no cmd-fail", async () => {
    const engine = new FakeExploringEngine();
    engine.contextSampleRate = 48_000;
    const stemSha = "4".repeat(64);
    const logical = "music:cccccccc-dddd-4eee-8fff-000000000830";
    const deps = {
      engine: engine as never,
      resolveUri: () => "file:///tmp/stem.m4a",
    };
    const stem = {
      sha: stemSha,
      gainDb: 0,
      loopStartMs: 0,
      loopEndMs: 8000,
    };

    let voices = new Map();
    voices = await applyDirectorCommands(
      [
        {
          type: "startLoopGroup",
          id: logical,
          bus: "music",
          stems: [stem],
        },
      ],
      deps,
      voices,
    );
    const firstGroup = voices.get(logical) as { id: string; stemCount: number };
    expect(firstGroup.id).toBe(`${logical}#1`);

    // Same batch as director breath emit: scheduled stop of #1 + start of #2.
    voices = await applyDirectorCommands(
      [
        { type: "stop", id: logical, fadeMs: 0, whenSec: 6 },
        {
          type: "startLoopGroup",
          id: logical,
          bus: "music",
          stems: [stem],
          whenSec: 8,
          fadeInMs: 6000,
        },
      ],
      deps,
      voices,
    );
    expect(engine.loopStarts.map((l) => l.id)).toEqual([
      `${logical}#1`,
      `${logical}#2`,
    ]);
    expect(engine.stops[0]?.id).toBe(`${logical}#1`);
    expect(engine.cmdFails).toEqual([]);
    expect(voices.get(logical)?.id).toBe(`${logical}#2`);
    expect(engine.fadingInstances.has(`${logical}#1`)).toBe(true);
    expect(engine.liveInstances.has(`${logical}#2`)).toBe(true);
  });

  it("breadcrumbs long beds above 120s", async () => {
    const engine = new FakeExploringEngine();
    engine.contextSampleRate = 48_000;
    engine.defaultLoadDurationMs = 130_000;
    const bedSha = "2".repeat(64);
    await applyDirectorCommands(
      [
        {
          type: "crossfadeBed",
          id: "bed-long",
          bus: "surroundings",
          fromId: null,
          toSha: bedSha,
          gainDb: 0,
          fadeMs: 100,
          loopStartMs: 0,
          loopEndMs: 130_000,
        },
      ],
      {
        engine: engine as never,
        resolveUri: () => "file:///tmp/long.m4a",
      },
    );
    const crumbs = getAudioBreadcrumbs().map((c) => c.message);
    expect(crumbs.some((m) => m.startsWith(`long-bed ${bedSha.slice(0, 8)}`))).toBe(
      true,
    );
  });

  it("refuses decode when context sampleRate is unavailable (C1)", async () => {
    const engine = new FakeExploringEngine();
    engine.getContextSampleRate = () => undefined as unknown as number;
    await expect(
      applyDirectorCommands(
        [
          {
            type: "playNarration",
            id: "n",
            sha: SHA,
            meta: META,
          },
        ],
        {
          engine: engine as never,
          resolveUri: () => "file:///tmp/a.m4a",
        },
      ),
    ).resolves.toBeInstanceOf(Map);
    const crumbs = getAudioBreadcrumbs().map((c) => c.message);
    expect(
      crumbs.some((m) => m.includes("decode-skip-no-context-rate")),
    ).toBe(true);
  });
});

describe("applyDirectorCommands (WALK-HOME-FIXES-2 review)", () => {
  beforeEach(() => {
    clearAudioBreadcrumbs();
  });

  it("pads only music-loop loads — narration stays untouched", async () => {
    const engine = new FakeExploringEngine();
    engine.contextSampleRate = 48_000;
    const narrSha = "a".repeat(64);
    const stemSha = "b".repeat(64);
    const bedSha = "c".repeat(64);

    await applyDirectorCommands(
      [
        {
          type: "playNarration",
          id: "n",
          sha: narrSha,
          meta: META,
        },
        {
          type: "crossfadeBed",
          id: "bed",
          bus: "surroundings",
          fromId: null,
          toSha: bedSha,
          gainDb: 0,
          fadeMs: 100,
          loopStartMs: 0,
          loopEndMs: 4000,
        },
        {
          type: "startLoopGroup",
          id: "music1",
          bus: "music",
          stems: [
            {
              sha: stemSha,
              gainDb: 0,
              loopStartMs: 0,
              loopEndMs: 8000,
            },
          ],
          whenSec: 1,
        },
      ],
      {
        engine: engine as never,
        resolveUri: () => "file:///tmp/x.m4a",
        tempoBpm: 66,
        meterBeats: 4,
      },
    );

    expect(engine.padCalls.map((c) => c.sha)).toEqual([stemSha]);
  });

  it("reports actual start when load delay slips past whenSec", async () => {
    const engine = new FakeExploringEngine();
    engine.contextSampleRate = 48_000;
    engine.audioSec = 10;
    let release!: () => void;
    engine.loadBarrier = new Promise<void>((r) => {
      release = r;
    });
    const stemSha = "d".repeat(64);
    const started: number[] = [];

    const applyP = applyDirectorCommands(
      [
        {
          type: "startLoopGroup",
          id: "music-delay",
          bus: "music",
          stems: [
            {
              sha: stemSha,
              gainDb: 0,
              loopStartMs: 0,
              loopEndMs: 8000,
            },
          ],
          whenSec: 10.3,
        },
      ],
      {
        engine: engine as never,
        resolveUri: () => "file:///tmp/stem.m4a",
        tempoBpm: 66,
        meterBeats: 4,
        musicLoopAnchorSec: 10.3,
        onMusicLoopStarted: (sec) => {
          started.push(sec);
        },
      },
    );

    // Simulate ~500 ms decode: clock advances past the scheduled whenSec.
    await Promise.resolve();
    expect(engine.loadWaiting).toBe(true);
    engine.audioSec = 10.8;
    release();
    await applyP;

    expect(started).toEqual([10.8]);
  });

  it("bumps a late startChord/stopChord pair to the next bar", async () => {
    const engine = new FakeExploringEngine();
    engine.contextSampleRate = 48_000;
    // 60 BPM 4/4 → 4 s/bar. Anchor at 0; scheduled bar at 4.0; now 4.02.
    engine.audioSec = 4.02;
    const chordSha = "e".repeat(64);
    const whenSecs: number[] = [];
    const origStart = engine.startChord.bind(engine);
    engine.startChord = ((h, p) => {
      if (p.whenSec != null) whenSecs.push(p.whenSec);
      return origStart(h, p);
    }) as typeof engine.startChord;
    const stopWhens: number[] = [];
    const origStop = engine.stopChord.bind(engine);
    engine.stopChord = ((id, fadeMs, whenSec) => {
      if (whenSec != null) stopWhens.push(whenSec);
      return origStop(id, fadeMs, whenSec);
    }) as typeof engine.stopChord;

    await applyDirectorCommands(
      [
        {
          type: "startChord",
          id: "chord-new",
          sha: chordSha,
          gainDb: -12,
          p: 0.5,
          tier: "root",
          distanceM: 10,
          fadeMs: 4000,
          whenSec: 4.0,
        },
        {
          type: "stopChord",
          id: "chord-old",
          fadeMs: 4000,
          whenSec: 4.0,
        },
      ],
      {
        engine: engine as never,
        resolveUri: () => "file:///tmp/chord.m4a",
        tempoBpm: 60,
        meterBeats: 4,
        musicLoopAnchorSec: 0,
      },
    );

    expect(whenSecs).toEqual([8]);
    expect(stopWhens).toEqual([8]);
    const crumbs = getAudioBreadcrumbs().map((c) => c.message);
    expect(crumbs.some((m) => m.includes("phase=0.00"))).toBe(true);
  });

  it("emits loop lens crumb from exact buffer lengths (whole bars)", async () => {
    clearLoopLensWarnState();
    const engine = new FakeExploringEngine();
    engine.contextSampleRate = 48_000;
    const tempoBpm = 66;
    const meterBeats = 4;
    const samples = exactBarSampleCount({
      bars: 8,
      tempoBpm,
      meterBeats,
      sampleRate: 48_000,
    })!;
    const a = "a".repeat(64);
    const b = "b".repeat(64);
    engine.lengthSamplesBySha.set(a, samples);
    engine.lengthSamplesBySha.set(b, samples);
    engine.defaultLoadDurationMs = (samples / 48_000) * 1000;

    await applyDirectorCommands(
      [
        {
          type: "startLoopGroup",
          id: "music:cccccccc-dddd-4eee-8fff-000000000830",
          bus: "music",
          stems: [
            { sha: a, gainDb: 0, loopStartMs: 0, loopEndMs: 29_091 },
            { sha: b, gainDb: 0, loopStartMs: 0, loopEndMs: 29_091 },
          ],
        },
      ],
      {
        engine: engine as never,
        resolveUri: () => "file:///tmp/stem.m4a",
        tempoBpm,
        meterBeats,
      },
    );

    const crumbs = getAudioBreadcrumbs().map((c) => c.message);
    expect(
      crumbs.some(
        (m) =>
          m ===
          `loop lens group=music:cc samples=${samples},${samples} bars=8 padded=no`,
      ),
    ).toBe(true);
    expect(crumbs.some((m) => m.startsWith("loop lens warn"))).toBe(false);
  });

  it("warns once when loop lens sample counts differ", async () => {
    clearLoopLensWarnState();
    const engine = new FakeExploringEngine();
    engine.contextSampleRate = 48_000;
    const a = "c".repeat(64);
    const b = "d".repeat(64);
    engine.lengthSamplesBySha.set(a, 100_000);
    engine.lengthSamplesBySha.set(b, 100_100);
    const groupId = "music:aaaaaaaa-bbbb-4ccc-8ddd-000000000001";

    const deps = {
      engine: engine as never,
      resolveUri: () => "file:///tmp/stem.m4a",
      tempoBpm: 66,
      meterBeats: 4,
    };
    const cmd: DirectorCommand = {
      type: "startLoopGroup",
      id: groupId,
      bus: "music",
      stems: [
        { sha: a, gainDb: 0, loopStartMs: 0, loopEndMs: 2000 },
        { sha: b, gainDb: 0, loopStartMs: 0, loopEndMs: 2000 },
      ],
    };

    await applyDirectorCommands([cmd], deps);
    await applyDirectorCommands([cmd], deps);

    const warns = getAudioBreadcrumbs()
      .map((c) => c.message)
      .filter((m) => m.startsWith("loop lens warn"));
    expect(warns).toEqual([
      "loop lens warn group=music:aa reason=mismatch",
    ]);
    expect(
      getAudioBreadcrumbs().some((c) =>
        c.message.includes("samples=100000,100100"),
      ),
    ).toBe(true);
  });

  it("chord crumbs carry sha8 so a shared id prefix does not hide the switch", async () => {
    const engine = new FakeExploringEngine();
    engine.contextSampleRate = 48_000;
    const shaA = `${"a".repeat(8)}${"1".repeat(56)}`;
    const shaB = `${"b".repeat(8)}${"2".repeat(56)}`;
    const idA = `chord:cccccccc-dddd-4eee-8fff-000000000803:${shaA.slice(0, 8)}`;
    const idB = `chord:cccccccc-dddd-4eee-8fff-000000000804:${shaB.slice(0, 8)}`;
    const deps = {
      engine: engine as never,
      resolveUri: () => "file:///tmp/chord.m4a",
      tempoBpm: 66,
      meterBeats: 4,
      musicLoopAnchorSec: 5.39,
    };

    await applyDirectorCommands(
      [
        {
          type: "startChord",
          id: idA,
          sha: shaA,
          gainDb: -6,
          p: 1,
          tier: "branch",
          distanceM: 8,
          fadeMs: 3636,
          whenSec: 10,
        },
      ],
      deps,
    );
    await applyDirectorCommands(
      [
        {
          type: "startChord",
          id: idB,
          sha: shaB,
          gainDb: -6,
          p: 1,
          tier: "leaf",
          distanceM: 8,
          fadeMs: 3636,
          whenSec: 20,
        },
        { type: "stopChord", id: idA, fadeMs: 3636, whenSec: 20 },
      ],
      deps,
    );

    expect(engine.liveInstances.has(`${idB}#1`)).toBe(true);
    expect(engine.fadingInstances.has(`${idA}#1`)).toBe(true);
    const crumbs = getAudioBreadcrumbs().map((c) => c.message);
    expect(crumbs.some((m) => m.includes("sha=aaaaaaaa"))).toBe(true);
    expect(crumbs.some((m) => m.includes("sha=bbbbbbbb"))).toBe(true);
    expect(crumbs.some((m) => m.startsWith("chord stop") && m.includes("sha=aaaaaaaa"))).toBe(
      true,
    );
  });
});
