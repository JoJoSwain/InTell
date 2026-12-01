import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { randomUUID, createHash } from "node:crypto";
import { execSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it, beforeAll } from "vitest";
import { GrovePack, PreviewManifest, RegionPack, canonicalJson } from "@intell/shared";
import { DEMO, supabaseEnv } from "./env";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../..");

const env = supabaseEnv();
const url = env.API_URL || env.SUPABASE_URL;
const serviceKey = env.SECRET_KEY;
const anonKey = env.PUBLISHABLE_KEY;
if (!url || !serviceKey || !anonKey) {
  throw new Error("supabase status missing keys — run supabase start");
}

const svc = createClient(url, serviceKey, {
  auth: { persistSession: false, autoRefreshToken: false },
});
const anon = createClient(url, anonKey, {
  auth: { persistSession: false, autoRefreshToken: false },
});

async function invoke(
  name: string,
  body: unknown,
  key: string = serviceKey!,
): Promise<Response> {
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
  };
  // Service secret: apikey only. Staff JWTs: Bearer only.
  if (key === serviceKey) {
    headers.apikey = key;
  } else {
    headers.Authorization = `Bearer ${key}`;
  }
  return fetch(`${url}/functions/v1/${name}`, {
    method: "POST",
    headers,
    body: JSON.stringify(body),
  });
}

async function invokeRaw(
  name: string,
  body: unknown,
  headers: Record<string, string>,
): Promise<Response> {
  return fetch(`${url}/functions/v1/${name}`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...headers,
    },
    body: JSON.stringify(body),
  });
}

function psql(sql: string): string {
  return execSync(
    `docker exec -i supabase_db_Replaceplace psql -U postgres -d postgres -v ON_ERROR_STOP=1 -t -A`,
    {
      encoding: "utf8",
      shell: true,
      input: sql,
      stdio: ["pipe", "pipe", "pipe"],
    },
  ).trim();
}

type JobRow = {
  id: string;
  kind: string;
  status: string;
  run_after: string | null;
  last_error: string | null;
  payload: Record<string, unknown> | null;
};

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function releaseIdFromPayload(payload: Record<string, unknown> | null): string | null {
  if (!payload) return null;
  const id = payload.release_id ?? payload.releaseId;
  return typeof id === "string" && id.length > 0 ? id : null;
}

/** publish_release / rebuild_pack rows that block finishing a release. */
async function blockingJobsForRelease(releaseId: string): Promise<JobRow[]> {
  const { data, error } = await svc
    .from("jobs")
    .select("id, kind, status, run_after, last_error, payload")
    .in("kind", ["publish_release", "rebuild_pack"])
    .in("status", ["queued", "running", "failed"]);
  if (error) throw new Error(error.message);
  return ((data ?? []) as JobRow[]).filter(
    (j) => releaseIdFromPayload(j.payload) === releaseId,
  );
}

async function listActiveJobs(): Promise<JobRow[]> {
  const { data, error } = await svc
    .from("jobs")
    .select("id, kind, status, run_after, last_error, payload")
    .in("status", ["queued", "running"]);
  if (error) throw new Error(error.message);
  return (data ?? []) as JobRow[];
}

function formatBlockingJob(job: JobRow | undefined): string {
  if (!job) return "none";
  return (
    `${job.kind} id=${job.id} status=${job.status}` +
    ` run_after=${job.run_after ?? "null"}` +
    ` last_error=${job.last_error ?? "null"}`
  );
}

/**
 * Drain the job queue until idle, or until a target release is published/failed
 * (or has no blocking rebuild_pack / publish_release work left).
 * Honors run_after with short waits instead of empty run-jobs spins.
 * Does not change production backoff — only how the test waits.
 */
async function drainJobs(opts: {
  releaseId?: string;
  timeoutMs?: number;
} = {}): Promise<void> {
  const timeoutMs = opts.timeoutMs ?? 180_000;
  const started = Date.now();
  const maxSleepMs = 5_000;

  while (Date.now() - started < timeoutMs) {
    if (opts.releaseId) {
      const { data: rel, error: relErr } = await svc
        .from("releases")
        .select("status")
        .eq("id", opts.releaseId)
        .single();
      if (relErr) throw new Error(relErr.message);
      if (rel?.status === "published" || rel?.status === "failed") {
        return;
      }

      const blocking = await blockingJobsForRelease(opts.releaseId);
      const live = blocking.filter(
        (j) => j.status === "queued" || j.status === "running",
      );
      if (live.length === 0) {
        // No live blockers: nudge run-jobs once (go-live / failed marking), then exit
        // if still nothing for this release.
        const nudge = await invoke("run-jobs", {});
        expect(nudge.status).toBe(200);
        const { data: after } = await svc
          .from("releases")
          .select("status")
          .eq("id", opts.releaseId)
          .single();
        if (after?.status === "published" || after?.status === "failed") {
          return;
        }
        const stillLive = (await blockingJobsForRelease(opts.releaseId)).filter(
          (j) => j.status === "queued" || j.status === "running",
        );
        if (stillLive.length === 0) {
          // Terminal for drain purposes: published/failed not reached, but nothing
          // left to run for this release (caller asserts status).
          return;
        }
      }
    }

    const active = await listActiveJobs();
    if (active.length === 0) {
      if (!opts.releaseId) return;
      await sleep(100);
      continue;
    }

    const now = Date.now();
    const runnable = active.filter((j) => {
      if (j.status === "running") return true;
      if (!j.run_after) return true;
      return Date.parse(j.run_after) <= now;
    });
    const deferred = active.filter((j) => {
      if (j.status !== "queued" || !j.run_after) return false;
      return Date.parse(j.run_after) > now;
    });

    if (runnable.length > 0) {
      const res = await invoke("run-jobs", {});
      expect(res.status).toBe(200);
      continue;
    }

    if (deferred.length > 0) {
      const nextAt = Math.min(...deferred.map((j) => Date.parse(j.run_after!)));
      const waitMs = Math.min(maxSleepMs, Math.max(50, nextAt - Date.now()));
      await sleep(waitMs);
      continue;
    }

    return;
  }

  const releaseId = opts.releaseId;
  let status = "unknown";
  let blocking: JobRow[] = [];
  if (releaseId) {
    const { data: rel } = await svc
      .from("releases")
      .select("status")
      .eq("id", releaseId)
      .single();
    status = rel?.status ?? "missing";
    blocking = await blockingJobsForRelease(releaseId);
  } else {
    blocking = await listActiveJobs();
  }
  const top =
    blocking.find((j) => j.status === "failed") ??
    blocking.find((j) => j.status === "running") ??
    blocking[0];
  throw new Error(
    `drainJobs timed out after ${timeoutMs}ms` +
      (releaseId ? ` release=${releaseId} status=${status}` : "") +
      ` blocking=${formatBlockingJob(top)}` +
      (blocking.length > 1 ? ` (+${blocking.length - 1} more)` : ""),
  );
}

async function fetchLiveGrovePack(groveId: string = DEMO.groveId): Promise<{
  pack: unknown;
  version: number;
  path: string;
  contentSha: string | null;
  releaseId: string | null;
}> {
  const { data: build, error } = await svc
    .from("pack_builds")
    .select("*")
    .eq("scope", "grove")
    .eq("scope_id", groveId)
    .eq("live", true)
    .order("id", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error || !build) throw new Error(`no live grove pack: ${error?.message}`);
  const { data: blob, error: dl } = await svc.storage
    .from("public-media")
    .download(build.manifest_path);
  if (dl || !blob) throw new Error(`download ${build.manifest_path}: ${dl?.message}`);
  const text = await blob.text();
  return {
    pack: JSON.parse(text),
    version: build.version,
    path: build.manifest_path,
    contentSha: build.content_sha256,
    releaseId: build.release_id,
  };
}

async function fetchLiveRegionPack(): Promise<{
  pack: unknown;
  version: number;
}> {
  const { data: build, error } = await svc
    .from("pack_builds")
    .select("*")
    .eq("scope", "region")
    .eq("scope_id", DEMO.regionId)
    .eq("live", true)
    .order("id", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error || !build) throw new Error(`no live region pack: ${error?.message}`);
  const { data: blob, error: dl } = await svc.storage
    .from("public-media")
    .download(build.manifest_path);
  if (dl || !blob) throw new Error(dl?.message ?? "download failed");
  return { pack: JSON.parse(await blob!.text()), version: build.version };
}

async function indexGroveVersion(groveId: string): Promise<number | null> {
  const { data, error } = await anon.rpc("get_pack_index");
  if (error) throw new Error(error.message);
  const rows = data as { scope: string; id: string; version: number }[];
  const row = rows.find((r) => r.scope === "grove" && r.id === groveId);
  return row?.version ?? null;
}

