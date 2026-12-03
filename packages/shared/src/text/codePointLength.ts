/** Count Unicode code points — same rule as Postgres `char_length`. */
export function codePointLength(text: string): number {
  return [...text].length;
}
