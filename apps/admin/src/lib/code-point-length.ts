/** Count Unicode code points — same rule as Postgres `char_length` / M8 checklist. */
export function codePointLength(text: string): number {
  return [...text].length;
}
