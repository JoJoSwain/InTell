import { ExportArchiveRequest } from "../_shared/from-shared/device.ts";
import { json } from "../_shared/http.ts";

export type ExportFile = { path: string; content: string | Uint8Array };

/** One hour — staff run `tools/archive-audio` before these expire. */
export const ARCHIVE_TTL_SEC = 3600;

/** Folder for rows that have no region link when exporting a single region. */
export const WHOLE_LIBRARY_DIR = "whole-library";

/** audit_log row for one archive export. Scope is a region id, or "all". */
export function exportAuditInsert(
  actor: string,
  scope: { regionId: string | null },
) {
  return {
    actor,
    action: "export_archive" as const,
    entity: scope.regionId ? "region" : "story",
    entity_id: scope.regionId,
    detail: { scope: scope.regionId ?? "all" },
  };
}

export type ManifestAssetInput = {
  sha256: string;
  kind: string;
  storagePath: string;
  media: "audio" | "image";
  isPublic: boolean;
  ext: string;
  /** SOUND-V2 / ADR 0009 — audio only when set. */
  provenance?: unknown;
};

export type SignedManifestAsset = ManifestAssetInput & {
  url: string;
  expiresAt: string;
};

/** `staging-audio/sha.ext` → bucket + object path for createSignedUrl. */
export function parseStagingPath(
  stagingPath: string,
): { bucket: string; objectPath: string } | null {
  const normalized = stagingPath.replace(/^\/+/, "");
  const slash = normalized.indexOf("/");
  if (slash <= 0 || slash === normalized.length - 1) return null;
  return {
    bucket: normalized.slice(0, slash),
    objectPath: normalized.slice(slash + 1),
  };
}

export function archiveExpiresAt(nowMs: number, ttlSec = ARCHIVE_TTL_SEC): string {
  return new Date(nowMs + ttlSec * 1000).toISOString();
}

/**
 * Sign every asset via per-bucket batches (`createSignedUrls`). Missing objects
 * get an empty url so the archive still builds; the staff tool reports the miss.
 */
export async function signManifestAssets(
  assets: ManifestAssetInput[],
  expiresAt: string,
  signBatch: (
    bucket: string,
    objectPaths: string[],
  ) => Promise<Map<string, string | null>>,
): Promise<SignedManifestAsset[]> {
  const byBucket = new Map<string, { index: number; objectPath: string }[]>();
  const parsed: ({ bucket: string; objectPath: string } | null)[] = [];

  for (let i = 0; i < assets.length; i++) {
    const p = parseStagingPath(assets[i]!.storagePath);
    parsed.push(p);
    if (!p) continue;
    const list = byBucket.get(p.bucket) ?? [];
    list.push({ index: i, objectPath: p.objectPath });
    byBucket.set(p.bucket, list);
  }

  const urls = new Array<string>(assets.length).fill("");
  for (const [bucket, entries] of byBucket) {
    const paths = entries.map((e) => e.objectPath);
    const signed = await signBatch(bucket, paths);
    for (const e of entries) {
      urls[e.index] = signed.get(e.objectPath) ?? "";
    }
  }

  return assets.map((asset, i) => ({
    ...asset,
    url: urls[i] ?? "",
    expiresAt,
  }));
}

export type CharacterRow = {
  id: string;
  name: string;
  notes: string | null;
  home_grove_id: string | null;
};

export type ThreadRow = {
  id: string;
  title: string;
  notes: string | null;
};

/**
 * Partition characters for a region export.
 * - inRegion: home_grove in region, or linked via fragment_characters to a
 *   fragment in the region (even when home grove is elsewhere)
 * - wholeLibrary: no home grove and no fragment_characters link anywhere
 * - otherRegion only: omit
 */
export function partitionCharacters(
  characters: CharacterRow[],
  regionGroveIds: Set<string>,
  characterIdsLinkedToRegionFragments: Set<string> = new Set(),
  characterIdsLinkedToAnyFragment: Set<string> = new Set(),
): { inRegion: CharacterRow[]; wholeLibrary: CharacterRow[] } {
  const inRegion: CharacterRow[] = [];
  const wholeLibrary: CharacterRow[] = [];
  for (const c of characters) {
    const homeInRegion =
      c.home_grove_id != null && regionGroveIds.has(c.home_grove_id);
    const linkedInRegion = characterIdsLinkedToRegionFragments.has(c.id);
    if (homeInRegion || linkedInRegion) {
      inRegion.push(c);
    } else if (
      c.home_grove_id == null &&
      !characterIdsLinkedToAnyFragment.has(c.id)
    ) {
      wholeLibrary.push(c);
    }
    // else: other-region home and/or only other-region fragment links — omit
  }
  return { inRegion, wholeLibrary };
}

