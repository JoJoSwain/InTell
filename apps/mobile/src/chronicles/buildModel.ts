/**
 * Build grid + full-card models from installed packs and device rows.
 */
import {
  GrovePackDevice,
  RegionPackDevice,
  effectiveRevealedIds,
  pickL10n,
  type FragmentInput,
  type GrovePack,
  type RegionPack,
} from "@intell/shared";
import type { CompletionRow, MetCharacterRow, PackRow } from "../db/repos";
import { resolveKeyColor } from "./keyColorResolve";
import {
  buildMomentRow,
  buildTiesChip,
  fieldNoteVisible,
  groupChroniclesGrid,
  hasEndingGold,
  selectSimpleCardState,
  type GridCharacter,
  type GroveSection,
  type MomentRowState,
  type TiesChipState,
} from "./state";
import type { FullCardModel } from "./FullCard";
import {
  buildPriorTellings,
  groupPriorTellings,
  type HistoryFetchState,
} from "./priorTellings";

type ParsedGrove = GrovePack;
type ParsedRegion = RegionPack;

function toFragmentInputs(groves: readonly ParsedGrove[]): FragmentInput[] {
  const out: FragmentInput[] = [];
  for (const g of groves) {
    for (const fragment of g.fragments) {
      const revision = g.revisions
        .filter((r) => r.fragmentId === fragment.id)
        .sort((a, b) => b.revisionNo - a.revisionNo)[0];
      out.push({
        id: fragment.id,
        groveId: g.grove.id,
        tier: fragment.tier,
        visibility: fragment.visibility,
        retired: fragment.retired,
        lat: fragment.lat,
        lng: fragment.lng,
        ...(fragment.radiusM === undefined ? {} : { radiusM: fragment.radiusM }),
        requires: fragment.requires,
        threadIds: fragment.threadIds,
        contingencyRevisionNo: revision?.contingencyRevisionNo ?? 1,
        versions: (revision?.versions ?? []).map((v) => ({
          lang: v.lang,
          timeWindow: v.timeWindow,
        })),
      });
    }
  }
  return out;
}

export function parseInstalledPacks(rows: readonly PackRow[]): {
  groves: ParsedGrove[];
  regions: ParsedRegion[];
} {
  const groves: ParsedGrove[] = [];
  const regions: ParsedRegion[] = [];
  for (const row of rows) {
    try {
      const json = JSON.parse(row.manifest_json) as unknown;
      if (row.scope === "grove") {
        const parsed = GrovePackDevice.safeParse(json);
        if (parsed.success) groves.push(parsed.data as ParsedGrove);
      } else if (row.scope === "region") {
        const parsed = RegionPackDevice.safeParse(json);
        if (parsed.success) regions.push(parsed.data as ParsedRegion);
      }
    } catch {
      // skip corrupt pack
    }
  }
  return { groves, regions };
}

function introStoryOrders(groves: readonly ParsedGrove[]): Map<string, number> {
  const map = new Map<string, number>();
  for (const g of groves) {
    for (const frag of g.fragments) {
      for (const link of frag.characters) {
        if (!link.introduces) continue;
        const prev = map.get(link.characterId);
        if (prev == null || frag.storyOrder < prev) {
          map.set(link.characterId, frag.storyOrder);
        }
      }
    }
  }
  return map;
}

function featuringEndingIds(
  characterId: string,
  groves: readonly ParsedGrove[],
): string[] {
  const ids: string[] = [];
  for (const g of groves) {
    for (const frag of g.fragments) {
      if (!frag.isEnding) continue;
      if (frag.characters.some((c) => c.characterId === characterId)) {
        ids.push(frag.id);
      }
    }
  }
  return ids;
}

/** Day/Night marks from the current revision's pack versions. */
export function fragmentTimeWindows(
  fragmentId: string,
  groves: readonly ParsedGrove[],
): { hasDayVersion: boolean; hasNightVersion: boolean } {
  for (const g of groves) {
    const revision = g.revisions
      .filter((r) => r.fragmentId === fragmentId)
      .sort((a, b) => b.revisionNo - a.revisionNo)[0];
    if (!revision) continue;
    let hasDayVersion = false;
    let hasNightVersion = false;
    for (const v of revision.versions) {
      if (v.timeWindow === "day") hasDayVersion = true;
      if (v.timeWindow === "night") hasNightVersion = true;
    }
    return { hasDayVersion, hasNightVersion };
  }
  // Grove pack not installed — don't invent a Night face.
  return { hasDayVersion: true, hasNightVersion: false };
}

function externalPrereqs(groves: readonly ParsedGrove[]) {
  return groves.flatMap((g) => g.externalPrerequisites ?? []);
}

export type ChroniclesData = {
  sections: GroveSection[];
  byId: Map<string, FullCardModel>;
  portraitUriBySha: Map<string, string>;
};

