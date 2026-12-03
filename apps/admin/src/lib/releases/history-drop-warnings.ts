/**
 * ADR 0015 — HISTORY_REVISION_DROPPED vs prior live grove packs (publish checklist).
 */
import {
  collapseEarlierContingencyEpochs,
  droppedHistoryContingencies,
  earlierContingencyNosFromPackFragment,
} from "@intell/shared";
import type { ChecklistFailure } from "@/components/checklist-badges";
import type { createClient } from "@/lib/supabase/server";

type Supabase = Awaited<ReturnType<typeof createClient>>;

type PriorPack = {
  fragments?: {
    id: string;
    earlierRevisions?: { contingencyRevisionNo: number }[];
  }[];
};

async function proposedEarlierNos(
  supabase: Supabase,
  fragmentId: string,
): Promise<number[]> {
  const { data: revs } = await supabase
    .from("fragment_revisions")
    .select("revision_no, change_kind")
    .eq("fragment_id", fragmentId);
  const refs = (revs ?? []).map((r) => ({
    revisionNo: Number(r.revision_no),
    contingencyRevisionNo: Number(r.revision_no),
    changeKind: r.change_kind as "contingency" | "correction",
  }));
  const { data: cno } = await supabase.rpc("fn_contingency_revision_no", {
    p_fragment_id: fragmentId,
  });
  const current = typeof cno === "number" ? cno : Math.max(0, ...refs.map((r) => r.revisionNo));
  return collapseEarlierContingencyEpochs(refs, current).map(
    (e) => e.contingencyRevisionNo,
  );
}

export async function historyRevisionDroppedWarnings(
  supabase: Supabase,
  groveIds: Iterable<string>,
): Promise<ChecklistFailure[]> {
  const warnings: ChecklistFailure[] = [];
  for (const groveId of groveIds) {
    const { data: liveBuild } = await supabase
      .from("pack_builds")
      .select("manifest_path")
      .eq("scope", "grove")
      .eq("scope_id", groveId)
      .eq("live", true)
      .order("version", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (!liveBuild?.manifest_path) continue;

    const { data: blob, error } = await supabase.storage
      .from("public-media")
      .download(String(liveBuild.manifest_path));
    if (error || !blob) continue;

    let prior: PriorPack;
    try {
      prior = JSON.parse(await blob.text()) as PriorPack;
    } catch {
      continue;
    }

    for (const frag of prior.fragments ?? []) {
      const previous = earlierContingencyNosFromPackFragment(frag);
      if (previous.length === 0) continue;
      const proposed = await proposedEarlierNos(supabase, frag.id);
      const dropped = droppedHistoryContingencies(previous, proposed);
      for (const n of dropped) {
        warnings.push({
          code: "HISTORY_REVISION_DROPPED",
          severity: "warning",
          message: `Earlier Contingency revision ${n} would leave the pack; phones will drop that history row on sync.`,
          entity: "fragment",
          entity_id: frag.id,
          grove_id: groveId,
          fragment_id: frag.id,
        });
      }
    }
  }
  return warnings;
}
