/**
 * Upload deterministic seed tones to local staging-audio (M2b C23).
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { execSync } from "node:child_process";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const metaPath = path.join(root, "supabase/seed-media.json");
const tonesDir = path.join(root, "tools/audio-fixtures/seed-tones");

function parseEnv(text) {
  const out = {};
  for (const line of text.split(/\r?\n/)) {
    const i = line.indexOf("=");
    if (i <= 0) continue;
    const k = line.slice(0, i).trim();
    let v = line.slice(i + 1).trim();
    if (
      (v.startsWith('"') && v.endsWith('"')) ||
      (v.startsWith("'") && v.endsWith("'"))
    ) {
      v = v.slice(1, -1);
    }
    out[k] = v;
  }
  return out;
}

function loadStackEnv() {
  // Prefer process env so we don't call `supabase status` after `functions serve`
  // (on Windows that can stop the edge_runtime container).
  const secret =
    process.env.SECRET_KEY ||
    process.env.SERVICE_ROLE_KEY ||
    process.env.SUPABASE_SERVICE_ROLE_KEY;
  const fromProcess = {
    API_URL: process.env.API_URL || process.env.SUPABASE_URL,
    SUPABASE_URL: process.env.SUPABASE_URL || process.env.API_URL,
    SECRET_KEY: process.env.SECRET_KEY || secret,
    SERVICE_ROLE_KEY: secret,
    SUPABASE_SERVICE_ROLE_KEY: secret,
  };
  if (fromProcess.API_URL && fromProcess.SERVICE_ROLE_KEY) return fromProcess;

  try {
    const text = execSync("pnpm exec supabase status -o env", {
      cwd: root,
      encoding: "utf8",
      stdio: ["pipe", "pipe", "pipe"],
      shell: true,
    });
    const parsed = parseEnv(text);
    const resolved =
      parsed.SECRET_KEY ||
      parsed.SERVICE_ROLE_KEY ||
      parsed.SUPABASE_SERVICE_ROLE_KEY;
    if (resolved) {
      parsed.SECRET_KEY = parsed.SECRET_KEY || resolved;
      parsed.SERVICE_ROLE_KEY = resolved;
      parsed.SUPABASE_SERVICE_ROLE_KEY = resolved;
    }
    return parsed;
  } catch (e) {
    console.error(
      "supabase status failed; set SUPABASE_URL and SECRET_KEY / SERVICE_ROLE_KEY",
    );
    process.exit(1);
  }
}

/** Minimal valid 1×1 PNG (68 bytes) for seed portrait placeholders (C4 / §15). */
const PNG_1X1 = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);

const SEED_PORTRAITS = [
  "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
  "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb",
];

const meta = JSON.parse(fs.readFileSync(metaPath, "utf8"));
if (!fs.existsSync(tonesDir)) {
  console.error(
    "Missing tools/audio-fixtures/seed-tones — run: pnpm db:seed-media-meta",
  );
  process.exit(1);
}

const env = loadStackEnv();
const baseUrl = (env.API_URL || env.SUPABASE_URL).replace(/\/$/, "");
const serviceKey = env.SERVICE_ROLE_KEY || env.SUPABASE_SERVICE_ROLE_KEY;

async function uploadObject(bucket, objectPath, body, contentType) {
  const url = `${baseUrl}/storage/v1/object/${bucket}/${objectPath}`;
  const res = await fetch(url, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${serviceKey}`,
      apikey: serviceKey,
      "Content-Type": contentType,
      "x-upsert": "true",
    },
    body,
  });
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`${objectPath}: ${res.status} ${text}`);
  }
}

function contentTypeForExt(ext) {
  if (ext === "wav") return "audio/wav";
  if (ext === "m4a") return "audio/mp4";
  if (ext === "json") return "application/json";
  return "application/octet-stream";
}

let uploaded = 0;
for (const entry of Object.values(meta.assets)) {
  const sha = entry.sha256;
  const ext = entry.ext || "wav";
  const localName = entry.file || `${sha}.${ext}`;
  const localPath = path.join(tonesDir, localName);
  if (!fs.existsSync(localPath)) {
    console.error(`missing file ${localPath}`);
    process.exit(1);
  }
  const storagePath = `${sha}.${ext}`;
  const body = fs.readFileSync(localPath);
  try {
    await uploadObject(
      "staging-audio",
      storagePath,
      body,
      contentTypeForExt(ext),
    );
  } catch (e) {
    console.error(String(e));
    process.exit(1);
  }
  uploaded += 1;
}
console.log(`seed-media-upload: ${uploaded} file(s) -> staging-audio`);

if (meta.landcover?.sha256 && meta.landcover?.file) {
  const lcPath = path.join(tonesDir, meta.landcover.file);
  if (!fs.existsSync(lcPath)) {
    console.error(`missing landcover file ${lcPath}`);
    process.exit(1);
  }
  const objectPath =
    meta.landcover.staging_path?.replace(/^staging-audio\//, "") ||
    `landcover/${meta.landcover.regionSlug}/${meta.landcover.sha256}.json`;
  try {
    await uploadObject(
      "staging-audio",
      objectPath,
      fs.readFileSync(lcPath),
      "application/json",
    );
  } catch (e) {
    console.error(String(e));
    process.exit(1);
  }
  console.log(`seed-media-upload: landcover -> staging-audio/${objectPath}`);
}

let portraits = 0;
for (const sha of SEED_PORTRAITS) {
  const storagePath = `${sha}.png`;
  try {
    await uploadObject("staging-images", storagePath, PNG_1X1, "image/png");
  } catch (e) {
    console.error(String(e));
    process.exit(1);
  }
  portraits += 1;
}
console.log(`seed-media-upload: ${portraits} portrait(s) -> staging-images`);