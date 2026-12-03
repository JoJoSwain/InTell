/**
 * Zustand exploring session UI + machine state (TECH_SPEC §3.1).
 */
import { create } from "zustand";
import {
  initialSessionState,
  type SessionState,
  type StoryState,
} from "@intell/shared";
import type { AfterglowUi, PlayRequest, TeaserUi } from "./applySessionEffects";

export type OverlayModel = {
  title: string;
  tier: "root" | "branch" | "leaf";
  progress: number;
  paused: boolean;
  fragmentId: string;
  /** Focus-denied hint (M6 F2); shown while paused. */
  busyHint?: string;
  /** Transient: paused or outside the fragment circle mid-story (ADR 0014). */
  leavingEarlyHint?: string;
} | null;

/** Why progressVersion last advanced (WALK-HOME-FIXES-3). */
export type ProgressReason =
  | "completion"
  | "resume"
  | "window"
  | "pack"
  | "reset";

const REASON_PRIORITY: Record<ProgressReason, number> = {
  completion: 5,
  reset: 4,
  pack: 3,
  window: 2,
  resume: 1,
};

let pendingProgressReason: ProgressReason | null = null;
let progressBumpScheduled = false;

type SessionStoreState = {
  session: SessionState;
  story: StoryState | null;
  overlay: OverlayModel;
  teaser: TeaserUi | null;
  afterglow: AfterglowUi | null;
  unlockBanner: boolean;
  playRequest: PlayRequest | null;
  locationMode: "idle" | "foreground" | "balanced" | "high";
  analyticsCount: number;
  /** Bumps when map/Chronicles should re-read SQLite progress or packs. */
  progressVersion: number;
  progressReason: ProgressReason | null;
  setSession: (session: SessionState, story: StoryState | null) => void;
  setOverlay: (overlay: OverlayModel) => void;
  setTeaser: (teaser: TeaserUi | null) => void;
  setAfterglow: (afterglow: AfterglowUi | null) => void;
  setUnlockBanner: (show: boolean) => void;
  setPlayRequest: (play: PlayRequest | null) => void;
  setLocationMode: (mode: SessionStoreState["locationMode"]) => void;
  bumpAnalytics: () => void;
  /**
   * Coalesce to one increment per microtask. Priority:
   * completion > reset > pack > window > resume.
   */
  bumpProgressVersion: (reason: ProgressReason) => void;
  resetUi: () => void;
};

export const useSessionStore = create<SessionStoreState>((set) => ({
  session: initialSessionState(),
  story: null,
  overlay: null,
  teaser: null,
  afterglow: null,
  unlockBanner: false,
  playRequest: null,
  locationMode: "idle",
  analyticsCount: 0,
  progressVersion: 0,
  progressReason: null,
  setSession: (session, story) => set({ session, story }),
  setOverlay: (overlay) => set({ overlay }),
  setTeaser: (teaser) => set({ teaser }),
  setAfterglow: (afterglow) => set({ afterglow }),
  setUnlockBanner: (unlockBanner) => set({ unlockBanner }),
  setPlayRequest: (playRequest) => set({ playRequest }),
  setLocationMode: (locationMode) => set({ locationMode }),
  bumpAnalytics: () => set((s) => ({ analyticsCount: s.analyticsCount + 1 })),
  bumpProgressVersion: (reason) => {
    if (
      pendingProgressReason == null ||
      REASON_PRIORITY[reason] > REASON_PRIORITY[pendingProgressReason]
    ) {
      pendingProgressReason = reason;
    }
    if (progressBumpScheduled) return;
    progressBumpScheduled = true;
    queueMicrotask(() => {
      progressBumpScheduled = false;
      const merged = pendingProgressReason;
      pendingProgressReason = null;
      if (merged == null) return;
      set((s) => ({
        progressVersion: s.progressVersion + 1,
        progressReason: merged,
      }));
    });
  },
  resetUi: () =>
    set({
      overlay: null,
      teaser: null,
      afterglow: null,
      unlockBanner: false,
      playRequest: null,
    }),
}));

/** Tests: clear coalescing state between cases. */
export function resetProgressBumpForTests(): void {
  pendingProgressReason = null;
  progressBumpScheduled = false;
  useSessionStore.setState({ progressVersion: 0, progressReason: null });
}
