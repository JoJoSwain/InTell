import { readFileSync, readdirSync, statSync } from "fs";
import { join } from "path";

/**
 * requestForegroundPermissionsAsync may appear only in
 * requestLocationPermission.ts (the sole asker) under src/.
 */
test("foreground permission ask is only in requestLocationPermission", () => {
  const srcRoot = join(__dirname, "..");
  const hits: string[] = [];

  function walk(dir: string): void {
    for (const name of readdirSync(dir)) {
      const path = join(dir, name);
      if (statSync(path).isDirectory()) {
        if (name === "node_modules") continue;
        walk(path);
        continue;
      }
      if (!name.endsWith(".ts") && !name.endsWith(".tsx")) continue;
      if (name.endsWith(".test.ts") || name.endsWith(".test.tsx")) continue;
      const text = readFileSync(path, "utf8");
      if (text.includes("requestForegroundPermissionsAsync")) {
        hits.push(path.replace(/\\/g, "/"));
      }
    }
  }
  walk(srcRoot);

  expect(hits.length).toBe(1);
  expect(hits[0]?.endsWith("onboarding/requestLocationPermission.ts")).toBe(
    true,
  );
});
