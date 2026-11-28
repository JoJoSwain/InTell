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
 * - inRegion: home_grove_id is in the region's groves
 * - wholeLibrary: no home grove (cannot scope)
 * - otherRegion: home grove outside this region (omit from the zip)
 */
export function partitionCharacters(
  characters: CharacterRow[],
  regionGroveIds: Set<string>,
): { inRegion: CharacterRow[]; wholeLibrary: CharacterRow[] } {
  const inRegion: CharacterRow[] = [];
  const wholeLibrary: CharacterRow[] = [];
  for (const c of characters) {
    if (c.home_grove_id == null) {
      wholeLibrary.push(c);
    } else if (regionGroveIds.has(c.home_grove_id)) {
      inRegion.push(c);
    }
    // else: other region — omit
  }
  return { inRegion, wholeLibrary };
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
