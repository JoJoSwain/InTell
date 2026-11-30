/**
 * M5d string / copy pass — no car words in onboarding or welcome strings.
 */
test("onboarding and welcome strings have no car words", () => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports -- jest CJS
  const { strings } = require("../ui/strings") as {
    strings: Record<string, string>;
  };
  const keys = Object.keys(strings).filter(
    (key) =>
      key.startsWith("welcome") ||
      key.startsWith("location") ||
      key.startsWith("emptyState"),
  );
  const blob = keys.map((k) => strings[k]!.toLowerCase()).join("\n");
  for (const word of ["drive", "driving", "parking", "motor", "automobile"]) {
    expect(blob).not.toContain(word);
  }
  expect(blob).not.toMatch(/\bcar\b/);
});