export function buildChroniclesData(input: {
  packs: readonly PackRow[];
  met: readonly MetCharacterRow[];
  completions: readonly CompletionRow[];
  unlocks?: readonly { fragment_id: string }[];
  reveals?: readonly { fragment_id: string }[];
  assetUriBySha: ReadonlyMap<string, string>;
  /** Optional live download states for Prior Tellings rows. */
  historyFetchStateBySha?: ReadonlyMap<string, HistoryFetchState>;
  lang?: string;
  /** Dev overrides: force met / ending / new for a character. */
  dev?: {
    metCharacterId?: string;
    ending?: boolean;
    isNew?: boolean;
  };
}): ChroniclesData {
  const lang = input.lang ?? "en";
  const { groves, regions } = parseInstalledPacks(input.packs);
  const introOrder = introStoryOrders(groves);
  const metById = new Map(input.met.map((m) => [m.character_id, m]));
  const fragments = toFragmentInputs(groves);
  const external = externalPrereqs(groves);
  const completionsForReveal = input.completions.map((c) => ({
    fragmentId: c.fragment_id,
    revisionNo: c.revision_no,
    timeWindow: c.time_window as "day" | "night",
    onSite: c.on_site === 1,
  }));
  const unlockRows = (input.unlocks ?? []).map((u) => ({
    fragmentId: u.fragment_id,
  }));
  const storedReveals = (input.reveals ?? []).map((r) => ({
    fragmentId: r.fragment_id,
  }));
  const revealed = effectiveRevealedIds({
    fragments,
    external,
    completions: completionsForReveal,
    unlocks: unlockRows,
    storedReveals,
  });

  const groveNameById = new Map<string, string>();
  for (const g of groves) {
    groveNameById.set(g.grove.id, pickL10n(g.grove.name, lang) ?? "Grove");
  }

  const charById = new Map<
    string,
    NonNullable<RegionPack["chronicles"]>["characters"][number]
  >();
  const packOrder = new Map<string, number>();
  let order = 0;
  for (const region of regions) {
    for (const c of region.chronicles?.characters ?? []) {
      if (!charById.has(c.id)) {
        charById.set(c.id, c);
        packOrder.set(c.id, order);
        order += 1;
      }
    }
  }

  if (input.dev?.metCharacterId && charById.has(input.dev.metCharacterId)) {
    if (!metById.has(input.dev.metCharacterId)) {
      metById.set(input.dev.metCharacterId, {
        character_id: input.dev.metCharacterId,
        met_at: new Date().toISOString(),
        fragment_id: "dev",
        seen_at: input.dev.isNew ? null : new Date().toISOString(),
      });
    } else if (input.dev.isNew) {
      const row = metById.get(input.dev.metCharacterId)!;
      metById.set(input.dev.metCharacterId, { ...row, seen_at: null });
    }
  }

  const gridChars: GridCharacter[] = [];
  const byId = new Map<string, FullCardModel>();

  for (const [id, c] of charById) {
    const metRow = metById.get(id);
    const met = Boolean(metRow);
    const seenAt = metRow?.seen_at ?? null;
    const name = pickL10n(c.publicName, lang) ?? "Character";
    const simpleState = selectSimpleCardState({
      met,
      seenAt,
      surface: "grid",
    });
    const storyOrder =
      introOrder.get(id) ?? packOrder.get(id) ?? Number.POSITIVE_INFINITY;

    gridChars.push({
      id,
      name,
      homeGroveId: c.homeGroveId,
      homeGroveKey: c.homeGroveKey,
      introStoryOrder: storyOrder,
      met,
      seenAt,
      simpleState,
    });

    const endingIds = featuringEndingIds(id, groves);
    let gold = hasEndingGold({
      featuringEndingFragmentIds: endingIds,
      completions: input.completions,
    });
    if (input.dev?.metCharacterId === id && input.dev.ending) gold = true;

    const note = fieldNoteVisible({
      fieldNote: c.fieldNote ? pickL10n(c.fieldNote, lang) : undefined,
      fieldNoteFragmentId: c.fieldNoteFragmentId,
      completions: input.completions,
    });

    const moments: MomentRowState[] = [...c.highlights]
      .sort((a, b) => a.slot - b.slot)
      .map((h) => {
        const windows = fragmentTimeWindows(h.fragmentId, groves);
        return buildMomentRow({
          slot: h.slot,
          fragmentId: h.fragmentId,
          title: pickL10n(h.title, lang) ?? "Moment",
          teaser: pickL10n(h.teaser, lang) ?? "",
          retired: h.retired,
          revealed: revealed.has(h.fragmentId),
          completions: input.completions,
          hasDayVersion: windows.hasDayVersion,
          hasNightVersion: windows.hasNightVersion,
        });
      });

    const ties: TiesChipState[] = (c.ties ?? []).map((tieId) => {
      const other = charById.get(tieId);
      const otherMet = metById.has(tieId);
      return buildTiesChip({
        characterId: tieId,
        name: other ? (pickL10n(other.publicName, lang) ?? "?") : "?",
        met: otherMet,
        keyColor: resolveKeyColor(other?.homeGroveKey),
      });
    });

    const priorTellings = groupPriorTellings(
      buildPriorTellings({
        characterId: id,
        groves,
        regionHistoryFragmentIds: c.historyFragmentIds,
        completions: input.completions,
        assetUriBySha: input.assetUriBySha,
        fetchStateBySha: input.historyFetchStateBySha,
        lang,
      }),
      lang === "es" ? "es" : "en-US",
    );

    byId.set(id, {
      id,
      name,
      role: c.role ? (pickL10n(c.role, lang) ?? "") : "",
      groveName: groveNameById.get(c.homeGroveId) ?? "Grove",
      description: pickL10n(c.cardDescription, lang) ?? "",
      fieldNote: note,
      portraitUri: input.assetUriBySha.get(c.portraitSha) ?? null,
      portraitAlt: pickL10n(c.portraitAlt, lang) ?? name,
      keyColor: resolveKeyColor(c.homeGroveKey),
      gold,
      leitmotifSha: c.leitmotifSha ?? null,
      moments,
      priorTellings,
      ties,
    });
  }

  const sections = groupChroniclesGrid({
    characters: gridChars,
    groveNameById,
    keyColorFor: (k) => resolveKeyColor(k),
  });

  return { sections, byId, portraitUriBySha: new Map(input.assetUriBySha) };
}