async function copyReleaseItems(fromReleaseId: string, toReleaseId: string): Promise<void> {
  const { data, error } = await svc
    .from("release_items")
    .select("entity, entity_id")
    .eq("release_id", fromReleaseId);
  if (error) throw new Error(error.message);
  if (!data?.length) throw new Error("no release_items to copy");
  const { error: ins } = await svc.from("release_items").insert(
    data.map((row) => ({
      release_id: toReleaseId,
      entity: row.entity,
      entity_id: row.entity_id,
    })),
  );
  if (ins) throw new Error(ins.message);
}

async function ensureEditor(): Promise<{ client: SupabaseClient; jwt: string }> {
  const email = `m3a-editor-${Date.now()}@test.local`;
  const password = "test-password-editor-1";
  const { data: created, error } = await svc.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
  });
  if (error || !created.user) throw new Error(error?.message ?? "createUser");
  const { error: staffErr } = await svc.from("staff").insert({
    user_id: created.user.id,
    display_name: "M3a Editor",
    role: "editor",
    active: true,
  });
  if (staffErr) throw new Error(`staff insert: ${staffErr.message}`);

  const authClient = createClient(url!, anonKey!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: session, error: signErr } = await authClient.auth.signInWithPassword({
    email,
    password,
  });
  if (signErr || !session.session) throw new Error(signErr?.message ?? "signIn");
  const jwt = session.session.access_token;

  const { data: ok, error: roleErr } = await authClient.rpc("fn_is_editor_or_admin");
  if (roleErr || !ok) {
    throw new Error(`editor gate failed: ${roleErr?.message ?? ok}`);
  }

  const client = createClient(url!, anonKey!, {
    global: { headers: { Authorization: `Bearer ${jwt}` } },
    auth: { persistSession: false },
  });
  return { client, jwt };
}