/** Music cue is in-region via its grove or its music zone's region. */
export function musicCueInRegion(
  cue: { grove_id: string | null; music_zone_id: string | null },
  regionGroveIds: Set<string>,
  zoneRegionById: Map<string, string | null>,
  regionId: string,
): boolean {
  if (cue.grove_id != null && regionGroveIds.has(cue.grove_id)) return true;
  if (cue.music_zone_id != null) {
    return zoneRegionById.get(cue.music_zone_id) === regionId;
  }
  return false;
}

/**
 * Classify music-stem / ambience-bed / resolve asset ids for a region export.
 * Region-linked → inRegion; linked only elsewhere → elsewhere; never linked →
 * unreferenced (whole-library candidates once merged with other ref sets).
 */
export function classifySoundAssetIds(input: {
  regionId: string;
  regionGroveIds: Set<string>;
  musicCues: Array<{
    id: string;
    grove_id: string | null;
    music_zone_id: string | null;
    resolve_root_asset_id: string | null;
    resolve_branch_asset_id: string | null;
    resolve_leaf_asset_id: string | null;
  }>;
  zoneRegionById: Map<string, string | null>;
  stems: Array<{ cue_id: string; asset_id: string }>;
  ambienceProfiles: Array<{ id: string; region_id: string | null }>;
  layers: Array<{ id: string; profile_id: string }>;
  layerAssets: Array<{ layer_id: string; asset_id: string }>;
  groveSoundCues: Array<{ grove_id: string; asset_id: string }>;
}): { inRegion: Set<string>; referencedAnywhere: Set<string> } {
  const inRegion = new Set<string>();
  const referencedAnywhere = new Set<string>();
  const add = (set: Set<string>, id: string | null | undefined) => {
    if (id) set.add(id);
  };

  const cuesInRegion = new Set<string>();
  for (const cue of input.musicCues) {
    const scoped = musicCueInRegion(
      cue,
      input.regionGroveIds,
      input.zoneRegionById,
      input.regionId,
    );
    if (scoped) cuesInRegion.add(cue.id);
    add(referencedAnywhere, cue.resolve_root_asset_id);
    add(referencedAnywhere, cue.resolve_branch_asset_id);
    add(referencedAnywhere, cue.resolve_leaf_asset_id);
    if (scoped) {
      add(inRegion, cue.resolve_root_asset_id);
      add(inRegion, cue.resolve_branch_asset_id);
      add(inRegion, cue.resolve_leaf_asset_id);
    }
  }

  for (const stem of input.stems) {
    add(referencedAnywhere, stem.asset_id);
    if (cuesInRegion.has(stem.cue_id)) add(inRegion, stem.asset_id);
  }

  const profilesInRegion = new Set(
    input.ambienceProfiles
      .filter((p) => p.region_id === input.regionId)
      .map((p) => p.id),
  );
  const layersInRegion = new Set(
    input.layers
      .filter((l) => profilesInRegion.has(l.profile_id))
      .map((l) => l.id),
  );
  for (const la of input.layerAssets) {
    add(referencedAnywhere, la.asset_id);
    if (layersInRegion.has(la.layer_id)) add(inRegion, la.asset_id);
  }

  for (const g of input.groveSoundCues) {
    add(referencedAnywhere, g.asset_id);
    if (input.regionGroveIds.has(g.grove_id)) add(inRegion, g.asset_id);
  }

  return { inRegion, referencedAnywhere };
}

/**
 * Partition threads for a region export using fragment_threads links.
 * - inRegion: linked to at least one fragment in the region
 * - wholeLibrary: linked to no fragments at all
 * - otherRegion only: omit
 */
export function partitionThreads(
  threads: ThreadRow[],
  threadIdsInRegion: Set<string>,
  threadIdsLinkedAnywhere: Set<string>,
): { inRegion: ThreadRow[]; wholeLibrary: ThreadRow[] } {
  const inRegion: ThreadRow[] = [];
  const wholeLibrary: ThreadRow[] = [];
  for (const t of threads) {
    if (threadIdsInRegion.has(t.id)) {
      inRegion.push(t);
    } else if (!threadIdsLinkedAnywhere.has(t.id)) {
      wholeLibrary.push(t);
    }
  }
  return { inRegion, wholeLibrary };
}

export type ReleaseRow = { id: string; [key: string]: unknown };

/**
 * Partition releases for a region export via release_items.
 * - inRegion: any item points at this region, a grove in it, or a fragment in it
 * - wholeLibrary: release has no items (cannot scope)
 * - other only: omit
 */
