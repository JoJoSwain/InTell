/**
 * Count Unicode code points.
 *
 * Canonical rule (ADR 0011 Consequences, DATA_MODEL): limits count Unicode
 * code points; Postgres `char_length` and JS `[...s].length` agree.
 */
export function codePointLength(text: string): number {
  return [...text].length;
}

/**
 * Shared fixture for the SQL/JS length-agreement tests (accented name + emoji).
 * Keep in lockstep with `supabase/tests/173_code_point_length.test.sql`.
 */
export const CODE_POINT_LENGTH_FIXTURE = "José 🌿";

/** Expected `char_length` / `codePointLength` for {@link CODE_POINT_LENGTH_FIXTURE}. */
export const CODE_POINT_LENGTH_FIXTURE_COUNT = 6;
