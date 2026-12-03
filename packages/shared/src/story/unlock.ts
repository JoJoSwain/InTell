import { completionSatisfiesContingency } from "./contingency";
import type { TimeWindow } from "../time/timeWindow";

/**
 * Story unlock, marker state, and Chronicle replay (DATA_MODEL §14, ADR 0004 / 0014).
 * Device rows are plain objects. This module does not read storage.
 */

export type CompletionRow = {
  fragmentId: string;
  revisionNo: number;
  timeWindow: TimeWindow;
  onSite: boolean;
};

export type UnlockRow = { fragmentId: string };

/** Sticky map reveal (ADR 0014); mirror of unlocks — once written, never deleted. */
export type RevealRow = { fragmentId: string };

export type VersionRef = {
  lang: string;
  timeWindow: TimeWindow;
};

export type FragmentInput = {
  id: string;
  groveId: string;
  tier: "root" | "branch" | "leaf";
  visibility: "standard" | "physical";
  retired: boolean;
  lat: number;
  lng: number;
  /** Metres. Physical fragments omit it. */
  radiusM?: number;
  /** AND of OR groups. Empty means unlocked from the start. */
  requires: string[][];
  threadIds: string[];
  /** Current revision's contingency epoch. */
  contingencyRevisionNo: number;
  versions: VersionRef[];
};

export type ExternalPrerequisite = {
  fragmentId: string;
  groveId: string;
  contingencyRevisionNo: number;
};

export type PulseKind = "tier" | "changed" | "none";

export type MarkerState = {
  opacity: 1 | 0.35 | 0;
  playableNow: boolean;
  /** Only a playable-now marker pulses. A changed fragment out of window is "none". */
  pulse: PulseKind;
  hidden: boolean;
};

/**
 * Version for this window: device language, then `en`, then any version
 * for the window (same order as `pickL10n`).
 */
export function pickVersion(
  versions: readonly VersionRef[],
  window: TimeWindow,
  lang: string,
): VersionRef | undefined {
  const forWindow = versions.filter((version) => version.timeWindow === window);
  return (
    forWindow.find((version) => version.lang === lang) ??
    forWindow.find((version) => version.lang === "en") ??
    forWindow[0]
  );
}

function epochFor(
  memberId: string,
  fragments: readonly FragmentInput[],
  external: readonly ExternalPrerequisite[],
): number | undefined {
  const loaded = fragments.find((fragment) => fragment.id === memberId);
  if (loaded) return loaded.contingencyRevisionNo;
  return external.find((row) => row.fragmentId === memberId)?.contingencyRevisionNo;
}

/**
 * Prerequisite satisfaction for unlock / reveal chains.
 * Either Day or Night counts; on-site only (ADR 0014).
 * An unknown member is never satisfied.
 */
export function memberSatisfied(
  memberId: string,
  fragments: readonly FragmentInput[],
  external: readonly ExternalPrerequisite[],
  completions: readonly CompletionRow[],
): boolean {
  const epoch = epochFor(memberId, fragments, external);
  if (epoch === undefined) return false;
  return completions.some(
    (row) =>
      row.fragmentId === memberId &&
      row.onSite &&
      completionSatisfiesContingency(row.revisionNo, epoch),
  );
}

function groupsSatisfied(
  fragment: FragmentInput,
  fragments: readonly FragmentInput[],
  external: readonly ExternalPrerequisite[],
  completions: readonly CompletionRow[],
): boolean {
  return fragment.requires.every((group) =>
    group.some((memberId) =>
      memberSatisfied(memberId, fragments, external, completions),
    ),
  );
}

export function isUnlocked(
  fragment: FragmentInput,
  fragments: readonly FragmentInput[],
  external: readonly ExternalPrerequisite[],
  completions: readonly CompletionRow[],
  unlocks: readonly UnlockRow[],
): { unlocked: boolean; shouldWriteUnlock: boolean } {
  if (unlocks.some((row) => row.fragmentId === fragment.id)) {
    return { unlocked: true, shouldWriteUnlock: false };
  }
  if (groupsSatisfied(fragment, fragments, external, completions)) {
    return { unlocked: true, shouldWriteUnlock: true };
  }
  return { unlocked: false, shouldWriteUnlock: false };
}

/** Session unlock set for director world visibility (SOUND-V2). */
export function unlockedFragmentIds(
  fragments: readonly FragmentInput[],
  external: readonly ExternalPrerequisite[],
  completions: readonly CompletionRow[],
  unlocks: readonly UnlockRow[],
): Set<string> {
  const set = new Set<string>();
  for (const fragment of fragments) {
    if (
      isUnlocked(fragment, fragments, external, completions, unlocks).unlocked
    ) {
      set.add(fragment.id);
    }
  }
  return set;
}

/**
 * Live progressive reveal (ADR 0010): roots always; others when any prerequisite
 * story has been completed on site. Unlock still requires all prerequisite groups.
 * Prefer {@link effectiveRevealedIds} for map / session / Chronicles (sticky).
 */
export function isRevealed(
  fragment: FragmentInput,
  fragments: readonly FragmentInput[],
  external: readonly ExternalPrerequisite[],
  completions: readonly CompletionRow[],
): boolean {
  if (fragment.requires.length === 0) return true;
  return fragment.requires.some((group) =>
    group.some((memberId) =>
      memberSatisfied(memberId, fragments, external, completions),
    ),
  );
}

/** Live-only reveal set (tests / derivation). Map callers use effectiveRevealedIds. */
export function revealedFragmentIds(
  fragments: readonly FragmentInput[],
  external: readonly ExternalPrerequisite[],
  completions: readonly CompletionRow[],
): Set<string> {
  const set = new Set<string>();
  for (const fragment of fragments) {
    if (isRevealed(fragment, fragments, external, completions)) {
      set.add(fragment.id);
    }
  }
  return set;
}

