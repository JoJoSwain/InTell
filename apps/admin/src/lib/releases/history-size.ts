/**
 * HISTORY_LARGE — live story-history size. Drafts count. The byte total is
 * historyBytesTotal from @intell/shared (the same function buildGrovePack uses).
 */
import {
  historyBytesTotal,
  type GroveHistorySelection,
  type HistoryRevisionRef,
} from "@intell/shared";
import type { ChecklistFailure } from "@/components/checklist-badges";
import type { createClient } from "@/lib/supabase/server";

type Supabase = Awaited<ReturnType<typeof createClient>>;

/** Warn only above this. Exactly 20 MiB does not warn. */
export const HISTORY_LARGE_BYTES = 20 * 1024 * 1024;

export function formatHistoryMb(bytes: number): string {
  return (bytes / (1024 * 1024)).toFixed(1);
}

export function historyLargeMessage(bytes: number): string {
  return `This grove's story history is ${formatHistoryMb(bytes)} MB. Listeners download it only when they open Prior Tellings, but consider whether every old version needs to stay.`;
}

/** Admin name for the pack field historyBytesTotal. */
export function estimateHistoryBytes(input: GroveHistorySelection): number {
  return historyBytesTotal(input);
}

export function historyLargeWarning(
  groveId: string,
  bytes: number,
): ChecklistFailure | null {
  if (!(bytes > HISTORY_LARGE_BYTES)) return null;
  return {
    code: "HISTORY_LARGE",
    severity: "warning",
    message: historyLargeMessage(bytes),
    entity: "grove",
    entity_id: groveId,
    grove_id: groveId,
  };
}

/** Matches hosted/local PostgREST `max_rows`. A shorter page undercounts. */
export const HISTORY_QUERY_PAGE = 1000;

async function fetchAllPages<T>(
  load: (
    from: number,
    to: number,
  ) => PromiseLike<{ data: T[] | null }>,
): Promise<T[]> {
  const rows: T[] = [];
  for (let from = 0; ; from += HISTORY_QUERY_PAGE) {
    const { data } = await load(from, from + HISTORY_QUERY_PAGE - 1);
    const page = data ?? [];
    rows.push(...page);
    if (page.length < HISTORY_QUERY_PAGE) return rows;
  }
}

type FragRow = { id: string; grove_id: string };
type RevRow = {
  id: string;
  fragment_id: string;
  revision_no: number;
  change_kind: "contingency" | "correction";
};
type VerRow = { revision_id: string; narration_asset_id: string | null };
type AssetRow = { id: string; sha256: string; bytes: number };

export async function historyBytesByGrove(
  supabase: Supabase,
  groveIds: Iterable<string>,
): Promise<Map<string, number>> {
  const ids = [...new Set(groveIds)];
  const out = new Map<string, number>();
  for (const id of ids) out.set(id, 0);
  if (ids.length === 0) return out;

  const frags = await fetchAllPages<FragRow>((from, to) =>
    supabase
      .from("fragments")
      .select("id, grove_id")
      .in("grove_id", ids)
      .order("id")
      .range(from, to),
  );
  if (frags.length === 0) return out;

  const revs = await fetchAllPages<RevRow>((from, to) =>
    supabase
      .from("fragment_revisions")
      .select("id, fragment_id, revision_no, change_kind")
      .in(
        "fragment_id",
        frags.map((f) => f.id),
      )
      .order("id")
      .range(from, to),
  );
  if (revs.length === 0) return out;

  const versions = await fetchAllPages<VerRow>((from, to) =>
    supabase
      .from("revision_versions")
      .select("revision_id, narration_asset_id")
      .in(
        "revision_id",
        revs.map((r) => r.id),
      )
      .order("id")
      .range(from, to),
  );
  const assetIds = [
    ...new Set(
      versions
        .map((v) => v.narration_asset_id)
        .filter((id): id is string => Boolean(id)),
    ),
  ];
  const assetsById = new Map<string, AssetRow>();
  if (assetIds.length > 0) {
    const assetRows = await fetchAllPages<AssetRow>((from, to) =>
      supabase
        .from("audio_assets")
        .select("id, sha256, bytes")
        .in("id", assetIds)
        .order("id")
        .range(from, to),
    );
    for (const asset of assetRows) {
      assetsById.set(asset.id, asset);
    }
  }

  const fragsByGrove = new Map<string, FragRow[]>();
  for (const frag of frags) {
    const list = fragsByGrove.get(frag.grove_id) ?? [];
    list.push(frag);
    fragsByGrove.set(frag.grove_id, list);
  }

  for (const groveId of ids) {
    const installerShas = new Set<string>();
    const fragments: GroveHistorySelection["fragments"][number][] = [];
    for (const frag of fragsByGrove.get(groveId) ?? []) {
      const fragRevs = revs.filter((r) => r.fragment_id === frag.id);
      const contingencies = fragRevs
        .filter((r) => r.change_kind === "contingency")
        .map((r) => Number(r.revision_no));
      if (contingencies.length === 0) continue;
      const current = Math.max(...contingencies);
      const tipNo = Math.max(
        ...fragRevs.map((r) => Number(r.revision_no)).filter((n) => n >= current),
      );
      const revById = new Map(fragRevs.map((r) => [r.id, r]));
      const assets: { revisionNo: number; sha: string; bytes: number }[] = [];
      for (const version of versions) {
        const rev = revById.get(version.revision_id);
        if (!rev || !version.narration_asset_id) continue;
        const asset = assetsById.get(version.narration_asset_id);
        if (!asset) continue;
        const revisionNo = Number(rev.revision_no);
        assets.push({
          revisionNo,
          sha: asset.sha256,
          bytes: Number(asset.bytes),
        });
        if (revisionNo === tipNo) installerShas.add(asset.sha256);
      }
      const revisions: HistoryRevisionRef[] = fragRevs.map((r) => ({
        revisionNo: Number(r.revision_no),
        contingencyRevisionNo: Number(r.revision_no),
        changeKind: r.change_kind,
      }));
      fragments.push({
        revisions,
        currentContingencyNo: current,
        assets,
      });
    }
    out.set(groveId, historyBytesTotal({ fragments, installerShas }));
  }
  return out;
}

export async function historyLargeWarnings(
  supabase: Supabase,
  groveIds: Iterable<string>,
): Promise<ChecklistFailure[]> {
  const bytes = await historyBytesByGrove(supabase, groveIds);
  const warnings: ChecklistFailure[] = [];
  for (const [groveId, n] of bytes) {
    const warning = historyLargeWarning(groveId, n);
    if (warning) warnings.push(warning);
  }
  return warnings;
}
