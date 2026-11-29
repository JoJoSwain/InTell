/**
 * Hermes guard: nothing reachable from the package root may import h3-js.
 * Phone apps import `@intell/shared` at startup; h3-js crashes Hermes
 * (TextDecoder utf-16le). Use `@intell/shared/landcover` instead.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const SRC = path.resolve(path.dirname(fileURLToPath(import.meta.url)));
const ROOT = path.join(SRC, "index.ts");

const IMPORT_RE =
  /(?:from\s+|import\s*\()\s*["'](\.[^"']+|h3-js)["']/g;

function resolveImport(fromFile: string, spec: string): string | null {
  if (spec === "h3-js") return "h3-js";
  if (!spec.startsWith(".")) return null;
  const base = path.resolve(path.dirname(fromFile), spec);
  for (const candidate of [base, `${base}.ts`, `${base}.tsx`, path.join(base, "index.ts")]) {
    if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
      return candidate;
    }
  }
  return null;
}

function walkFromRoot(entry: string): { h3ReachableVia: string[] | null } {
  const queue = [entry];
  const seen = new Set<string>();
  while (queue.length > 0) {
    const file = queue.shift()!;
    if (seen.has(file)) continue;
    seen.add(file);
    const text = fs.readFileSync(file, "utf8");
    for (const match of text.matchAll(IMPORT_RE)) {
      const spec = match[1]!;
      if (spec === "h3-js") {
        return { h3ReachableVia: [...seen, file] };
      }
      const next = resolveImport(file, spec);
      if (next && next.startsWith(SRC) && !seen.has(next)) {
        queue.push(next);
      }
    }
  }
  return { h3ReachableVia: null };
}

describe("Hermes: root @intell/shared must not reach h3-js", () => {
  it("import graph from src/index.ts never loads h3-js", () => {
    const { h3ReachableVia } = walkFromRoot(ROOT);
    expect(
      h3ReachableVia,
      h3ReachableVia
        ? `h3-js reachable from root via:\n${h3ReachableVia.join("\n → ")}`
        : undefined,
    ).toBeNull();
  });

  it("landcoverApi.ts is the intentional h3 entry (not on root)", () => {
    const api = path.join(SRC, "landcoverApi.ts");
    expect(fs.existsSync(api)).toBe(true);
    const text = fs.readFileSync(api, "utf8");
    expect(text).toMatch(/geo\/landcover/);
    expect(text).toMatch(/packToDirectorWorld/);
    // Root must not re-export the subpath barrel
    const root = fs.readFileSync(ROOT, "utf8");
    expect(root).not.toMatch(/landcoverApi/);
    expect(root).not.toMatch(/from ["']\.\/geo\/landcover["']/);
    expect(root).not.toMatch(/from ["']\.\/audio\/packToDirectorWorld["']/);
  });
});
