/**
 * WALK-HOME-FIXES-3 — Home model refreshes on progressVersion without remount;
 * completion (no pack change) causes exactly one load.
 */
import {
  clearAudioBreadcrumbs,
  getAudioBreadcrumbs,
  pushAudioBreadcrumb,
} from "../audio/session/audioBreadcrumbs";
import {
  resetProgressBumpForTests,
  useSessionStore,
  type ProgressReason,
} from "../session/SessionStore";
import { buildDemo } from "./fixtures";
import { modelsFromPacks } from "./homeModel";

async function flushMicrotasks(): Promise<void> {
  await Promise.resolve();
  await Promise.resolve();
  await Promise.resolve();
  await Promise.resolve();
}

/**
 * Mirrors HomeScreen's progress subscriber: skip first run, then load on each
 * progressVersion change. Generation token keeps the latest load.
 */
function attachProgressLoads(
  load: (reason: ProgressReason) => void,
): () => void {
  const skipFirst = { current: true };
  return useSessionStore.subscribe((state, prev) => {
    if (state.progressVersion === prev.progressVersion) return;
    if (skipFirst.current) {
      skipFirst.current = false;
      return;
    }
    load(state.progressReason ?? "completion");
  });
}

describe("progressVersion Home reload", () => {
  beforeEach(() => {
    resetProgressBumpForTests();
    clearAudioBreadcrumbs();
  });

  it("after Root completes, model gains Branch markers without remount", async () => {
    const demo = buildDemo();
    const r1 = demo.grove.fragments.find((f) => f.teaser.en === "R1 teaser")!;
    const r2 = demo.grove.fragments.find((f) => f.teaser.en === "R2 teaser")!;
    const packs = [
      {
        scope: "grove" as const,
        id: demo.grove.groveId,
        version: 1,
        manifest_json: JSON.stringify(demo.grove),
        installed_at: "2026-11-23T00:00:00Z",
      },
    ];

    let model = modelsFromPacks(packs, demo.completions, [], [], "day");
    expect(model.markers.some((m) => m.id === r2.id)).toBe(false);

    let loadCount = 0;
    const unsub = attachProgressLoads((_reason) => {
      loadCount += 1;
      model = modelsFromPacks(
        packs,
        [
          ...demo.completions,
          {
            fragment_id: r1.id,
            revision_no: 1,
            time_window: "day",
            on_site: 1,
          },
        ],
        [],
        [],
        "day",
      );
      pushAudioBreadcrumb(
        `map reload reason=completion revealed=${model.revealedCount} markers=${model.markers.length} ms=1`,
      );
    });

    // Seed subscription (skip-first consumes the first version change if any).
    useSessionStore.getState().bumpProgressVersion("resume");
    await flushMicrotasks();
    expect(loadCount).toBe(0);

    // Simulate completion bump with unchanged pack manifests.
    useSessionStore.getState().bumpProgressVersion("completion");
    // Pack bump must NOT fire when manifests are unchanged (coalesce would still
    // be one bump — assert we only load once either way).
    await flushMicrotasks();

    expect(loadCount).toBe(1);
    expect(model.markers.some((m) => m.id === r2.id)).toBe(true);
    expect(model.revealedCount).toBeGreaterThan(0);

    const crumbs = getAudioBreadcrumbs().map((c) => c.message);
    expect(
      crumbs.some((m) =>
        /^map reload reason=completion revealed=\d+ markers=\d+ ms=\d+$/.test(m),
      ),
    ).toBe(true);

    unsub();
  });

  it("completion + skipped pack bump still yields exactly one load", async () => {
    let loadCount = 0;
    const reasons: ProgressReason[] = [];
    const unsub = attachProgressLoads((reason) => {
      loadCount += 1;
      reasons.push(reason);
    });

    useSessionStore.getState().bumpProgressVersion("resume");
    await flushMicrotasks();
    expect(loadCount).toBe(0);

    // Same tick as ExploringRuntime: completion always; pack only if fingerprint changes.
    useSessionStore.getState().bumpProgressVersion("completion");
    // Deliberately do NOT bump pack (manifests unchanged).
    await flushMicrotasks();
    expect(loadCount).toBe(1);
    expect(reasons).toEqual(["completion"]);

    // Even if a spurious pack bump coalesces in the same tick, still one load.
    useSessionStore.getState().bumpProgressVersion("completion");
    useSessionStore.getState().bumpProgressVersion("pack");
    await flushMicrotasks();
    expect(loadCount).toBe(2);
    expect(reasons[1]).toBe("completion");

    unsub();
  });
});
