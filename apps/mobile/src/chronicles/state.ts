/**
 * Pure Chronicles card state (ADR 0011 + ADR 0010).
 * Lane B imports these helpers for bubble cards in slice 2.
 */

export type SimpleCardState = "met" | "new" | "notMetGrid" | "notMetBubble";

export type MomentWindowState = "heard" | "unheard" | "unrevealed";

export type MomentRowState = {
  slot: number;
  fragmentId: string;
  title: string;
  teaser: string;
  retired: boolean;
  revealed: boolean;
  /** Current revision has a Day version in the pack. */
  hasDayVersion: boolean;
  /** Current revision has a Night version in the pack. */
  hasNightVersion: boolean;
  day: MomentWindowState;
  night: MomentWindowState;
  /**
   * Day heard on site and Night not — only when the fragment has both
   * versions. Never for Day-only or Night-only fragments.
   */
  afterDark: boolean;
  /** Primary row label / a11y. */
  label: string;
  /** Can tap to replay (at least one heard window that exists). */
  canReplay: boolean;
};

export type TiesChipState = {
  characterId: string;
  name: string;
  initial: string;
  met: boolean;
  keyColor: string | null;
};

export type MetRow = {
  character_id: string;
  met_at: string;
  fragment_id: string;
  seen_at: string | null;
};

export type CompletionLike = {
  fragment_id: string;
  time_window: string;
  on_site: number;
};

/** met / new / notMet — bubble vs grid for not-met. */
export function selectSimpleCardState(input: {
  met: boolean;
  seenAt: string | null | undefined;
  surface: "grid" | "bubble";
}): SimpleCardState {
  if (!input.met) {
    return input.surface === "bubble" ? "notMetBubble" : "notMetGrid";
  }
  if (input.seenAt == null || input.seenAt === "") return "new";
  return "met";
}

/** Ending gold once any is_ending featuring story is completed on site. */
export function hasEndingGold(input: {
  featuringEndingFragmentIds: readonly string[];
  completions: readonly CompletionLike[];
}): boolean {
  const done = new Set(
    input.completions
      .filter((c) => c.on_site === 1)
      .map((c) => c.fragment_id),
  );
  return input.featuringEndingFragmentIds.some((id) => done.has(id));
}

/** Field note text, or null when still gated (show “ · · · ”). */
export function fieldNoteVisible(input: {
  fieldNote: string | undefined;
  fieldNoteFragmentId: string | undefined;
  completions: readonly CompletionLike[];
}): string | null {
  const note = input.fieldNote?.trim();
  if (!note) return null;
  const frag = input.fieldNoteFragmentId;
  if (!frag) return note;
  const done = input.completions.some(
    (c) => c.fragment_id === frag && c.on_site === 1,
  );
  return done ? note : null;
}

export function windowHeardOnSite(
  fragmentId: string,
  window: "day" | "night",
  completions: readonly CompletionLike[],
): boolean {
  return completions.some(
    (c) =>
      c.fragment_id === fragmentId &&
      c.time_window === window &&
      c.on_site === 1,
  );
}

export function momentWindowState(
  fragmentId: string,
  window: "day" | "night",
  revealed: boolean,
  completions: readonly CompletionLike[],
): MomentWindowState {
  if (!revealed) return "unrevealed";
  if (windowHeardOnSite(fragmentId, window, completions)) return "heard";
  return "unheard";
}

export function buildMomentRow(input: {
  slot: number;
  fragmentId: string;
  title: string;
  teaser: string;
  retired: boolean;
  revealed: boolean;
  completions: readonly CompletionLike[];
  /** Pack current-revision windows; default both when omitted (tests). */
  hasDayVersion?: boolean;
  hasNightVersion?: boolean;
}): MomentRowState {
  // Missing flags → both (legacy tests / unknown pack); otherwise honour each.
  const dayOn = input.hasDayVersion ?? true;
  const nightOn = input.hasNightVersion ?? true;

  const day = dayOn
    ? momentWindowState(
        input.fragmentId,
        "day",
        input.revealed,
        input.completions,
      )
    : "unheard";
  const night = nightOn
    ? momentWindowState(
        input.fragmentId,
        "night",
        input.revealed,
        input.completions,
      )
    : "unheard";
  const afterDark =
    dayOn && nightOn && day === "heard" && night !== "heard";
  const dayHeard = dayOn && day === "heard";
  const nightHeard = nightOn && night === "heard";
  let label: string;
  if (!input.revealed) {
    label = "? Not revealed yet";
  } else if (dayHeard || nightHeard) {
    label = input.title;
  } else {
    label = "Not heard yet";
  }
  return {
    slot: input.slot,
    fragmentId: input.fragmentId,
    title: input.title,
    teaser: input.teaser,
    retired: input.retired,
    revealed: input.revealed,
    hasDayVersion: dayOn,
    hasNightVersion: nightOn,
    day,
    night,
    afterDark,
    label,
    canReplay: dayHeard || nightHeard,
  };
}

export function buildTiesChip(input: {
  characterId: string;
  name: string;
  met: boolean;
  keyColor: string | null;
}): TiesChipState {
  const trimmed = input.name.trim();
  const initial = trimmed.length > 0 ? trimmed[0]!.toUpperCase() : "?";
  return {
    characterId: input.characterId,
    name: trimmed,
    initial: input.met ? initial : "?",
    met: input.met,
    keyColor: input.keyColor,
  };
}

export type GridCharacter = {
  id: string;
  name: string;
  homeGroveId: string;
  homeGroveKey: string | undefined;
  /** Min storyOrder of introducing fragment; Infinity if unknown. */
  introStoryOrder: number;
  met: boolean;
  seenAt: string | null;
  simpleState: SimpleCardState;
};

export type GroveSection = {
  homeGroveId: string;
  groveName: string;
  keyColor: string | null;
  characters: GridCharacter[];
};

/**
 * Group by homeGroveId (not key — two groves can share a key).
 * Within a section: met (incl. new) first, then not met; each by intro story
 * order, then name, then id.
 */
export function groupChroniclesGrid(input: {
  characters: readonly GridCharacter[];
  groveNameById: ReadonlyMap<string, string>;
  keyColorFor: (musicKey: string | undefined) => string | null;
}): GroveSection[] {
  const byGrove = new Map<string, GridCharacter[]>();
  for (const c of input.characters) {
    const list = byGrove.get(c.homeGroveId) ?? [];
    list.push(c);
    byGrove.set(c.homeGroveId, list);
  }

  const sections: GroveSection[] = [];
  for (const [homeGroveId, chars] of byGrove) {
    const sorted = [...chars].sort((a, b) => {
      const metA = a.met ? 0 : 1;
      const metB = b.met ? 0 : 1;
      if (metA !== metB) return metA - metB;
      if (a.introStoryOrder !== b.introStoryOrder) {
        return a.introStoryOrder - b.introStoryOrder;
      }
      const byName = a.name.localeCompare(b.name, "en");
      if (byName !== 0) return byName;
      return a.id.localeCompare(b.id);
    });
    const key =
      sorted.find((c) => c.homeGroveKey)?.homeGroveKey ??
      sorted[0]?.homeGroveKey;
    sections.push({
      homeGroveId,
      groveName: input.groveNameById.get(homeGroveId) ?? "Grove",
      keyColor: input.keyColorFor(key),
      characters: sorted,
    });
  }

  sections.sort((a, b) => {
    const byName = a.groveName.localeCompare(b.groveName, "en");
    if (byName !== 0) return byName;
    return a.homeGroveId.localeCompare(b.homeGroveId);
  });
  return sections;
}
