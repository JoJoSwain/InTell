/**
 * ADR 0015 Prior Tellings — pure model builders (epoch × time window rows).
 */
import {
  historyPinShas,
  historyUnlockedForFragment,
  pickL10n,
  type GrovePack,
} from "@intell/shared";

export type HistoryFetchState = "ready" | "downloading" | "offline" | "missing";

/** One row = one prior Contingency epoch × one time window. */
export type PriorTellingRow = {
  kind: "priorTelling";
  fragmentId: string;
  groveId: string;
  contingencyRevisionNo: number;
  timeWindow: "day" | "night";
  title: string;
  assetSha: string;
  fetchState: HistoryFetchState;
  markFilled: true;
};

export type PriorTellingCompletion = {
  fragment_id: string;
  revision_no: number;
  on_site: number;
};

type EarlierVersion = {
  lang: string;
  timeWindow: "day" | "night";
  title: Record<string, string>;
  assetSha: string;
};

type EarlierRevision = {
  revisionNo: number;
  contingencyRevisionNo: number;
  retired: boolean;
  versions: EarlierVersion[];
};

function currentContingencyNo(
  grove: GrovePack,
  fragmentId: string,
): number | null {
  const revision = grove.revisions
    .filter((r) => r.fragmentId === fragmentId)
    .sort((a, b) => b.revisionNo - a.revisionNo)[0];
  return revision?.contingencyRevisionNo ?? null;
}

function primaryFragmentIdsForCharacter(
  characterId: string,
  groves: readonly GrovePack[],
  regionHistoryFragmentIds: readonly string[] | undefined,
): Set<string> {
  const ids = new Set<string>(regionHistoryFragmentIds ?? []);
  for (const g of groves) {
    for (const frag of g.fragments) {
      if (frag.characters.some((c) => c.characterId === characterId && c.isPrimary)) {
        ids.add(frag.id);
      }
    }
  }
  return ids;
}

function resolveFetchState(
  sha: string,
  assetUriBySha: ReadonlyMap<string, string>,
  fetchStateBySha?: ReadonlyMap<string, HistoryFetchState>,
): HistoryFetchState {
  const override = fetchStateBySha?.get(sha);
  if (override) return override;
  if (assetUriBySha.has(sha)) return "ready";
  return "missing";
}

/**
 * Build Prior Tellings rows for one carded character.
 * Newest prior epoch first; Day before Night within an epoch.
 */
export function buildPriorTellings(input: {
  characterId: string;
  groves: readonly GrovePack[];
  regionHistoryFragmentIds?: readonly string[];
  completions: readonly PriorTellingCompletion[];
  assetUriBySha: ReadonlyMap<string, string>;
  fetchStateBySha?: ReadonlyMap<string, HistoryFetchState>;
  lang?: string;
}): PriorTellingRow[] {
  const lang = input.lang ?? "en";
  const primaryIds = primaryFragmentIdsForCharacter(
    input.characterId,
    input.groves,
    input.regionHistoryFragmentIds,
  );
  if (primaryIds.size === 0) return [];

  const completions = input.completions.map((c) => ({
    fragmentId: c.fragment_id,
    revisionNo: c.revision_no,
    onSite: c.on_site === 1,
  }));

  const rows: PriorTellingRow[] = [];

  for (const grove of input.groves) {
    for (const frag of grove.fragments) {
      if (!primaryIds.has(frag.id)) continue;
      const earlier = frag.earlierRevisions as EarlierRevision[] | undefined;
      if (!earlier?.length) continue;

      const contingencyNo = currentContingencyNo(grove, frag.id);
      if (contingencyNo == null) continue;
      if (
        !historyUnlockedForFragment({
          fragmentId: frag.id,
          currentContingencyRevisionNo: contingencyNo,
          completions,
        })
      ) {
        continue;
      }

      // Pack already ships newest-earlier-first.
      for (const rev of earlier) {
        const day = rev.versions.find((v) => v.timeWindow === "day");
        const night = rev.versions.find((v) => v.timeWindow === "night");
        for (const version of [day, night]) {
          if (!version) continue;
          rows.push({
            kind: "priorTelling",
            fragmentId: frag.id,
            groveId: grove.grove.id,
            contingencyRevisionNo: rev.contingencyRevisionNo,
            timeWindow: version.timeWindow,
            title: pickL10n(version.title, lang) ?? "Telling",
            assetSha: version.assetSha,
            fetchState: resolveFetchState(
              version.assetSha,
              input.assetUriBySha,
              input.fetchStateBySha,
            ),
            markFilled: true,
          });
        }
      }
    }
  }

  return rows;
}

/** Pin set for sync GC — unlocked earlierRevision asset shas. */
export function historyPinShasFromInstalledPacks(
  groves: readonly GrovePack[],
  completions: readonly PriorTellingCompletion[],
): Set<string> {
  const mapped = completions.map((c) => ({
    fragmentId: c.fragment_id,
    revisionNo: c.revision_no,
    onSite: c.on_site === 1,
  }));
  const pinned = new Set<string>();
  for (const grove of groves) {
    for (const frag of grove.fragments) {
      const earlier = frag.earlierRevisions;
      if (!earlier?.length) continue;
      const contingencyNo = currentContingencyNo(grove, frag.id);
      if (contingencyNo == null) continue;
      if (
        !historyUnlockedForFragment({
          fragmentId: frag.id,
          currentContingencyRevisionNo: contingencyNo,
          completions: mapped,
        })
      ) {
        continue;
      }
      for (const sha of historyPinShas(earlier)) pinned.add(sha);
    }
  }
  return pinned;
}

/** Distinct history asset shas + bytes for unlocked prior tellings in one grove. */
export function unlockedHistoryBytesForGrove(input: {
  grove: GrovePack;
  completions: readonly PriorTellingCompletion[];
  presentShas: ReadonlySet<string>;
}): { shas: string[]; bytesMissing: number } {
  const completions = input.completions.map((c) => ({
    fragmentId: c.fragment_id,
    revisionNo: c.revision_no,
    onSite: c.on_site === 1,
  }));
  const historyAssets = input.grove.historyAssets ?? [];
  const bySha = new Map(historyAssets.map((a) => [a.sha, a.bytes]));
  const shas = new Set<string>();

  for (const frag of input.grove.fragments) {
    const earlier = frag.earlierRevisions;
    if (!earlier?.length) continue;
    const contingencyNo = currentContingencyNo(input.grove, frag.id);
    if (contingencyNo == null) continue;
    if (
      !historyUnlockedForFragment({
        fragmentId: frag.id,
        currentContingencyRevisionNo: contingencyNo,
        completions,
      })
    ) {
      continue;
    }
    for (const rev of earlier) {
      for (const v of rev.versions) shas.add(v.assetSha);
    }
  }

  let bytesMissing = 0;
  const missing: string[] = [];
  for (const sha of shas) {
    if (input.presentShas.has(sha)) continue;
    missing.push(sha);
    bytesMissing += bySha.get(sha) ?? 0;
  }
  return { shas: missing, bytesMissing };
}
