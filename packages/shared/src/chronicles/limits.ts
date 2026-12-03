/**
 * Chronicles card text limits (ADR 0011).
 * Lengths use the canonical rule in ADR 0011 Consequences / DATA_MODEL:
 * Unicode code points (`char_length` ≡ JS `[...s].length`).
 * SQL `fn_check_character_local` keeps matching literals with a comment
 * pointing here so admin validation and publish checks never disagree.
 */
export const CARD_DESCRIPTION_MAX = 140;
export const CARD_ROLE_MAX = 28;
export const FIELD_NOTE_MAX = 50;
