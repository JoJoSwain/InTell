/**
 * PRIOR-TELLINGS-TITLES — pure parse/validate for writer Telling titles.
 * Titles live only on the Contingency (or original) that starts an epoch.
 */

export const TELLING_TITLE_MAX = 60;

/** The title input is for the Contingency (or original) only. */
export function offersTellingTitleField(input: {
  isFirst: boolean;
  changeKind: "contingency" | "correction" | "";
}): boolean {
  return input.isFirst || input.changeKind !== "correction";
}

export type TellingTitleParse =
  | { ok: true; value: string | null }
  | { ok: false; error: string };

/** Trim; empty → null; reject over-long. */
export function parseTellingTitle(
  raw: string,
  opts: { required: boolean; fieldLabel?: string },
): TellingTitleParse {
  const label = opts.fieldLabel ?? "Telling title";
  const trimmed = raw.trim();
  if (!trimmed) {
    if (opts.required) return { ok: false, error: `${label} is required` };
    return { ok: true, value: null };
  }
  if (trimmed.length > TELLING_TITLE_MAX) {
    return {
      ok: false,
      error: `${label} must be ${TELLING_TITLE_MAX} characters or fewer`,
    };
  }
  return { ok: true, value: trimmed };
}

/**
 * Contingency (including original revision 1) may carry a title.
 * Corrections never store one — always null.
 */
export function tellingTitleForInsert(input: {
  changeKind: "contingency" | "correction";
  isFirst: boolean;
  tellingTitleRaw: string;
}): TellingTitleParse {
  if (input.changeKind === "correction") {
    return { ok: true, value: null };
  }
  // Original (first revision): optional. Later Contingency: required.
  const required = !input.isFirst;
  return parseTellingTitle(input.tellingTitleRaw, { required });
}

/** When creating the first Contingency after the original, name the earlier telling if blank. */
export function parseEarlierOriginalTitle(input: {
  isFirstContingencyAfterOriginal: boolean;
  originalTitle: string | null;
  earlierTitleRaw: string;
}): TellingTitleParse {
  if (!input.isFirstContingencyAfterOriginal) {
    return { ok: true, value: null };
  }
  if (input.originalTitle && input.originalTitle.trim()) {
    return { ok: true, value: null };
  }
  return parseTellingTitle(input.earlierTitleRaw, {
    required: true,
    fieldLabel: "Earlier telling title",
  });
}
