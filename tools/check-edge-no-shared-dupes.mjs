/**
 * CI: fail if any supabase/functions file (outside from-shared/) defines a
 * function whose name matches an export of a synced shared module.
 *
 * Uses the same allowlist as tools/sync-edge-shared.mjs.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const sharedRoot = path.join(root, "packages/shared");
const functionsRoot = path.join(root, "supabase/functions");
const fromSharedRoot = path.join(functionsRoot, "_shared/from-shared");

/** Keep aligned with tools/sync-edge-shared.mjs. */
const syncedSrc = [
  "src/canonicalJson.ts",
  "src/chronicles/ties.ts",
  "src/geo/groveShape.ts",
  "src/geo/polygon.ts",
  "src/schemas/device.ts",
  "src/schemas/embark.ts",
  "src/schemas/events.ts",
  "src/schemas/l10n.ts",
  "src/schemas/music.ts",
  "src/schemas/packs.ts",
  "src/schemas/snapshots.ts",
  "src/story/web.ts",
];

/** Collect value exports (skip types/interfaces). */
function exportedNames(source) {
  const names = new Set();
  for (const m of source.matchAll(
    /^export\s+(?:async\s+)?function\s+([A-Za-z_][A-Za-z0-9_]*)/gm,
  )) {
    names.add(m[1]);
  }
  for (const m of source.matchAll(
    /^export\s+const\s+([A-Za-z_][A-Za-z0-9_]*)\s*=/gm,
  )) {
    names.add(m[1]);
  }
  for (const m of source.matchAll(/^export\s+\{([^}]+)\}/gm)) {
    for (const part of m[1].split(",")) {
      const cleaned = part.trim();
      if (!cleaned || cleaned.startsWith("type ")) continue;
      const id = cleaned.split(/\s+as\s+/)[0]?.trim();
      if (id && /^[A-Za-z_][A-Za-z0-9_]*$/.test(id)) names.add(id);
    }
  }
  return names;
}

function definedFunctionNames(source) {
  const names = new Set();
  for (const m of source.matchAll(
    /(?:^|[\n;])\s*(?:export\s+)?(?:async\s+)?function\s+([A-Za-z_][A-Za-z0-9_]*)\s*\(/g,
  )) {
    names.add(m[1]);
  }
  return names;
}

function walkTsFiles(dir, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, ent.name);
    if (ent.isDirectory()) {
      if (ent.name === "from-shared") continue;
      walkTsFiles(full, out);
    } else if (ent.isFile() && ent.name.endsWith(".ts")) {
      out.push(full);
    }
  }
  return out;
}

const reserved = new Set();
for (const rel of syncedSrc) {
  const src = path.join(sharedRoot, rel);
  for (const name of exportedNames(fs.readFileSync(src, "utf8"))) {
    reserved.add(name);
  }
}

let failed = false;
for (const file of walkTsFiles(functionsRoot)) {
  if (file.startsWith(fromSharedRoot + path.sep)) continue;
  const text = fs.readFileSync(file, "utf8");
  for (const name of definedFunctionNames(text)) {
    if (!reserved.has(name)) continue;
    console.error(
      `duplicate shared helper: ${path.relative(root, file)} defines ${name} (export of a synced shared module — import from from-shared/ instead)`,
    );
    failed = true;
  }
}

if (failed) process.exit(1);
console.log("no local redefinitions of synced shared exports");