async function livePackReadable(groveId: string): Promise<boolean> {
  const { data: build } = await svc
    .from("pack_builds")
    .select("manifest_path")
    .eq("scope", "grove")
    .eq("scope_id", groveId)
    .eq("live", true)
    .order("id", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (!build?.manifest_path) return false;
  const { data, error } = await svc.storage
    .from("public-media")
    .download(build.manifest_path as string);
  return !error && !!data;
}

type PackAssetRef = { sha: string; ext: string; kind: string };

async function assetsFromLivePack(
  scope: "grove" | "region",
  scopeId: string,
): Promise<PackAssetRef[] | null> {
  const { data: build } = await svc
    .from("pack_builds")
    .select("manifest_path, asset_hashes")
    .eq("scope", scope)
    .eq("scope_id", scopeId)
    .eq("live", true)
    .order("id", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (!build?.manifest_path) return null;
  const { data: blob, error } = await svc.storage
    .from("public-media")
    .download(build.manifest_path as string);
  if (error || !blob) return null;
  const pack = JSON.parse(await blob.text()) as {
    assets?: { sha: string; ext: string; kind?: string }[];
  };
  if (Array.isArray(pack.assets) && pack.assets.length > 0) {
    return pack.assets.map((a) => ({
      sha: a.sha,
      ext: a.ext,
      kind: a.kind ?? "unknown",
    }));
  }
  // Fallback: hashes on the build row (ext looked up below by path convention).
  const hashes = (build.asset_hashes as string[] | null) ?? [];
  return hashes.map((sha) => ({ sha, ext: "bin", kind: "hash-only" }));
}

async function missingPublicMediaAssets(
  assets: PackAssetRef[],
): Promise<string[]> {
  const missing: string[] = [];
  for (const a of assets) {
    let prefix = "a";
    let ext = a.ext;
    if (a.kind === "hash-only" || ext === "bin") {
      const { data: audio } = await svc
        .from("audio_assets")
        .select("ext")
        .eq("sha256", a.sha)
        .maybeSingle();
      if (audio?.ext) {
        prefix = "a";
        ext = audio.ext as string;
      } else {
        const { data: image } = await svc
          .from("image_assets")
          .select("ext")
          .eq("sha256", a.sha)
          .maybeSingle();
        if (image?.ext) {
          prefix = "i";
          ext = image.ext as string;
        } else {
          missing.push(`${a.sha} (no audio/image row)`);
          continue;
        }
      }
    } else {
      prefix = a.kind === "image" || ext === "png" || ext === "jpg" || ext === "jpeg" || ext === "webp"
        ? "i"
        : "a";
    }
    const path = `${prefix}/${a.sha}.${ext}`;
    const { error } = await anon.storage.from("public-media").download(path);
    if (error) missing.push(path);
  }
  return missing;
}

async function ensureLivePackAssetsInPublic(
  timeoutMs: number,
  started: number,
): Promise<void> {
  const scopes: { scope: "grove" | "region"; id: string; label: string }[] = [
    { scope: "grove", id: DEMO.groveId, label: "demo grove" },
    { scope: "grove", id: DEMO.secondGroveId, label: "second grove" },
    { scope: "region", id: DEMO.regionId, label: "region" },
  ];

  let missing: string[] = [];
  for (const s of scopes) {
    const assets = await assetsFromLivePack(s.scope, s.id);
    if (!assets) {
      missing.push(`${s.label}: no live pack`);
      continue;
    }
    const miss = await missingPublicMediaAssets(assets);
    for (const m of miss) missing.push(`${s.label}: ${m}`);
  }
  if (missing.length === 0) return;

  // Force one rebuild + drain so copyPackAssets can heal from staging.
  if (Date.now() - started < timeoutMs) {
    const rebuilds = await Promise.all([
      invoke("build-pack", {
        grove_id: DEMO.groveId,
        reason: "integration-ensure-public-assets",
      }),
      invoke("build-pack", {
        grove_id: DEMO.secondGroveId,
        reason: "integration-ensure-public-assets",
      }),
      invoke("build-pack", {
        region_id: DEMO.regionId,
        reason: "integration-ensure-public-assets",
      }),
    ]);
    for (const r of rebuilds) {
      if (!r.ok) {
        throw new Error(
          `ensure public assets: build-pack failed (${r.status}): ${await r.text()}`,
        );
      }
    }
    await drainJobs();
  }

  missing = [];
  for (const s of scopes) {
    const assets = await assetsFromLivePack(s.scope, s.id);
    if (!assets) {
      missing.push(`${s.label}: no live pack`);
      continue;
    }
    const miss = await missingPublicMediaAssets(assets);
    for (const m of miss) missing.push(`${s.label}: ${m}`);
  }
  if (missing.length > 0) {
    throw new Error(
      `live pack assets missing from public-media after seed-media-upload + rebuild: ${missing.slice(0, 8).join("; ")}${missing.length > 8 ? ` (+${missing.length - 8} more)` : ""}`,
    );
  }
}

async function waitForPublishedSeed(timeoutMs = 180_000): Promise<void> {
  const started = Date.now();
  let bootstrapped = false;
  while (Date.now() - started < timeoutMs) {
    await drainJobs();
    const { data: rel } = await svc
      .from("releases")
      .select("status")
      .eq("id", DEMO.publishedReleaseId)
      .single();
    const readable =
      (await livePackReadable(DEMO.groveId)) &&
      (await livePackReadable(DEMO.secondGroveId));
    if (rel?.status === "published" && readable) {
      await ensureLivePackAssetsInPublic(timeoutMs, started);
      return;
    }

    // After backup restore, pack_builds rows may exist while storage objects do not.
    if (!bootstrapped || rel?.status === "publishing" || !readable) {
      bootstrapped = true;
      await invoke("build-pack", {
        grove_id: DEMO.groveId,
        release_id: DEMO.publishedReleaseId,
        reason: "integration-bootstrap",
      });
      await invoke("build-pack", {
        grove_id: DEMO.secondGroveId,
        release_id: DEMO.publishedReleaseId,
        reason: "integration-bootstrap",
      });
      await invoke("build-pack", {
        region_id: DEMO.regionId,
        release_id: DEMO.publishedReleaseId,
        reason: "integration-bootstrap",
      });
      await invoke("run-jobs", {});
    }
  }
  const { data: rel } = await svc
    .from("releases")
    .select("status")
    .eq("id", DEMO.publishedReleaseId)
    .single();
  throw new Error(
    `seed release ${DEMO.publishedReleaseId} not ready (status=${rel?.status}); run db reset and supabase functions serve`,
  );
}

describe.sequential("M3a pack integration", () => {
  beforeAll(async () => {
    // Re-upload seed tones/portraits: purge/reconcile or a fresh DB wipe can
    // empty staging while pack_builds still point at those shas.
    execSync("node tools/seed-media-upload.mjs", {
      cwd: repoRoot,
      env: process.env,
      stdio: "inherit",
    });
    await waitForPublishedSeed();
  }, 240_000);

  it("demo grove pack validates (schema 4) with opening/journeys/homeGroveId", async () => {
    const { pack } = await fetchLiveGrovePack();
    const parsed = GrovePack.parse(pack);
    expect(parsed.schema).toBe(4);
    expect(parsed.grove.boundary.type).toBe("MultiPolygon");
    expect(
      parsed.crossGroveLinks.some(
        (link) =>
          link.direction === "unlocks" &&
          link.fragmentId === DEMO.frag1Id &&
          link.otherFragmentId === DEMO.bridgeFragmentId,
      ),
    ).toBe(true);
    expect(parsed.grove.openingFragmentId).toBe(DEMO.frag1Id);
    expect(parsed.grove.journeys.walk?.en).toMatch(/TEST walk/i);
    expect(parsed.grove.journeys.bike?.en).toMatch(/TEST bike/i);
    expect(parsed.grove.journeys.transit?.en).toMatch(/TEST transit/i);
    expect((parsed.grove as { accessNotes?: unknown }).accessNotes).toBeUndefined();
    expect(parsed.characters.length).toBeGreaterThan(0);
    for (const c of parsed.characters) {
      expect(c.homeGroveId).toBeTruthy();
      expect(c.portraitSha).toMatch(/^[a-f0-9]{64}$/);
      expect(c.portraitAlt.en).toBeTruthy();
    }
    const frag9 = parsed.fragments.find((f) => f.id === DEMO.frag9Id);
    expect(frag9?.visibility).toBe("physical");
    expect(frag9?.lat).toBeDefined();
    expect(frag9?.lng).toBeDefined();
    expect(frag9?.radiusM).toBeUndefined();
    expect(frag9?.markerHash).toMatch(/^[a-f0-9]{64}$/);
    expect(JSON.stringify(pack)).not.toMatch(/DEM00001|markerCode|marker_code/i);
    expect(JSON.stringify(pack)).not.toMatch(/storyNotes|writer_notes|accessNotes/i);
    expect(JSON.stringify(pack)).not.toMatch(/"drive"/);
  });

  it("asset URLs resolve for pack assets", async () => {
    const { pack } = await fetchLiveGrovePack();
    const parsed = GrovePack.parse(pack);
    for (const a of parsed.assets.slice(0, 8)) {
      const prefix = a.kind === "image" ? "i" : "a";
      const path = `${prefix}/${a.sha}.${a.ext}`;
      const { data, error } = await anon.storage.from("public-media").download(path);
      expect(error, path).toBeNull();
      expect(data).toBeTruthy();
    }
  });

  it("region pack validates (schema 3, seed landcover present)", async () => {
    const { pack } = await fetchLiveRegionPack();
    const parsed = RegionPack.parse(pack);
    expect(parsed.schema).toBe(3);
    expect(parsed.chronicles.characters.length).toBeGreaterThan(0);
    // M7-A1 seeds a synthetic local landcover grid (not NLCD / not Replaceplace).
    expect(parsed.landcover?.gridSha).toBe(
      "9d2c2a358bcd4e6dfd0dfb40f56c692ba1ee6ed9d134dc91722c6cdc42ef00e8",
    );
    expect(parsed.landcover?.h3Resolution).toBe(9);
    expect(parsed.landcover?.classes.some((c) => c.profileSlug === "forest")).toBe(
      true,
    );
  });

  it("M8 chronicles: meetable carded characters, intro order, retired kept, draft omitted", async () => {
    const rebuild = await invoke("build-pack", {
      region_id: DEMO.regionId,
      reason: "m8-chronicles",
    });
    expect(rebuild.ok).toBe(true);
    await drainJobs();

    const { pack } = await fetchLiveRegionPack();
    const parsed = RegionPack.parse(pack);
    expect(parsed.schema).toBe(3);
    const chars = parsed.chronicles.characters;
    expect(chars.map((c) => c.id)).toContain(DEMO.charRiverId);
    const river = chars.find((c) => c.id === DEMO.charRiverId)!;
    expect(river.cardDescription.en).toBeTruthy();
    expect(river.highlights.length).toBeGreaterThan(0);
    expect(river.portraitSha).toBeTruthy();
    const riverIdx = chars.findIndex((c) => c.id === DEMO.charRiverId);
    const keeperIdx = chars.findIndex(
      (c) => c.id === "aaaaaaaa-bbbb-4ccc-8ddd-000000000021",
    );
    if (keeperIdx >= 0) expect(riverIdx).toBeLessThan(keeperIdx);

    // C1: mark a highlight fragment retired in its published snapshot; omit a draft one.
    const { data: frag4Snap } = await svc
      .from("published_snapshots")
      .select("data")
      .eq("entity", "fragment")
      .eq("entity_id", DEMO.frag4Id)
      .single();
    const frag4Data = frag4Snap!.data as Record<string, unknown>;
    await svc.from("published_snapshots").upsert(
      {
        entity: "fragment",
        entity_id: DEMO.frag4Id,
        release_id: DEMO.publishedReleaseId,
        data: { ...frag4Data, status: "retired" },
        published_at: new Date().toISOString(),
      },
      { onConflict: "entity,entity_id" },
    );

    const draftFragId = "aaaaaaaa-bbbb-4ccc-8ddd-ffff000008a1";
    const { data: charSnap } = await svc
      .from("published_snapshots")
      .select("data")
      .eq("entity", "character")
      .eq("entity_id", DEMO.charRiverId)
      .single();
    const charData = charSnap!.data as {
      highlights?: { slot: number; fragmentId: string; title: { en: string } }[];
    };
    await svc.from("published_snapshots").upsert(
      {
        entity: "character",
        entity_id: DEMO.charRiverId,
        release_id: DEMO.publishedReleaseId,
        data: {
          ...charData,
          highlights: [
            {
              slot: 1,
              fragmentId: DEMO.frag1Id,
              title: { en: "At the gate" },
            },
            {
              slot: 2,
              fragmentId: DEMO.frag4Id,
              title: { en: "Among the reeds" },
            },
            {
              slot: 3,
              fragmentId: draftFragId,
              title: { en: "Draft only" },
            },
          ],
        },
        published_at: new Date().toISOString(),
      },
      { onConflict: "entity,entity_id" },
    );
    // Draft fragment snapshot (status draft) so builder can see it and omit it.
    await svc.from("published_snapshots").upsert(
      {
        entity: "fragment",
        entity_id: draftFragId,
        release_id: DEMO.publishedReleaseId,
        data: {
          id: draftFragId,
          groveId: DEMO.groveId,
          tier: "leaf",
          isEnding: false,
          title: { en: "draft" },
          teaser: { en: "draft teaser" },
          location: { type: "Point", coordinates: [-111.928, 40.961] },
          visibility: "standard",
          storyOrder: 990,
          status: "draft",
          requires: [],
          threadIds: [],
          characters: [],
        },
        published_at: new Date().toISOString(),
      },
      { onConflict: "entity,entity_id" },
    );

    const rebuild2 = await invoke("build-pack", {
      region_id: DEMO.regionId,
      reason: "m8-chronicles-c1",
    });
    expect(rebuild2.ok).toBe(true);
    await drainJobs();

    const after = RegionPack.parse((await fetchLiveRegionPack()).pack);
    const riverAfter = after.chronicles.characters.find(
      (c) => c.id === DEMO.charRiverId,
    )!;
    expect(
      riverAfter.highlights.find((h) => h.fragmentId === DEMO.frag4Id)?.retired,
    ).toBe(true);
    expect(
      riverAfter.highlights.some((h) => h.fragmentId === draftFragId),
    ).toBe(false);

    // Restore snapshots for later tests
    await svc.from("published_snapshots").upsert(
      {
        entity: "fragment",
        entity_id: DEMO.frag4Id,
        release_id: DEMO.publishedReleaseId,
        data: { ...frag4Data, status: "published" },
        published_at: new Date().toISOString(),
      },
      { onConflict: "entity,entity_id" },
    );
    await svc
      .from("published_snapshots")
      .delete()
      .eq("entity", "fragment")
      .eq("entity_id", draftFragId);
  }, 180_000);

  it("M8 C2: publishing a carded character enqueues region rebuild_pack", async () => {
    const releaseId = "aaaaaaaa-bbbb-4ccc-8ddd-ffff000008b1";
    await svc.from("releases").upsert({
      id: releaseId,
      name: "M8 C2 region rebuild",
      status: "draft",
    });
    await svc.from("release_items").delete().eq("release_id", releaseId);
    await svc.from("release_items").insert({
      release_id: releaseId,
      entity: "character",
      entity_id: DEMO.charRiverId,
    });

    const { data: commit, error } = await svc.rpc("fn_publish_commit", {
      p_release_id: releaseId,
    });
    expect(error).toBeNull();
    expect((commit as { ok?: boolean })?.ok).toBe(true);

    const { data: jobs } = await svc
      .from("jobs")
      .select("id, payload")
      .eq("kind", "rebuild_pack")
      .contains("payload", { region_id: DEMO.regionId, release_id: releaseId });
    expect((jobs ?? []).length).toBeGreaterThan(0);
    await drainJobs();
  }, 120_000);

  it("region pack carries landcover.gridSha after sha upload + rebuild", async () => {
    const gridJson = JSON.stringify({
      h3Resolution: 9,
      cells: { "8928308280fffff": 90 },
    });
    const gridSha = createHash("sha256").update(gridJson, "utf8").digest("hex");
    const objectPath = `landcover/wasatch-front/${gridSha}.json`;
    const { error: upErr } = await svc.storage
      .from("staging-audio")
      .upload(objectPath, new TextEncoder().encode(gridJson), {
        contentType: "application/json",
        upsert: true,
      });
    expect(upErr).toBeNull();

    // Replace the seed synthetic grid with a test upload + rebuild.
    const { error: upsertErr } = await svc.from("landcover_grids").upsert(
      {
        region_id: DEMO.regionId,
        h3_resolution: 9,
        sha: gridSha,
        file_path: `staging-audio/${objectPath}`,
        source: "pack-integration landcover sha test",
        version: 1,
        generated_at: new Date().toISOString(),
      },
      { onConflict: "region_id" },
    );
    expect(upsertErr).toBeNull();

    const rebuild = await invoke("build-pack", {
      region_id: DEMO.regionId,
      reason: "landcover-sha",
    });
    expect(rebuild.ok).toBe(true);
    await drainJobs();

    const { pack } = await fetchLiveRegionPack();
    const parsed = RegionPack.parse(pack);
    expect(parsed.landcover?.gridSha).toBe(gridSha);
    expect(parsed.landcover?.h3Resolution).toBe(9);

    const { data: pub, error: pubErr } = await anon.storage
      .from("public-media")
      .download(`landcover/${gridSha}.json`);
    expect(pubErr).toBeNull();
    expect(pub).toBeTruthy();
  }, 120_000);

  it("get_pack_index lists only live groves with opening points", async () => {
    const { data, error } = await anon.rpc("get_pack_index");
    expect(error).toBeNull();
    const rows = data as {
      scope: string;
      id: string;
      version: number;
      opening?: { lat: number; lng: number };
    }[];
    expect(rows.some((r) => r.scope === "grove" && r.id === DEMO.groveId)).toBe(true);
    expect(rows.some((r) => r.scope === "grove" && r.id === DEMO.secondGroveId)).toBe(
      true,
    );
    for (const groveId of [DEMO.groveId, DEMO.secondGroveId]) {
      const row = rows.find((r) => r.scope === "grove" && r.id === groveId);
      const live = await fetchLiveGrovePack(groveId);
      expect(row?.version).toBe(live.version);
      expect(row?.opening?.lat).toBeTypeOf("number");
      expect(row?.opening?.lng).toBeTypeOf("number");
      const parsed = GrovePack.parse(live.pack);
      const frag = parsed.fragments.find(
        (f) => f.id === parsed.grove.openingFragmentId,
      );
      expect(row?.opening?.lat).toBe(frag?.lat);
      expect(row?.opening?.lng).toBe(frag?.lng);
    }
  });

  it("contingency bumps contingencyRevisionNo; changeTeaser and otherTimeHint present", async () => {
    const { pack } = await fetchLiveGrovePack();
    const parsed = GrovePack.parse(pack);
    const frag4Rev = parsed.revisions.find((r) => r.id === DEMO.frag4Rev2Id);
    const frag10Rev = parsed.revisions.find((r) => r.id === DEMO.frag10R2Id);
    expect(frag4Rev?.changeKind).toBe("correction");
    expect(frag4Rev?.contingencyRevisionNo).toBe(1);
    expect(frag4Rev?.changeTeaser).toBeUndefined();
    expect(frag10Rev?.changeKind).toBe("contingency");
    expect(frag10Rev?.contingencyRevisionNo).toBe(2);
    expect(frag10Rev?.changeTeaser?.en).toMatch(/TEST change teaser/i);
    const frag1 = parsed.revisions.find((r) => r.fragmentId === DEMO.frag1Id);
    expect(frag1?.versions.some((v) => !!v.otherTimeHint?.en)).toBe(true);
  });

  it("second grove lists cross-grove externalPrerequisites for Farmington frag1", async () => {
    const { pack } = await fetchLiveGrovePack(DEMO.secondGroveId);
    const parsed = GrovePack.parse(pack);
    expect(parsed.schema).toBe(4);
    expect(
      parsed.crossGroveLinks.some(
        (link) =>
          link.direction === "requires" &&
          link.fragmentId === DEMO.bridgeFragmentId &&
          link.otherFragmentId === DEMO.frag1Id &&
          link.otherGroveId === DEMO.groveId,
      ),
    ).toBe(true);
    const ext = parsed.externalPrerequisites.find((e) => e.fragmentId === DEMO.frag1Id);
    expect(ext).toBeDefined();
    expect(ext?.groveId).toBe(DEMO.groveId);
    // Seed starts at 1; later contingency releases may raise it — still a number ≥ 1.
    expect(ext?.contingencyRevisionNo).toBeGreaterThanOrEqual(1);
  });

  it("portrait images are public in storage after publish reconcile", async () => {
    for (const sha of [DEMO.portraitASha, DEMO.portraitBSha]) {
      const { data: row } = await svc
        .from("image_assets")
        .select("is_public")
        .eq("sha256", sha)
        .single();
      expect(row?.is_public).toBe(true);
      const path = `i/${sha}.png`;
      const { data, error } = await anon.storage.from("public-media").download(path);
      expect(error, path).toBeNull();
      expect(data).toBeTruthy();
    }
    const { pack } = await fetchLiveGrovePack();
    const parsed = GrovePack.parse(pack);
    expect(parsed.characters.some((c) => c.portraitSha === DEMO.portraitASha)).toBe(true);
  });

  it("no-op rebuild: content_sha256 equal, version unchanged", async () => {
    // Align live pack with current projection first (seed/go-live may lag).
    const sync = await invoke("build-pack", {
      grove_id: DEMO.groveId,
      reason: "sync-before-noop",
    });
    expect(sync.ok).toBe(true);
    await drainJobs();

    const before = await fetchLiveGrovePack();
    const res = await invoke("build-pack", {
      grove_id: DEMO.groveId,
      reason: "noop",
    });
    const body = await res.json();
    expect(res.ok).toBe(true);
    const after = await fetchLiveGrovePack();
    expect(after.contentSha).toBe(before.contentSha);
    expect(after.version).toBe(before.version);
    expect(JSON.stringify(body)).toMatch(/noop|true/);
    const digest = (s: string) =>
      createHash("sha256").update(s, "utf8").digest("hex");
    const bodyA = { ...(after.pack as object) } as Record<string, unknown>;
    delete bodyA.packVersion;
    delete bodyA.builtAt;
    expect(digest(canonicalJson(bodyA))).toBe(before.contentSha);
  }, 120_000);

  it("forged service_role JWT is rejected by internal functions", async () => {
    const header = Buffer.from(
      JSON.stringify({ alg: "none", typ: "JWT" }),
    ).toString("base64url");
    const payload = Buffer.from(
      JSON.stringify({
        role: "service_role",
        iss: "supabase",
        ref: "forged",
      }),
    ).toString("base64url");
    const forged = `${header}.${payload}.fakesig`;

    for (const name of ["build-pack", "purge-assets", "run-jobs"] as const) {
      const body =
        name === "build-pack"
          ? { grove_id: DEMO.groveId, reason: "forged" }
          : {};
      const res = await invoke(name, body, forged);
      expect([401, 403].includes(res.status), `${name} → ${res.status}`).toBe(true);
    }
    expect((await invoke("run-jobs", {})).status).toBe(200);
  }, 60_000);

  it("M3f: service functions refuse missing/wrong/publishable/staff credentials", async () => {
    const { jwt: editorJwt } = await ensureEditor();
    const wrong = "sb_secret_definitely-not-a-real-key";

    for (const name of ["build-pack", "purge-assets", "run-jobs"] as const) {
      const body =
        name === "build-pack"
          ? { grove_id: DEMO.groveId, reason: "m3f-auth" }
          : {};

      const missing = await invokeRaw(name, body, {});
      expect(missing.status, `${name} no key`).toBe(401);

      const badApi = await invokeRaw(name, body, { apikey: wrong });
      expect(badApi.status, `${name} wrong apikey`).toBe(403);

      const badBearer = await invokeRaw(name, body, {
        Authorization: `Bearer ${wrong}`,
      });
      expect(badBearer.status, `${name} bearer only`).toBe(401);

      const publishable = await invokeRaw(name, body, {
        apikey: anonKey!,
      });
      expect(publishable.status, `${name} publishable`).toBe(403);

      // K1: service callers use apikey only — a staff JWT without apikey is
      // the same as a missing service key (401), not a wrong-key 403.
      const staff = await invokeRaw(name, body, {
        Authorization: `Bearer ${editorJwt}`,
      });
      expect(staff.status, `${name} staff JWT`).toBe(401);

      const okApi = await invokeRaw(name, body, { apikey: serviceKey! });
      expect(okApi.status, `${name} secret apikey`).toBe(200);
    }
  }, 120_000);

  it("M3f: publish accepts editor JWT and service key; refuses writer and empty", async () => {
    const noCred = await invokeRaw("publish", { releaseId: DEMO.draftReleaseId }, {});
    expect(noCred.status).toBe(401);

    // Nonexistent release: proves service auth, avoids mutating demo draft.
    const missingRelease = "00000000-0000-4000-8000-000000000099";
    const serviceOk = await invokeRaw(
      "publish",
      { releaseId: missingRelease },
      { apikey: serviceKey! },
    );
    expect([401, 403].includes(serviceOk.status), `service → ${serviceOk.status}`).toBe(
      false,
    );

    const writerEmail = `m3a-writer-${Date.now()}@test.local`;
    const password = "test-password-writer-1";
    const { data: w, error: wErr } = await svc.auth.admin.createUser({
      email: writerEmail,
      password,
      email_confirm: true,
    });
    if (wErr || !w.user) throw new Error(wErr?.message ?? "writer create");
    const { error: staffErr } = await svc.from("staff").insert({
      user_id: w.user.id,
      display_name: "M3a Writer",
      role: "writer",
      active: true,
    });
    if (staffErr) throw new Error(staffErr.message);

    const writerAuth = createClient(url!, anonKey!, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const { data: wSession, error: wSign } = await writerAuth.auth.signInWithPassword({
      email: writerEmail,
      password,
    });
    if (wSign || !wSession.session) throw new Error(wSign?.message ?? "writer signIn");
    const writerJwt = wSession.session.access_token;

    const denied = await invoke(
      "publish",
      { releaseId: DEMO.draftReleaseId },
      writerJwt,
    );
    expect(denied.status).toBe(403);

    const { jwt: editorJwt } = await ensureEditor();
    const allowed = await invoke("publish", { release_id: DEMO.draftReleaseId }, editorJwt);
    expect(allowed.status).not.toBe(403);
    expect(allowed.status).not.toBe(401);
  }, 60_000);

  it("M3f: fn_call_run_jobs → pg_net → run-jobs returns 200", async () => {
    const beforeId = Number(psql("select coalesce(max(id), 0) from net._http_response;") || "0");
    psql("select public.fn_call_run_jobs();");

    let status: number | null = null;
    for (let i = 0; i < 40; i++) {
      const row = psql(
        `select status_code from net._http_response where id > ${beforeId} order by id desc limit 1;`,
      );
      if (row) {
        status = Number(row);
        if (status === 200) break;
      }
      await new Promise((r) => setTimeout(r, 500));
    }
    expect(status, "pg_net status_code for run-jobs").toBe(200);
  }, 60_000);

  it("staged edit does not leak into live pack until release includes it", async () => {
    const staged = `STAGED-${Date.now()}`;
    const { data: snapBefore } = await svc
      .from("published_snapshots")
      .select("data")
      .eq("entity", "fragment")
      .eq("entity_id", DEMO.frag1Id)
      .single();

    await svc
      .from("fragments")
      .update({ teaser: { en: staged } })
      .eq("id", DEMO.frag1Id);

    const { pack } = await fetchLiveGrovePack();
    const parsed = GrovePack.parse(pack);
    const frag = parsed.fragments.find((f) => f.id === DEMO.frag1Id);
    expect(frag?.teaser.en).not.toBe(staged);
    expect(frag?.teaser.en).toBe(
      (snapBefore?.data as { teaser?: { en?: string } })?.teaser?.en,
    );

    const { data: snapAfter } = await svc
      .from("published_snapshots")
      .select("data")
      .eq("entity", "fragment")
      .eq("entity_id", DEMO.frag1Id)
      .single();
    expect(snapAfter?.data).toEqual(snapBefore?.data);
  }, 60_000);

  it("staged journey edit does not change live pack until grove is released", async () => {
    const staged = `STAGED-JOURNEY-${Date.now()}`;
    const before = await fetchLiveGrovePack();
    const beforeParsed = GrovePack.parse(before.pack);
    const beforeWalk = beforeParsed.grove.journeys.walk?.en;

    await svc.from("grove_journeys").upsert({
      grove_id: DEMO.groveId,
      mode: "walk",
      passage: { en: staged },
    });

    const after = await fetchLiveGrovePack();
    const afterParsed = GrovePack.parse(after.pack);
    expect(afterParsed.grove.journeys.walk?.en).toBe(beforeWalk);
    expect(afterParsed.grove.journeys.walk?.en).not.toBe(staged);
    expect(after.contentSha).toBe(before.contentSha);

    // Restore so later releases that re-snapshot the grove keep seed copy.
    await svc.from("grove_journeys").upsert({
      grove_id: DEMO.groveId,
      mode: "walk",
      passage: {
        en: "TEST walk journey — on foot to the opening root.",
      },
    });
  }, 60_000);

  it("F1b: two pending release builds keep both manifests until go-live", async () => {
    const groveId = DEMO.groveId;
    const { data: snap } = await svc
      .from("published_snapshots")
      .select("data")
      .eq("entity", "grove")
      .eq("entity_id", groveId)
      .single();
    const base = { ...(snap?.data as Record<string, unknown>) };

    const releaseA = randomUUID();
    const releaseB = randomUUID();
    await svc.from("releases").insert([
      { id: releaseA, name: "integration f1b pending A", status: "draft" },
      { id: releaseB, name: "integration f1b pending B", status: "draft" },
    ]);

    await svc
      .from("published_snapshots")
      .update({ data: { ...base, name: { en: `F1bA-${Date.now()}` } } })
      .eq("entity", "grove")
      .eq("entity_id", groveId);
    const buildA = await invoke("build-pack", {
      grove_id: groveId,
      release_id: releaseA,
      reason: "f1b-pending-a",
    });
    expect(buildA.ok, await buildA.text()).toBe(true);

    const { data: pendingA } = await svc
      .from("pack_builds")
      .select("version, live, manifest_path")
      .eq("scope", "grove")
      .eq("scope_id", groveId)
      .eq("release_id", releaseA)
      .order("id", { ascending: false })
      .limit(1)
      .maybeSingle();
    expect(pendingA?.live).toBe(false);
    expect(pendingA?.manifest_path).toBeTruthy();

    await svc
      .from("published_snapshots")
      .update({ data: { ...base, name: { en: `F1bB-${Date.now()}` } } })
      .eq("entity", "grove")
      .eq("entity_id", groveId);
    const buildB = await invoke("build-pack", {
      grove_id: groveId,
      release_id: releaseB,
      reason: "f1b-pending-b",
    });
    expect(buildB.ok, await buildB.text()).toBe(true);

    const { data: pendingB } = await svc
      .from("pack_builds")
      .select("version, live, manifest_path")
      .eq("scope", "grove")
      .eq("scope_id", groveId)
      .eq("release_id", releaseB)
      .order("id", { ascending: false })
      .limit(1)
      .maybeSingle();
    expect(pendingB?.live).toBe(false);
    expect(pendingB?.version).toBeGreaterThan(pendingA!.version as number);

    // Second pending rebuild must not delete the first pending object.
    const { data: stillA, error: stillAErr } = await anon.storage
      .from("public-media")
      .download(pendingA!.manifest_path as string);
    expect(stillAErr, "first pending manifest deleted by second build").toBeNull();
    expect(stillA).toBeTruthy();
    const { data: blobB, error: errB } = await anon.storage
      .from("public-media")
      .download(pendingB!.manifest_path as string);
    expect(errB).toBeNull();
    expect(blobB).toBeTruthy();

    const { error: liveErr } = await svc.rpc("fn_release_go_live", {
      p_release_id: releaseA,
    });
    expect(liveErr).toBeNull();

    const { data: afterLive, error: afterLiveErr } = await anon.storage
      .from("public-media")
      .download(pendingA!.manifest_path as string);
    expect(afterLiveErr, "first release manifest missing after go-live").toBeNull();
    expect(afterLive).toBeTruthy();
  }, 240_000);

  it("F1: live manifest stays until superseded; retired file removed on next rebuild", async () => {
    const groveId = DEMO.groveId;
    const { data: indexBefore, error: idxErr } = await anon.rpc("get_pack_index");
    expect(idxErr).toBeNull();
    const liveRow = (
      indexBefore as { scope: string; id: string; manifestPath: string; version: number }[]
    ).find((r) => r.scope === "grove" && r.id === groveId);
    expect(liveRow?.manifestPath).toBeTruthy();
    const priorLivePath = liveRow!.manifestPath;
    const priorVersion = liveRow!.version;

    const { data: priorBlob, error: priorDl } = await anon.storage
      .from("public-media")
      .download(priorLivePath);
    expect(priorDl).toBeNull();
    expect(priorBlob).toBeTruthy();

    // Release-tagged (non-live) rebuild for a scope that already has a live pack.
    const releaseId = randomUUID();
    await svc.from("releases").insert({
      id: releaseId,
      name: "integration f1 live manifest",
      status: "draft",
    });
    await svc
      .from("groves")
      .update({ name: { en: `F1Keep-${Date.now()}` } })
      .eq("id", groveId);
    // Snapshot change so content_sha differs (packs read published_snapshots).
    const { data: snap } = await svc
      .from("published_snapshots")
      .select("data")
      .eq("entity", "grove")
      .eq("entity_id", groveId)
      .single();
    const snapData = {
      ...(snap?.data as Record<string, unknown>),
      name: { en: `F1Snap-${Date.now()}` },
    };
    await svc
      .from("published_snapshots")
      .update({ data: snapData })
      .eq("entity", "grove")
      .eq("entity_id", groveId);

    const buildRes = await invoke("build-pack", {
      grove_id: groveId,
      release_id: releaseId,
      reason: "f1-keep-live-manifest",
    });
    expect(buildRes.ok, await buildRes.text()).toBe(true);

    const { data: pending } = await svc
      .from("pack_builds")
      .select("version, live, manifest_path")
      .eq("scope", "grove")
      .eq("scope_id", groveId)
      .eq("release_id", releaseId)
      .order("id", { ascending: false })
      .limit(1)
      .maybeSingle();
    expect(pending?.live).toBe(false);
    expect(pending?.version).toBeGreaterThan(priorVersion);

    // Before go-live: index still points at the prior live manifest, and it must exist.
    const { data: indexMid } = await anon.rpc("get_pack_index");
    const midRow = (
      indexMid as { scope: string; id: string; manifestPath: string }[]
    ).find((r) => r.scope === "grove" && r.id === groveId);
    expect(midRow?.manifestPath).toBe(priorLivePath);
    const { data: midBlob, error: midDl } = await anon.storage
      .from("public-media")
      .download(priorLivePath);
    expect(midDl, "live manifest missing before go-live").toBeNull();
    expect(midBlob).toBeTruthy();
    const { data: pendingBlob, error: pendingDl } = await anon.storage
      .from("public-media")
      .download(pending!.manifest_path as string);
    expect(pendingDl, "non-live release manifest should also exist").toBeNull();
    expect(pendingBlob).toBeTruthy();

    // Go-live this release's builds, then one more live rebuild to drop the retired file.
    const { error: liveErr } = await svc.rpc("fn_release_go_live", {
      p_release_id: releaseId,
    });
    expect(liveErr).toBeNull();

    await svc
      .from("published_snapshots")
      .update({
        data: {
          ...snapData,
          name: { en: `F1After-${Date.now()}` },
        },
      })
      .eq("entity", "grove")
      .eq("entity_id", groveId);

    const rebuild = await invoke("build-pack", {
      grove_id: groveId,
      reason: "f1-supersede-retired",
    });
    expect(rebuild.ok, await rebuild.text()).toBe(true);
    await drainJobs();

    const { data: gone, error: goneDl } = await anon.storage
      .from("public-media")
      .download(priorLivePath);
    expect(goneDl, "retired live manifest should be deleted after next rebuild").toBeTruthy();
    expect(gone).toBeNull();

    const after = await fetchLiveGrovePack(groveId);
    expect(after.path).not.toBe(priorLivePath);
    const { data: afterBlob, error: afterDl } = await anon.storage
      .from("public-media")
      .download(after.path);
    expect(afterDl).toBeNull();
    expect(afterBlob).toBeTruthy();
  }, 240_000);

  it("atomic go-live: index keeps prior live versions until publishing release completes", async () => {
    const releaseId = randomUUID();
    const vBefore1 = (await fetchLiveGrovePack(DEMO.groveId)).version;
    const vBefore2 = (await fetchLiveGrovePack(DEMO.secondGroveId)).version;

    await svc.from("releases").insert({
      id: releaseId,
      name: "integration atomic golive",
      status: "draft",
    });
    await copyReleaseItems(DEMO.publishedReleaseId, releaseId);

    await svc
      .from("groves")
      .update({ name: { en: `Golive-${Date.now()}` } })
      .eq("id", DEMO.groveId);
    await svc
      .from("groves")
      .update({ name: { en: `Nearby-${Date.now()}` } })
      .eq("id", DEMO.secondGroveId);

    const { jwt } = await ensureEditor();
    const pub = await invoke("publish", { releaseId }, jwt);
    expect(pub.ok, await pub.text()).toBe(true);

    const { data: rel } = await svc
      .from("releases")
      .select("status")
      .eq("id", releaseId)
      .single();
    expect(rel?.status).toBe("publishing");

    // Builds are created by rebuild_pack jobs; until drainJobs runs they may
    // not exist yet. Atomicity is: index stays on prior live versions while
    // the release is still publishing, then both groves advance together.
    const { count: queuedRebuilds } = await svc
      .from("jobs")
      .select("*", { count: "exact", head: true })
      .eq("kind", "rebuild_pack")
      .eq("status", "queued");
    expect((queuedRebuilds ?? 0) >= 2).toBe(true);
    expect(await indexGroveVersion(DEMO.groveId)).toBe(vBefore1);
    expect(await indexGroveVersion(DEMO.secondGroveId)).toBe(vBefore2);

    await drainJobs();

    const { data: releaseBuilds } = await svc
      .from("pack_builds")
      .select("live")
      .eq("release_id", releaseId);
    expect((releaseBuilds ?? []).length).toBeGreaterThan(0);
    expect((releaseBuilds ?? []).every((b) => b.live === true)).toBe(true);

    const { data: relAfter } = await svc
      .from("releases")
      .select("status")
      .eq("id", releaseId)
      .single();
    expect(relAfter?.status).toBe("published");

    const vAfter1 = (await fetchLiveGrovePack(DEMO.groveId)).version;
    const vAfter2 = (await fetchLiveGrovePack(DEMO.secondGroveId)).version;
    expect(vAfter1).toBeGreaterThanOrEqual(vBefore1);
    expect(vAfter2).toBeGreaterThanOrEqual(vBefore2);
    expect(await indexGroveVersion(DEMO.groveId)).toBe(vAfter1);
    expect(await indexGroveVersion(DEMO.secondGroveId)).toBe(vAfter2);
  }, 240_000);

  it("Farmington frag1 contingency bumps externalPrerequisites on second grove", async () => {
    const releaseId = randomUUID();
    const newRevId = randomUUID();
    const extBefore = GrovePack.parse(
      (await fetchLiveGrovePack(DEMO.secondGroveId)).pack,
    ).externalPrerequisites.find((e) => e.fragmentId === DEMO.frag1Id);
    expect(extBefore?.contingencyRevisionNo).toBeGreaterThanOrEqual(1);

    const { data: versions } = await svc
      .from("revision_versions")
      .select("language, time_window, narration_asset_id, transcript")
      .eq("revision_id", DEMO.frag1RevId)
      .limit(1);
    const v0 = versions?.[0];
    if (!v0) throw new Error("frag1 rev1 version missing");

    const { data: maxRev } = await svc
      .from("fragment_revisions")
      .select("revision_no")
      .eq("fragment_id", DEMO.frag1Id)
      .order("revision_no", { ascending: false })
      .limit(1)
      .maybeSingle();
    const nextNo = (maxRev?.revision_no ?? 1) + 1;

    const { error: revInsErr } = await svc.from("fragment_revisions").insert({
      id: newRevId,
      fragment_id: DEMO.frag1Id,
      revision_no: nextNo,
      status: "draft",
      change_kind: "contingency",
      change_note: "integration contingency r2",
      change_teaser: {
        en: "TEST change teaser — frag1 contingency after revision 1.",
      },
    });
    if (revInsErr) throw new Error(`frag1 contingency rev insert: ${revInsErr.message}`);

    const { error: verInsErr } = await svc.from("revision_versions").insert({
      revision_id: newRevId,
      language: v0.language,
      time_window: v0.time_window,
      narration_asset_id: v0.narration_asset_id,
      transcript: "TEST transcript — frag1 contingency narration tone.",
      other_time_hint: {},
    });
    if (verInsErr) throw new Error(`frag1 contingency version insert: ${verInsErr.message}`);

    await svc.from("releases").insert({
      id: releaseId,
      name: "integration frag1 c2",
      status: "draft",
    });
    await copyReleaseItems(DEMO.publishedReleaseId, releaseId);
    const { error: itemErr } = await svc.from("release_items").insert({
      release_id: releaseId,
      entity: "revision",
      entity_id: newRevId,
    });
    if (itemErr) throw new Error(`release_items insert: ${itemErr.message}`);

    const { jwt } = await ensureEditor();
    const pub = await invoke("publish", { releaseId }, jwt);
    expect(pub.ok, await pub.text()).toBe(true);
    await drainJobs();

    const extAfter = GrovePack.parse(
      (await fetchLiveGrovePack(DEMO.secondGroveId)).pack,
    ).externalPrerequisites.find((e) => e.fragmentId === DEMO.frag1Id);
    expect(extAfter?.contingencyRevisionNo).toBeGreaterThan(
      extBefore!.contingencyRevisionNo,
    );
  }, 240_000);

  it("scheduled release succeeds via fn_enqueue_due_releases and publish_release job", async () => {
    const releaseId = randomUUID();
    const stamp = `SchedOK-${Date.now()}`;
    await svc.from("releases").insert({
      id: releaseId,
      name: "integration scheduled ok",
      status: "scheduled",
      publish_at: new Date(Date.now() - 60_000).toISOString(),
    });
    await copyReleaseItems(DEMO.publishedReleaseId, releaseId);
    await svc.from("groves").update({ name: { en: stamp } }).eq("id", DEMO.groveId);

    const { error: enqErr } = await svc.rpc("fn_enqueue_due_releases");
    if (enqErr) throw new Error(enqErr.message);

    const { data: jobs } = await svc
      .from("jobs")
      .select("kind, payload")
      .eq("kind", "publish_release");
    expect(
      jobs?.some((j) => (j.payload as { release_id?: string })?.release_id === releaseId),
    ).toBe(true);

    const { data: relPub } = await svc
      .from("releases")
      .select("status")
      .eq("id", releaseId)
      .single();
    expect(relPub?.status).toBe("publishing");

    await drainJobs({ releaseId });

    const { data: relAfter } = await svc
      .from("releases")
      .select("status")
      .eq("id", releaseId)
      .single();
    expect(relAfter?.status).toBe("published");

    const parsed = GrovePack.parse((await fetchLiveGrovePack()).pack);
    expect(parsed.grove.name.en).toBe(stamp);
  }, 240_000);

  it("scheduled release check failure marks release failed", async () => {
    const releaseId = randomUUID();
    const portraitId = "aaaaaaaa-bbbb-4ccc-8ddd-000000000140";
    const seedAlt = { en: "Placeholder portrait for demo character River." };
    const prevAlt =
      (
        await svc.from("image_assets").select("alt_text").eq("id", portraitId).single()
      ).data?.alt_text ?? seedAlt;

    try {
      await svc.from("releases").insert({
        id: releaseId,
        name: "integration scheduled fail",
        status: "scheduled",
        publish_at: new Date(Date.now() - 60_000).toISOString(),
      });
      await svc.from("release_items").insert({
        release_id: releaseId,
        entity: "image",
        entity_id: portraitId,
      });
      await svc
        .from("image_assets")
        .update({ alt_text: { en: "" } })
        .eq("id", portraitId);

      const { error: enqErr } = await svc.rpc("fn_enqueue_due_releases");
      if (enqErr) throw new Error(enqErr.message);
      await drainJobs({ releaseId });

      const { data: rel } = await svc
        .from("releases")
        .select("status, last_check")
        .eq("id", releaseId)
        .single();
      expect(rel?.status).toBe("failed");
      const failures = (rel?.last_check as { failures?: { code?: string }[] })?.failures ?? [];
      expect(failures.some((f) => f.code === "NO_ALT_TEXT")).toBe(true);
    } finally {
      const { error: restoreErr } = await svc
        .from("image_assets")
        .update({ alt_text: seedAlt })
        .eq("id", portraitId);
      if (restoreErr) throw new Error(`restore alt_text: ${restoreErr.message}`);
    }
  }, 120_000);

  it("copy failure leaves no new pack_builds row and prior live pack untouched", async () => {
    const { data: rowBefore, error: rowErr } = await svc
      .from("pack_builds")
      .select("id, version, live, content_sha256")
      .eq("scope", "grove")
      .eq("scope_id", DEMO.groveId)
      .eq("live", true)
      .order("id", { ascending: false })
      .limit(1)
      .single();
    if (rowErr || !rowBefore) throw new Error(`live pack_builds: ${rowErr?.message}`);

    const liveBefore = await fetchLiveGrovePack(DEMO.groveId);
    const parsedBefore = GrovePack.parse(liveBefore.pack);
    const audio = parsedBefore.assets.find((a) => a.kind !== "image");
    expect(audio, "expected a non-image pack asset").toBeTruthy();
    const stagingPath = `${audio!.sha}.${audio!.ext}`;
    const priorName = parsedBefore.grove.name;

    const { error: rmErr } = await svc.storage
      .from("staging-audio")
      .remove([stagingPath]);
    if (rmErr) throw new Error(`remove staging ${stagingPath}: ${rmErr.message}`);

    try {
      await svc
        .from("groves")
        .update({ name: { en: `CopyFail-${Date.now()}` } })
        .eq("id", DEMO.groveId);

      const res = await invoke("build-pack", {
        grove_id: DEMO.groveId,
        reason: "copy-fail-leaves-prior-live",
      });
      // Edge runtime surfaces uncaught persist errors as a generic 500 body;
      // the guarantee under test is fail-closed DB state, not the text.
      expect(res.ok).toBe(false);
      expect(res.status).toBeGreaterThanOrEqual(500);

      const { data: rowAfter } = await svc
        .from("pack_builds")
        .select("id, version, live, content_sha256")
        .eq("scope", "grove")
        .eq("scope_id", DEMO.groveId)
        .eq("live", true)
        .order("id", { ascending: false })
        .limit(1)
        .single();
      expect(rowAfter?.id).toBe(rowBefore.id);
      expect(rowAfter?.live).toBe(true);
      expect(rowAfter?.version).toBe(rowBefore.version);
      expect(rowAfter?.content_sha256).toBe(rowBefore.content_sha256);

      const { count, error: cntErr } = await svc
        .from("pack_builds")
        .select("*", { count: "exact", head: true })
        .eq("scope", "grove")
        .eq("scope_id", DEMO.groveId)
        .gt("version", rowBefore.version);
      if (cntErr) throw new Error(cntErr.message);
      expect(count ?? 0).toBe(0);

      const { data: place } = await svc
        .from("groves")
        .select("pack_version")
        .eq("id", DEMO.groveId)
        .single();
      expect(place?.pack_version).toBe(rowBefore.version);
    } finally {
      execSync("node tools/seed-media-upload.mjs", {
        cwd: repoRoot,
        env: process.env,
        stdio: "inherit",
      });
      await svc.from("groves").update({ name: priorName }).eq("id", DEMO.groveId);
    }
  }, 180_000);

  it("forced build failure leaves release failed and prior live packs", async () => {
    const releaseId = randomUUID();
    const liveBefore = await fetchLiveGrovePack(DEMO.groveId);
    const idxBefore = await indexGroveVersion(DEMO.groveId);

    // Prior tests may have cleared portrait alt; restore before check/commit.
    const { error: altErr } = await svc
      .from("image_assets")
      .update({
        alt_text: { en: "Placeholder portrait for demo character River." },
      })
      .eq("id", "aaaaaaaa-bbbb-4ccc-8ddd-000000000140");
    if (altErr) throw new Error(`restore portrait alt: ${altErr.message}`);

    await svc.from("releases").insert({
      id: releaseId,
      name: "integration forced pack failure",
      status: "draft",
    });
    await copyReleaseItems(DEMO.publishedReleaseId, releaseId);
    await svc
      .from("groves")
      .update({ name: { en: `FailBuild-${Date.now()}` } })
      .eq("id", DEMO.groveId);

    const { jwt } = await ensureEditor();
    const pub = await invoke("publish", { releaseId }, jwt);
    expect(pub.ok, await pub.text()).toBe(true);

    const bogusGrove = "00000000-0000-0000-0000-000000000099";
    const { data: rebuildJobs, error: jobErr } = await svc
      .from("jobs")
      .select("id, payload, attempts")
      .eq("kind", "rebuild_pack")
      .eq("status", "queued");
    if (jobErr) throw new Error(jobErr.message);
    let corrupted = 0;
    for (const job of rebuildJobs ?? []) {
      const payload = job.payload as Record<string, unknown>;
      if (payload.release_id === releaseId || payload.releaseId === releaseId) {
        // Point every rebuild at a missing grove and leave one attempt so the
        // next run-jobs marks the job (and release) failed.
        await svc
          .from("jobs")
          .update({
            payload: { grove_id: bogusGrove, release_id: releaseId },
            attempts: 4,
          })
          .eq("id", job.id);
        corrupted += 1;
      }
    }
    expect(corrupted).toBeGreaterThan(0);

    for (let i = 0; i < 6; i++) {
      const res = await invoke("run-jobs", {});
      expect(res.status).toBe(200);
    }

    const { data: rel } = await svc
      .from("releases")
      .select("status, last_check")
      .eq("id", releaseId)
      .single();
    expect(rel?.status).toBe("failed");

    const liveAfter = await fetchLiveGrovePack(DEMO.groveId);
    expect(liveAfter.version).toBe(liveBefore.version);
    expect(liveAfter.contentSha).toBe(liveBefore.contentSha);
    expect(await indexGroveVersion(DEMO.groveId)).toBe(idxBefore);
  }, 300_000);

  it("D1: editing a published revision is refused; live pack unchanged", async () => {
    const liveBefore = await fetchLiveGrovePack(DEMO.groveId);
    const { client } = await ensureEditor();

    const { error: revErr } = await client
      .from("fragment_revisions")
      .update({ change_note: `should-fail-${Date.now()}` })
      .eq("id", DEMO.frag1RevId);
    expect(revErr).toBeTruthy();

    const { data: versions } = await svc
      .from("revision_versions")
      .select("id, transcript")
      .eq("revision_id", DEMO.frag1RevId)
      .limit(1);
    const versionId = versions?.[0]?.id as string | undefined;
    expect(versionId).toBeTruthy();

    const { error: verErr } = await client
      .from("revision_versions")
      .update({ transcript: `tamper-${Date.now()}` })
      .eq("id", versionId!);
    expect(verErr).toBeTruthy();

    const liveAfter = await fetchLiveGrovePack(DEMO.groveId);
    expect(liveAfter.contentSha).toBe(liveBefore.contentSha);
    expect(liveAfter.version).toBe(liveBefore.version);
  }, 120_000);

  it("preview: anon refused; staff gets PreviewManifest with staging URLs", async () => {
    // Prior suite cases may leave the seed draft release mid-publish; restore draft.
    await svc
      .from("releases")
      .update({ status: "draft", publish_at: null })
      .eq("id", DEMO.draftReleaseId);

    const anonRes = await invoke("preview", { releaseId: DEMO.draftReleaseId }, anonKey!);
    expect([401, 403]).toContain(anonRes.status);

    const { jwt } = await ensureEditor();
    const okRes = await invoke("preview", { releaseId: DEMO.draftReleaseId }, jwt);
    expect(okRes.status, await okRes.clone().text()).toBe(200);
    const body = await okRes.json();
    const parsed = PreviewManifest.parse(body);
    expect(parsed.schema).toBe("preview/1");
    expect(parsed.releaseId).toBe(DEMO.draftReleaseId);
    expect(new Date(parsed.expiresAt).getTime()).toBeGreaterThan(Date.now());
    expect(JSON.stringify(parsed)).not.toMatch(/marker_code|markerCode/i);
    expect(JSON.stringify(parsed)).not.toMatch(/storyNotes|indigeny_earth/i);

    // Published release is not previewable
    const pubRes = await invoke("preview", { releaseId: DEMO.publishedReleaseId }, jwt);
    expect(pubRes.status).toBe(409);

    // Staged assets should use staging signed URLs (or public URL for already-public)
    for (const a of parsed.assets) {
      expect(a.url.length).toBeGreaterThan(0);
      expect(a.url).not.toMatch(/marker/i);
    }
    const staging = parsed.assets.filter((a) => a.url.includes("staging-"));
    // Draft release overlay should include at least one staged asset when seed has drafts
    expect(staging.length + parsed.assets.filter((a) => a.url.includes("public-media")).length).toBe(
      parsed.assets.length,
    );
  }, 120_000);

  it("preview: viewer/moderator forbidden", async () => {
    const email = `m3d-viewer-${Date.now()}@test.local`;
    const password = "test-password-viewer-1";
    const { data: created, error } = await svc.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
    });
    if (error || !created.user) throw new Error(error?.message ?? "createUser");
    await svc.from("staff").insert({
      user_id: created.user.id,
      display_name: "M3d Viewer",
      role: "viewer",
      active: true,
    });
    const authClient = createClient(url!, anonKey!, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const { data: session, error: signErr } = await authClient.auth.signInWithPassword({
      email,
      password,
    });
    if (signErr || !session.session) throw new Error(signErr?.message ?? "signIn");
    const res = await invoke(
      "preview",
      { releaseId: DEMO.draftReleaseId },
      session.session.access_token,
    );
    expect(res.status).toBe(403);
  }, 60_000);

  it("preview: admin can preview (staff lookup filtered by user_id)", async () => {
    await svc
      .from("releases")
      .update({ status: "draft", publish_at: null })
      .eq("id", DEMO.draftReleaseId);

    const email = `m3d-admin-${Date.now()}@test.local`;
    const password = "test-password-admin-1";
    const { data: created, error } = await svc.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
    });
    if (error || !created.user) throw new Error(error?.message ?? "createUser");
    await svc.from("staff").insert({
      user_id: created.user.id,
      display_name: "M3d Admin",
      role: "admin",
      active: true,
    });
    const authClient = createClient(url!, anonKey!, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const { data: session, error: signErr } = await authClient.auth.signInWithPassword({
      email,
      password,
    });
    if (signErr || !session.session) throw new Error(signErr?.message ?? "signIn");

    const res = await invoke(
      "preview",
      { releaseId: DEMO.draftReleaseId },
      session.session.access_token,
    );
    expect(res.status, await res.clone().text()).toBe(200);
    const parsed = PreviewManifest.parse(await res.json());
    expect(parsed.schema).toBe("preview/1");
    expect(parsed.releaseId).toBe(DEMO.draftReleaseId);
  }, 60_000);

  it("preview: incomplete character returns 422 with clear message (N1)", async () => {
    await svc
      .from("releases")
      .update({ status: "draft", publish_at: null })
      .eq("id", DEMO.draftReleaseId);

    const { data: before } = await svc
      .from("characters")
      .select("home_grove_id, portrait_image_id")
      .eq("id", DEMO.charRiverId)
      .single();
    expect(before?.home_grove_id).toBeTruthy();

    await svc
      .from("characters")
      .update({ home_grove_id: null })
      .eq("id", DEMO.charRiverId);

    await svc.from("release_items").delete().eq("release_id", DEMO.draftReleaseId);
    const { error: itemErr } = await svc.from("release_items").insert([
      { release_id: DEMO.draftReleaseId, entity: "grove", entity_id: DEMO.groveId },
      {
        release_id: DEMO.draftReleaseId,
        entity: "character",
        entity_id: DEMO.charRiverId,
      },
    ]);
    if (itemErr) throw new Error(itemErr.message);

    try {
      const { jwt } = await ensureEditor();
      const res = await invoke(
        "preview",
        { releaseId: DEMO.draftReleaseId },
        jwt,
      );
      expect(res.status, await res.clone().text()).toBe(422);
      const body = (await res.json()) as { error?: string };
      expect(body.error).toMatch(/River needs a home grove before preview/i);
    } finally {
      await svc
        .from("characters")
        .update({
          home_grove_id: before?.home_grove_id ?? DEMO.groveId,
          portrait_image_id: before?.portrait_image_id ?? null,
        })
        .eq("id", DEMO.charRiverId);
      await svc.from("release_items").delete().eq("release_id", DEMO.draftReleaseId);
    }
  }, 120_000);
});