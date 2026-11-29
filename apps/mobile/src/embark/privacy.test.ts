import { readFileSync, readdirSync } from "fs";
import { join } from "path";

/**
 * Embark sources must not stringify origin or breadcrumb lat/lng templates.
 */
test("embark module sources avoid origin logging patterns", () => {
  const dir = join(__dirname);
  const files = readdirSync(dir).filter(
    (name) =>
      (name.endsWith(".ts") || name.endsWith(".tsx")) &&
      !name.endsWith(".test.ts") &&
      !name.endsWith(".test.tsx"),
  );
  const banned = [
    /JSON\.stringify\(\s*origin\s*\)/,
    /JSON\.stringify\(\s*.*\.origin\s*\)/,
    /pushAudioBreadcrumb\([^)]*\blat\b/i,
    /console\.(log|info|warn|debug)\([^)]*origin\.lat/,
  ];
  for (const file of files) {
    const text = readFileSync(join(dir, file), "utf8");
    for (const pattern of banned) {
      expect({ file, match: pattern.test(text) }).toEqual({
        file,
        match: false,
      });
    }
  }
});

test("embark strings have no car words", () => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports -- jest CJS
  const { strings } = require("../ui/strings") as {
    strings: Record<string, string>;
  };
  const embarkValues = Object.entries(strings)
    .filter(([key]) => key === "embark" || key.startsWith("embark"))
    .map(([, value]) => value.toLowerCase())
    .join("\n");
  for (const word of ["drive", "driving", "parking", "motor", "automobile"]) {
    expect(embarkValues).not.toContain(word);
  }
  // "car" as a whole word only (avoid matching "card").
  expect(embarkValues).not.toMatch(/\bcar\b/);
});
