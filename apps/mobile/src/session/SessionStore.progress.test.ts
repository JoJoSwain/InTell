/**
 * WALK-HOME-FIXES-3 — coalesced progressVersion bumps.
 */
import {
  resetProgressBumpForTests,
  useSessionStore,
  type ProgressReason,
} from "./SessionStore";

async function flushMicrotasks(): Promise<void> {
  await Promise.resolve();
  await Promise.resolve();
  await Promise.resolve();
}

describe("SessionStore progressVersion", () => {
  beforeEach(() => {
    resetProgressBumpForTests();
  });

  it("coalesces many bumps in one microtask to a single increment", async () => {
    const before = useSessionStore.getState().progressVersion;
    useSessionStore.getState().bumpProgressVersion("resume");
    useSessionStore.getState().bumpProgressVersion("window");
    useSessionStore.getState().bumpProgressVersion("completion");
    useSessionStore.getState().bumpProgressVersion("pack");
    expect(useSessionStore.getState().progressVersion).toBe(before);
    await flushMicrotasks();
    expect(useSessionStore.getState().progressVersion).toBe(before + 1);
    expect(useSessionStore.getState().progressReason).toBe("completion");
  });

  it("prefers reset over pack when both fire in one tick", async () => {
    useSessionStore.getState().bumpProgressVersion("pack");
    useSessionStore.getState().bumpProgressVersion("reset");
    await flushMicrotasks();
    expect(useSessionStore.getState().progressReason).toBe("reset");
  });

  it("keeps the higher-priority reason already pending", async () => {
    const reasons: ProgressReason[] = ["completion", "resume"];
    for (const r of reasons) useSessionStore.getState().bumpProgressVersion(r);
    await flushMicrotasks();
    expect(useSessionStore.getState().progressReason).toBe("completion");
  });
});