/**
 * Sticky reveal union (ADR 0014): stored ∪ unlocked ∪ live isRevealed.
 * Pure — callers load SQLite rows and pass them in.
 */
export function effectiveRevealedIds(input: {
  fragments: readonly FragmentInput[];
  external: readonly ExternalPrerequisite[];
  completions: readonly CompletionRow[];
  unlocks: readonly UnlockRow[];
  storedReveals: readonly RevealRow[];
}): Set<string> {
  const set = new Set<string>();
  for (const row of input.storedReveals) {
    set.add(row.fragmentId);
  }
  for (const fragment of input.fragments) {
    if (set.has(fragment.id)) continue;
    const unlocked = isUnlocked(
      fragment,
      input.fragments,
      input.external,
      input.completions,
      input.unlocks,
    ).unlocked;
    if (
      unlocked ||
      isRevealed(fragment, input.fragments, input.external, input.completions)
    ) {
      set.add(fragment.id);
    }
  }
  return set;
}

/** Fragment ids whose reveal row should be written, in input order. */
export function revealsToWrite(
  fragments: readonly FragmentInput[],
  external: readonly ExternalPrerequisite[],
  completions: readonly CompletionRow[],
  unlocks: readonly UnlockRow[],
  storedReveals: readonly RevealRow[],
): string[] {
  const stored = new Set(storedReveals.map((row) => row.fragmentId));
  const effective = effectiveRevealedIds({
    fragments,
    external,
    completions,
    unlocks,
    storedReveals,
  });
  return fragments
    .filter((fragment) => effective.has(fragment.id) && !stored.has(fragment.id))
    .map((fragment) => fragment.id);
}

/** Fragment ids whose unlock row should be written, in input order. */
export function unlocksToWrite(
  fragments: readonly FragmentInput[],
  external: readonly ExternalPrerequisite[],
  completions: readonly CompletionRow[],
  unlocks: readonly UnlockRow[],
): string[] {
  return fragments
    .filter(
      (fragment) =>
        isUnlocked(fragment, fragments, external, completions, unlocks)
          .shouldWriteUnlock,
    )
    .map((fragment) => fragment.id);
}

/** Any-window Contingency completion (chord “heard”, unlock epoch). */
export function completedEpoch(
  fragment: FragmentInput,
  completions: readonly CompletionRow[],
): boolean {
  return completions.some(
    (row) =>
      row.fragmentId === fragment.id &&
      completionSatisfiesContingency(row.revisionNo, fragment.contingencyRevisionNo),
  );
}

/**
 * On-site Contingency completion for one Day/Night window (ADR 0014 first listen).
 */
export function completedEpochForWindow(
  fragment: FragmentInput,
  completions: readonly CompletionRow[],
  timeWindow: TimeWindow,
): boolean {
  return completions.some(
    (row) =>
      row.fragmentId === fragment.id &&
      row.onSite &&
      row.timeWindow === timeWindow &&
      completionSatisfiesContingency(row.revisionNo, fragment.contingencyRevisionNo),
  );
}

export function heardOlderEpoch(
  fragment: FragmentInput,
  completions: readonly CompletionRow[],
): boolean {
  return completions.some(
    (row) =>
      row.fragmentId === fragment.id &&
      !completionSatisfiesContingency(row.revisionNo, fragment.contingencyRevisionNo),
  );
}

export function markerState(input: {
  fragment: FragmentInput;
  fragments: readonly FragmentInput[];
  external: readonly ExternalPrerequisite[];
  completions: readonly CompletionRow[];
  unlocks: readonly UnlockRow[];
  timeWindow: TimeWindow;
  lang: string;
}): MarkerState {
  const { fragment } = input;
  if (fragment.retired) {
    return { opacity: 0, playableNow: false, pulse: "none", hidden: true };
  }

  const hasVersion =
    pickVersion(fragment.versions, input.timeWindow, input.lang) !== undefined;
  const unlocked = isUnlocked(
    fragment,
    input.fragments,
    input.external,
    input.completions,
    input.unlocks,
  ).unlocked;
  const done = completedEpochForWindow(
    fragment,
    input.completions,
    input.timeWindow,
  );
  const changed = heardOlderEpoch(fragment, input.completions) && !done;
  const playableNow = unlocked && hasVersion && !done;
  const opacity: 1 | 0.35 = unlocked && hasVersion ? 1 : 0.35;
  const pulse: PulseKind = !playableNow ? "none" : changed ? "changed" : "tier";

  return { opacity, playableNow, pulse, hidden: false };
}

/**
 * Unlocked, has a version for the window, and not completed on site for that
 * window's Contingency epoch. Used by the session queue and play paths.
 */
export function isPlayableNow(
  fragment: FragmentInput,
  fragments: readonly FragmentInput[],
  external: readonly ExternalPrerequisite[],
  completions: readonly CompletionRow[],
  unlocks: readonly UnlockRow[],
  timeWindow: TimeWindow,
  lang: string,
): boolean {
  return markerState({
    fragment,
    fragments,
    external,
    completions,
    unlocks,
    timeWindow,
    lang,
  }).playableNow;
}

/** On-site completion of this window at or after the current contingency epoch. */
export function chronicleReplay(
  fragment: FragmentInput,
  completions: readonly CompletionRow[],
  window: TimeWindow,
): boolean {
  return completions.some(
    (row) =>
      row.fragmentId === fragment.id &&
      row.onSite &&
      row.timeWindow === window &&
      completionSatisfiesContingency(row.revisionNo, fragment.contingencyRevisionNo),
  );
}
