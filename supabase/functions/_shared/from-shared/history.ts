/**
 * ADR 0015 — pure helpers for earlier Contingency history in packs / pins.
 */

import { completionSatisfiesContingency } from "./contingency.ts";

export type HistoryRevisionRef = {
  revisionNo: number;
  contingencyRevisionNo: number;
  changeKind: "contingency" | "correction";
};

export type HistoryCompletionLike = {
  fragmentId: string;
  revisionNo: number;
  onSite: boolean;
};

/**
 * True when any on-site completion satisfies the fragment's **current**
 * Contingency epoch — unlocks every earlier Contingency telling wholesale.
 */
export function historyUnlockedForFragment(input: {
  fragmentId: string;
  currentContingencyRevisionNo: number;
  completions: readonly HistoryCompletionLike[];
}): boolean {
  return input.completions.some(
    (c) =>
      c.fragmentId === input.fragmentId &&
      c.onSite &&
      completionSatisfiesContingency(
        c.revisionNo,
        input.currentContingencyRevisionNo,
      ),
  );
}

/** Soft Wi‑Fi prefetch cap for unlocked history per grove (bytes). */
export const HISTORY_PREFETCH_SOFT_CAP_BYTES = 5_000_000;

/**
 * For each Contingency epoch earlier than `currentContingencyNo`, pick the
 * newest revision in that epoch (Contingency itself or its latest Correction).
 * Returns newest-earlier-first.
 */
export function collapseEarlierContingencyEpochs(
  revisions: readonly HistoryRevisionRef[],
  currentContingencyNo: number,
): HistoryRevisionRef[] {
  const contingencies = revisions
    .filter(
      (r) =>
        r.changeKind === "contingency" && r.revisionNo < currentContingencyNo,
    )
    .map((r) => r.revisionNo)
    .sort((a, b) => b - a);

  const out: HistoryRevisionRef[] = [];
  for (const epoch of contingencies) {
    const nextHigher =
      revisions
        .filter((r) => r.changeKind === "contingency" && r.revisionNo > epoch)
        .map((r) => r.revisionNo)
        .sort((a, b) => a - b)[0] ?? Number.POSITIVE_INFINITY;
    const inEpoch = revisions.filter(
      (r) => r.revisionNo >= epoch && r.revisionNo < nextHigher,
    );
    const newest = inEpoch.sort((a, b) => b.revisionNo - a.revisionNo)[0];
    if (newest) {
      out.push({
        revisionNo: newest.revisionNo,
        contingencyRevisionNo: epoch,
        changeKind: newest.changeKind,
      });
    }
  }
  return out;
}

/** Contingency nos in `previous` missing from `proposed` (HISTORY_REVISION_DROPPED). */
export function droppedHistoryContingencies(
  previous: readonly number[],
  proposed: readonly number[],
): number[] {
  const next = new Set(proposed);
  return [...new Set(previous)].filter((n) => !next.has(n)).sort((a, b) => a - b);
}

/** Contingency epoch nos carried in a pack fragment's earlierRevisions. */
export function earlierContingencyNosFromPackFragment(fragment: {
  earlierRevisions?: readonly { contingencyRevisionNo: number }[] | undefined;
}): number[] {
  const nos = (fragment.earlierRevisions ?? []).map((r) => r.contingencyRevisionNo);
  return [...new Set(nos)].sort((a, b) => a - b);
}

export type HistoryAssetCandidate = {
  revisionNo: number;
  sha: string;
  bytes: number;
};

export type GroveHistorySelection = {
  fragments: readonly {
    revisions: readonly HistoryRevisionRef[];
    currentContingencyNo: number;
    assets: readonly HistoryAssetCandidate[];
  }[];
  installerShas: ReadonlySet<string>;
};

/**
 * Narration assets that belong in story history: the tip of each earlier
 * Contingency epoch, one copy per sha, excluding anything the installer
 * already carries. Admin estimates and buildGrovePack both use this.
 */
export function historyAssetsForGrove<T extends HistoryAssetCandidate>(
  input: {
    fragments: readonly {
      revisions: readonly HistoryRevisionRef[];
      currentContingencyNo: number;
      assets: readonly T[];
    }[];
    installerShas: ReadonlySet<string>;
  },
): T[] {
  const installer = new Set(
    [...input.installerShas].map((sha) => sha.toLowerCase()),
  );
  const chosen = new Map<string, T>();
  for (const fragment of input.fragments) {
    const tips = new Set(
      collapseEarlierContingencyEpochs(
        fragment.revisions,
        fragment.currentContingencyNo,
      ).map((epoch) => epoch.revisionNo),
    );
    for (const asset of fragment.assets) {
      if (!tips.has(asset.revisionNo)) continue;
      const sha = asset.sha.toLowerCase();
      if (installer.has(sha) || chosen.has(sha)) continue;
      chosen.set(sha, asset);
    }
  }
  return [...chosen.values()].sort((a, b) => a.sha.localeCompare(b.sha));
}

/** Byte sum of {@link historyAssetsForGrove}. This is pack `historyBytesTotal`. */
export function historyBytesTotal(input: GroveHistorySelection): number {
  return historyAssetsForGrove(input).reduce((sum, asset) => sum + asset.bytes, 0);
}

/** Asset shas pinned by unlocked history (met card references). */
export function historyPinShas(
  earlier: readonly { versions: readonly { assetSha: string }[] }[],
): string[] {
  const set = new Set<string>();
  for (const rev of earlier) {
    for (const v of rev.versions) set.add(v.assetSha);
  }
  return [...set].sort();
}