export function partitionReleases(
  releases: ReleaseRow[],
  releaseIdsInRegion: Set<string>,
  releaseIdsWithItems: Set<string>,
): { inRegion: ReleaseRow[]; wholeLibrary: ReleaseRow[] } {
  const inRegion: ReleaseRow[] = [];
  const wholeLibrary: ReleaseRow[] = [];
  for (const r of releases) {
    if (releaseIdsInRegion.has(r.id)) {
      inRegion.push(r);
    } else if (!releaseIdsWithItems.has(r.id)) {
      wholeLibrary.push(r);
    }
  }
  return { inRegion, wholeLibrary };
}

export type AssetRefRow = {
  id: string;
  sha256: string;
  kind: string;
  staging_path: string;
  is_public: boolean;
  ext: string;
  media: "audio" | "image";
  provenance?: unknown;
};

/**
 * Partition assets: referenced by in-region content vs unreferenced (whole-library).
 * Assets only referenced outside the region are omitted.
 */
export function partitionAssets(
  assets: AssetRefRow[],
  referencedInRegion: Set<string>,
  referencedAnywhere: Set<string>,
): { inRegion: AssetRefRow[]; wholeLibrary: AssetRefRow[] } {
  const inRegion: AssetRefRow[] = [];
  const wholeLibrary: AssetRefRow[] = [];
  for (const a of assets) {
    if (referencedInRegion.has(a.id)) {
      inRegion.push(a);
    } else if (!referencedAnywhere.has(a.id)) {
      wholeLibrary.push(a);
    }
  }
  return { inRegion, wholeLibrary };
}

export function formatThreadNotesMarkdown(threads: ThreadRow[]): string {
  const body = threads
    .map((t) => `## ${t.title}\n\n${t.notes ?? ""}\n`)
    .join("\n");
  return `# Threads\n\n${body}`;
}

export function formatCharacterNotesMarkdown(
  characters: CharacterRow[],
): string {
  const body = characters
    .map((c) => `## ${c.name}\n\n${c.notes ?? ""}\n`)
    .join("\n");
  return `# Character notes\n\n${body}`;
}

export function buildManifestJson(input: {
  regionId: string | null;
  assets: SignedManifestAsset[];
  wholeLibraryPaths: string[];
  generatedAt?: string;
}): string {
  const wholeLibrary =
    input.regionId && input.wholeLibraryPaths.length > 0
      ? {
          included: true as const,
          note:
            "Rows with no region link (no home grove, no fragment_threads, empty release_items, or unreferenced assets) live under whole-library/.",
          paths: input.wholeLibraryPaths,
        }
      : { included: false as const };

  return JSON.stringify(
    {
      version: 1,
      generatedAt: input.generatedAt ?? new Date().toISOString(),
      regionId: input.regionId,
      note:
        "Asset bytes are not in the zip. Run tools/archive-audio on this folder within one hour of export (signed URLs expire).",
      wholeLibrary,
      assets: input.assets,
    },
    null,
    2,
  );
}

export type ExportDeps = {
  buildFiles: (regionId: string | undefined) => Promise<
    | { files: ExportFile[]; scope: { regionId: string | null } }
    | { error: string; status?: number }
  >;
  zip: (files: ExportFile[]) => Promise<Uint8Array>;
  audit: (scope: { regionId: string | null }) => Promise<void | { error: string }>;
  log: (event: string) => void;
};

export async function handleExportArchive(
  body: unknown,
  deps: ExportDeps,
): Promise<Response> {
  const parsed = ExportArchiveRequest.safeParse(
    body === undefined || body === null || body === "" ? {} : body,
  );
  if (!parsed.success) {
    deps.log("invalid-body");
    return json({ error: "invalid body" }, 400);
  }

  const built = await deps.buildFiles(parsed.data.regionId);
  if ("error" in built) {
    deps.log("build-error");
    return json({ error: built.error }, built.status ?? 500);
  }

  const auditResult = await deps.audit(built.scope);
  if (auditResult && "error" in auditResult) {
    deps.log("audit-error");
    return json({ error: "audit failed" }, 500);
  }

  const bytes = await deps.zip(built.files);
  const name = built.scope.regionId
    ? `intell-archive-${built.scope.regionId}.zip`
    : "intell-archive.zip";
  deps.log("ok");
  // Deno DOM typings reject Uint8Array<ArrayBufferLike> as BodyInit.
  const zipBody = new Uint8Array(bytes) as unknown as BodyInit;
  return new Response(zipBody, {
    status: 200,
    headers: {
      "Content-Type": "application/zip",
      "Content-Disposition": `attachment; filename="${name}"`,
    },
  });
}
