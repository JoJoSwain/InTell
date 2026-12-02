import JSZip from "jszip";
import { requireStaffEditor } from "../_shared/auth.ts";
import { serviceClient } from "../_shared/clients.ts";
import { json } from "../_shared/http.ts";
import {
  ARCHIVE_TTL_SEC,
  WHOLE_LIBRARY_DIR,
  archiveExpiresAt,
  buildManifestJson,
  classifySoundAssetIds,
  exportAuditInsert,
  formatCharacterNotesMarkdown,
  formatThreadNotesMarkdown,
  handleExportArchive,
  partitionAssets,
  partitionCharacters,
  partitionReleases,
  partitionThreads,
  signManifestAssets,
  type AssetRefRow,
  type CharacterRow,
  type ExportFile,
  type ManifestAssetInput,
  type ThreadRow,
} from "./handler.ts";

type Svc = ReturnType<typeof serviceClient>;

async function groveIdsForRegion(
  svc: Svc,
  regionId: string | undefined,
): Promise<string[] | null> {
  if (!regionId) return null;
  const { data, error } = await svc
    .from("groves")
    .select("id")
    .eq("region_id", regionId);
  if (error) throw new Error(error.message);
  return (data ?? []).map((g) => g.id as string);
}

function toManifestAssets(rows: AssetRefRow[]): ManifestAssetInput[] {
  return rows.map((a) => ({
    sha256: a.sha256,
    kind: a.kind,
    storagePath: a.staging_path,
    media: a.media,
    isPublic: a.is_public,
    ext: a.ext,
    ...(a.provenance != null ? { provenance: a.provenance } : {}),
  }));
}

async function buildArchiveFiles(
  svc: Svc,
  regionId: string | undefined,
): Promise<ExportFile[]> {
  const groveFilter = await groveIdsForRegion(svc, regionId);
  const regionGroveIds = groveFilter ? new Set(groveFilter) : null;

  let grovesQ = svc
    .from("groves")
    .select("id, region_id, slug, name, status, created_at, updated_at");
  if (groveFilter) grovesQ = grovesQ.in("id", groveFilter);
  const { data: groves, error: gErr } = await grovesQ;
  if (gErr) throw new Error(gErr.message);

  let regionsQ = svc
    .from("regions")
    .select("id, slug, name, timezone, pack_version, created_at, updated_at");
  if (regionId) {
    regionsQ = regionsQ.eq("id", regionId);
  } else {
    const regionIds = [
      ...new Set(
        (groves ?? [])
          .map((g) => g.region_id as string | null)
          .filter((id): id is string => id != null),
      ),
    ];
    if (regionIds.length) regionsQ = regionsQ.in("id", regionIds);
  }
  const { data: regions, error: rErr } = await regionsQ;
  if (rErr) throw new Error(rErr.message);

  let fragsQ = svc
    .from("fragments")
    .select(
      "id, grove_id, tier, is_ending, title, teaser, status, story_order, visibility, indigeny_earth, indigeny_world, indigeny_body, beacon_asset_id, resolve_asset_id, teaser_locked_asset_id",
    );
  if (groveFilter) fragsQ = fragsQ.in("grove_id", groveFilter);
  const { data: fragments, error: fErr } = await fragsQ;
  if (fErr) throw new Error(fErr.message);
  const fragmentIds = (fragments ?? []).map((f) => f.id as string);
  const fragmentIdSet = new Set(fragmentIds);

  let revsQ = svc.from("fragment_revisions").select(
    "id, fragment_id, status, change_kind, change_note, release_id, created_at, updated_at",
  );
  if (groveFilter) {
    revsQ = fragmentIds.length
      ? revsQ.in("fragment_id", fragmentIds)
      : revsQ.in("fragment_id", ["00000000-0000-4000-8000-000000000000"]);
  }
  const { data: revisions, error: revErr } = await revsQ;
  if (revErr) throw new Error(revErr.message);
  const revisionIds = (revisions ?? []).map((r) => r.id as string);

  let versQ = svc.from("revision_versions").select(
    "id, revision_id, language, time_window, transcript, narration_asset_id",
  );
  if (groveFilter) {
    versQ = revisionIds.length
      ? versQ.in("revision_id", revisionIds)
      : versQ.in("revision_id", ["00000000-0000-4000-8000-000000000000"]);
  }
  const { data: versions, error: vErr } = await versQ;
  if (vErr) throw new Error(vErr.message);

  const { data: threadsRaw, error: tErr } = await svc
    .from("threads")
    .select("id, title, notes, created_at, updated_at");
  if (tErr) throw new Error(tErr.message);
  const threads = (threadsRaw ?? []) as ThreadRow[];

  const { data: charactersRaw, error: cErr } = await svc
    .from("characters")
    .select(
      "id, name, public_name, public_intro, notes, home_grove_id, status, portrait_image_id, created_at, updated_at",
    );
  if (cErr) throw new Error(cErr.message);
  const characters = (charactersRaw ?? []) as (CharacterRow & {
    portrait_image_id: string | null;
    public_name: unknown;
    public_intro: unknown;
    status: string;
    created_at: string;
    updated_at: string;
  })[];

  const { data: releasesRaw, error: relErr } = await svc
    .from("releases")
    .select("id, name, status, published_at, created_at, updated_at");
  if (relErr) throw new Error(relErr.message);
  const releases = (releasesRaw ?? []) as {
    id: string;
    name: string;
    status: string;
    published_at: string | null;
    created_at: string;
    updated_at: string;
  }[];

  const { data: audioAssets, error: aErr } = await svc
    .from("audio_assets")
    .select(
      "id, sha256, kind, staging_path, duration_ms, bytes, title, is_public, ext, provenance",
    );
  if (aErr) throw new Error(aErr.message);

  const { data: imageAssets, error: iErr } = await svc
    .from("image_assets")
    .select(
      "id, sha256, staging_path, bytes, alt_text, title, is_public, ext",
    );
  if (iErr) throw new Error(iErr.message);

  // --- Region partitioning (when scoped) ---
  let threadsInRegion = threads;
  let threadsWhole: ThreadRow[] = [];
  let charsInRegion = characters;
  let charsWhole: typeof characters = [];
  let releasesInRegion = releases;
  let releasesWhole: typeof releases = [];

  const referencedInRegion = new Set<string>();
  const referencedAnywhere = new Set<string>();

  // Collect asset refs from ALL content for "anywhere", then region subset.
  const { data: allFragLinks, error: aftErr } = await svc
    .from("fragment_threads")
    .select("fragment_id, thread_id");
  if (aftErr) throw new Error(aftErr.message);

  const threadIdsLinkedAnywhere = new Set(
    (allFragLinks ?? []).map((r) => r.thread_id as string),
  );
  const threadIdsInRegion = new Set(
    (allFragLinks ?? [])
      .filter((r) => fragmentIdSet.has(r.fragment_id as string))
      .map((r) => r.thread_id as string),
  );

  const { data: allCharLinks, error: fclErr } = await svc
    .from("fragment_characters")
    .select("fragment_id, character_id");
  if (fclErr) throw new Error(fclErr.message);

  const characterIdsLinkedToAnyFragment = new Set(
    (allCharLinks ?? []).map((r) => r.character_id as string),
  );
  const characterIdsLinkedToRegionFragments = new Set(
    (allCharLinks ?? [])
      .filter((r) => fragmentIdSet.has(r.fragment_id as string))
      .map((r) => r.character_id as string),
  );

  const { data: allReleaseItems, error: riErr } = await svc
    .from("release_items")
    .select("release_id, entity, entity_id");
  if (riErr) throw new Error(riErr.message);

  const releaseIdsWithItems = new Set(
    (allReleaseItems ?? []).map((r) => r.release_id as string),
  );
  const releaseIdsInRegion = new Set<string>();
  for (const item of allReleaseItems ?? []) {
    const entity = item.entity as string;
    const entityId = item.entity_id as string;
    const rid = item.release_id as string;
    if (
      (entity === "region" && regionId != null && entityId === regionId) ||
      (entity === "grove" && regionGroveIds?.has(entityId)) ||
      (entity === "fragment" && fragmentIdSet.has(entityId))
    ) {
      releaseIdsInRegion.add(rid);
    }
  }

  if (regionGroveIds) {
    const tp = partitionThreads(
      threads,
      threadIdsInRegion,
      threadIdsLinkedAnywhere,
    );
    threadsInRegion = tp.inRegion;
    threadsWhole = tp.wholeLibrary;

    const cp = partitionCharacters(
      characters,
      regionGroveIds,
      characterIdsLinkedToRegionFragments,
      characterIdsLinkedToAnyFragment,
    );
    charsInRegion = cp.inRegion as typeof characters;
    charsWhole = cp.wholeLibrary as typeof characters;

    const rp = partitionReleases(
      releases,
      releaseIdsInRegion,
      releaseIdsWithItems,
    );
    releasesInRegion = rp.inRegion as typeof releases;
    releasesWhole = rp.wholeLibrary as typeof releases;
  }

  // Asset reference sets
  function addRef(set: Set<string>, id: string | null | undefined) {
    if (id) set.add(id);
  }

  for (const f of fragments ?? []) {
    addRef(referencedInRegion, f.beacon_asset_id as string | null);
    addRef(referencedInRegion, f.resolve_asset_id as string | null);
    addRef(referencedInRegion, f.teaser_locked_asset_id as string | null);
  }
  for (const v of versions ?? []) {
    addRef(referencedInRegion, v.narration_asset_id as string | null);
  }
  for (const c of charsInRegion) {
    addRef(referencedInRegion, c.portrait_image_id);
  }

  // Anywhere = all fragments/versions/characters (for omit-other-region logic)
  const { data: allFrags, error: afErr } = await svc
    .from("fragments")
    .select("beacon_asset_id, resolve_asset_id, teaser_locked_asset_id");
  if (afErr) throw new Error(afErr.message);
  for (const f of allFrags ?? []) {
    addRef(referencedAnywhere, f.beacon_asset_id as string | null);
    addRef(referencedAnywhere, f.resolve_asset_id as string | null);
    addRef(referencedAnywhere, f.teaser_locked_asset_id as string | null);
  }
  const { data: allVers, error: avErr } = await svc
    .from("revision_versions")
    .select("narration_asset_id");
  if (avErr) throw new Error(avErr.message);
  for (const v of allVers ?? []) {
    addRef(referencedAnywhere, v.narration_asset_id as string | null);
  }
  for (const c of characters) {
    addRef(referencedAnywhere, c.portrait_image_id);
  }

  // Music stems + ambience/bed assets (region-linked vs elsewhere vs unreferenced)
  if (regionId && regionGroveIds) {
    const { data: musicZones, error: mzErr } = await svc
      .from("music_zones")
      .select("id, region_id");
    if (mzErr) throw new Error(mzErr.message);
    const zoneRegionById = new Map(
      (musicZones ?? []).map((z) => [
        z.id as string,
        (z.region_id as string | null) ?? null,
      ]),
    );

    const { data: musicCues, error: mcErr } = await svc
      .from("music_cues")
      .select(
        "id, grove_id, music_zone_id, resolve_root_asset_id, resolve_branch_asset_id, resolve_leaf_asset_id",
      );
    if (mcErr) throw new Error(mcErr.message);

    const { data: stems, error: stErr } = await svc
      .from("music_cue_stems")
      .select("cue_id, asset_id");
    if (stErr) throw new Error(stErr.message);

    const { data: ambienceProfiles, error: apErr } = await svc
      .from("ambience_profiles")
      .select("id, region_id");
    if (apErr) throw new Error(apErr.message);

    const { data: layers, error: lyErr } = await svc
      .from("ambience_layers")
      .select("id, profile_id");
    if (lyErr) throw new Error(lyErr.message);

    const { data: layerAssets, error: laErr } = await svc
      .from("ambience_layer_assets")
      .select("layer_id, asset_id");
    if (laErr) throw new Error(laErr.message);

    const { data: groveSoundCues, error: gsErr } = await svc
      .from("grove_sound_cues")
      .select("grove_id, asset_id");
    if (gsErr) throw new Error(gsErr.message);

    const sound = classifySoundAssetIds({
      regionId,
      regionGroveIds,
      musicCues: (musicCues ?? []).map((c) => ({
        id: c.id as string,
        grove_id: (c.grove_id as string | null) ?? null,
        music_zone_id: (c.music_zone_id as string | null) ?? null,
        resolve_root_asset_id:
          (c.resolve_root_asset_id as string | null) ?? null,
        resolve_branch_asset_id:
          (c.resolve_branch_asset_id as string | null) ?? null,
        resolve_leaf_asset_id:
          (c.resolve_leaf_asset_id as string | null) ?? null,
      })),
      zoneRegionById,
      stems: (stems ?? []).map((s) => ({
        cue_id: s.cue_id as string,
        asset_id: s.asset_id as string,
      })),
      ambienceProfiles: (ambienceProfiles ?? []).map((p) => ({
        id: p.id as string,
        region_id: (p.region_id as string | null) ?? null,
      })),
      layers: (layers ?? []).map((l) => ({
        id: l.id as string,
        profile_id: l.profile_id as string,
      })),
      layerAssets: (layerAssets ?? []).map((a) => ({
        layer_id: a.layer_id as string,
        asset_id: a.asset_id as string,
      })),
      groveSoundCues: (groveSoundCues ?? []).map((g) => ({
        grove_id: g.grove_id as string,
        asset_id: g.asset_id as string,
      })),
    });
    for (const id of sound.inRegion) referencedInRegion.add(id);
    for (const id of sound.referencedAnywhere) referencedAnywhere.add(id);
  }

  // Region refs are also "anywhere"
  for (const id of referencedInRegion) referencedAnywhere.add(id);

  const allAssets: AssetRefRow[] = [
    ...(audioAssets ?? []).map((a) => ({
      id: a.id as string,
      sha256: a.sha256 as string,
      kind: a.kind as string,
      staging_path: a.staging_path as string,
      is_public: Boolean(a.is_public),
      ext: a.ext as string,
      media: "audio" as const,
      provenance: (a as { provenance?: unknown }).provenance ?? undefined,
    })),
    ...(imageAssets ?? []).map((a) => ({
      id: a.id as string,
      sha256: a.sha256 as string,
      kind: "image",
      staging_path: a.staging_path as string,
      is_public: Boolean(a.is_public),
      ext: a.ext as string,
      media: "image" as const,
    })),
  ];

  let assetsInRegion = allAssets;
  let assetsWhole: AssetRefRow[] = [];
  if (regionGroveIds) {
    const ap = partitionAssets(
      allAssets,
      referencedInRegion,
      referencedAnywhere,
    );
    assetsInRegion = ap.inRegion;
    assetsWhole = ap.wholeLibrary;
  }

  const files: ExportFile[] = [];
  const wholeLibraryPaths: string[] = [];

  files.push({
    path: "metadata/regions.json",
    content: JSON.stringify(regions ?? [], null, 2),
  });
  files.push({
    path: "metadata/groves.json",
    content: JSON.stringify(groves ?? [], null, 2),
  });
  files.push({
    path: "metadata/fragments.json",
    content: JSON.stringify(fragments ?? [], null, 2),
  });
  files.push({
    path: "metadata/characters.json",
    content: JSON.stringify(charsInRegion, null, 2),
  });
  files.push({
    path: "metadata/releases.json",
    content: JSON.stringify(releasesInRegion, null, 2),
  });
  files.push({
    path: "revisions/revisions.json",
    content: JSON.stringify(revisions ?? [], null, 2),
  });

  for (const ver of versions ?? []) {
    const revId = ver.revision_id as string;
    const lang = ver.language as string;
    const tw = ver.time_window as string;
    const transcript = (ver.transcript as string) ?? "";
    files.push({
      path: `transcripts/${revId}_${lang}_${tw}.md`,
      content: `# Transcript\n\n- revision: ${revId}\n- language: ${lang}\n- time_window: ${tw}\n\n${transcript}\n`,
    });
  }

  files.push({
    path: "story-notes/threads.md",
    content: formatThreadNotesMarkdown(threadsInRegion),
  });
  files.push({
    path: "story-notes/character-notes.md",
    content: formatCharacterNotesMarkdown(charsInRegion),
  });

  const indigenyMd = (fragments ?? [])
    .map((f) => {
      const earth = f.indigeny_earth ?? "";
      const world = f.indigeny_world ?? "";
      const body = f.indigeny_body ?? "";
      if (!earth && !world && !body) return null;
      return `## Fragment ${f.id}\n\n### Earth\n${earth}\n\n### World\n${world}\n\n### Body\n${body}\n`;
    })
    .filter((s): s is string => s != null)
    .join("\n");
  files.push({
    path: "story-notes/indigeny.md",
    content: `# Indigeny notes\n\n${indigenyMd}`,
  });

  if (regionGroveIds) {
    if (threadsWhole.length) {
      const p = `${WHOLE_LIBRARY_DIR}/story-notes/threads.md`;
      files.push({
        path: p,
        content: formatThreadNotesMarkdown(threadsWhole),
      });
      wholeLibraryPaths.push(p);
    }
    if (charsWhole.length) {
      const p = `${WHOLE_LIBRARY_DIR}/story-notes/character-notes.md`;
      files.push({
        path: p,
        content: formatCharacterNotesMarkdown(charsWhole),
      });
      wholeLibraryPaths.push(p);
      const meta = `${WHOLE_LIBRARY_DIR}/metadata/characters.json`;
      files.push({
        path: meta,
        content: JSON.stringify(charsWhole, null, 2),
      });
      wholeLibraryPaths.push(meta);
    }
    if (releasesWhole.length) {
      const p = `${WHOLE_LIBRARY_DIR}/metadata/releases.json`;
      files.push({
        path: p,
        content: JSON.stringify(releasesWhole, null, 2),
      });
      wholeLibraryPaths.push(p);
    }
  }

  const expiresAt = archiveExpiresAt(Date.now(), ARCHIVE_TTL_SEC);
  const signBatch = async (bucket: string, objectPaths: string[]) => {
    const map = new Map<string, string | null>();
    if (objectPaths.length === 0) return map;
    const { data, error } = await svc.storage
      .from(bucket)
      .createSignedUrls(objectPaths, ARCHIVE_TTL_SEC);
    if (error || !data) {
      for (const p of objectPaths) map.set(p, null);
      return map;
    }
    for (const row of data) {
      const path = row.path ?? "";
      map.set(path, row.signedUrl ?? null);
    }
    for (const p of objectPaths) {
      if (!map.has(p)) map.set(p, null);
    }
    return map;
  };

  const regionSigned = await signManifestAssets(
    toManifestAssets(assetsInRegion),
    expiresAt,
    signBatch,
  );
  let wholeSigned: Awaited<ReturnType<typeof signManifestAssets>> = [];
  if (assetsWhole.length) {
    wholeSigned = await signManifestAssets(
      toManifestAssets(assetsWhole),
      expiresAt,
      signBatch,
    );
    const p = `${WHOLE_LIBRARY_DIR}/manifest-assets.json`;
    files.push({
      path: p,
      content: JSON.stringify(wholeSigned, null, 2),
    });
    wholeLibraryPaths.push(p);
  }

  files.push({
    path: "manifest.json",
    content: buildManifestJson({
      regionId: regionId ?? null,
      assets: regionSigned,
      wholeLibraryPaths,
    }),
  });

  return files;
}

Deno.serve(async (req) => {
  if (req.method !== "POST") return json({ error: "POST only" }, 405);

  const gate = await requireStaffEditor(req);
  if (!gate.ok) return gate.response;

  let payload: unknown = {};
  const text = await req.text();
  if (text.trim()) {
    try {
      payload = JSON.parse(text);
    } catch {
      return json({ error: "invalid body" }, 400);
    }
  }

  const svc = serviceClient();

  return handleExportArchive(payload, {
    log: (event) => console.log(`export-archive ${event}`),
    buildFiles: async (regionId) => {
      try {
        if (regionId) {
          const { data, error } = await svc
            .from("regions")
            .select("id")
            .eq("id", regionId)
            .maybeSingle();
          if (error) return { error: "region lookup failed", status: 500 };
          if (!data) return { error: "region not found", status: 404 };
        }
        const files = await buildArchiveFiles(svc, regionId);
        return { files, scope: { regionId: regionId ?? null } };
      } catch (e) {
        return {
          error: e instanceof Error ? e.message : "build failed",
          status: 500,
        };
      }
    },
    zip: (files) => {
      const zip = new JSZip();
      for (const f of files) {
        zip.file(f.path, f.content);
      }
      return zip.generateAsync({ type: "uint8array" });
    },
    audit: async (scope) => {
      const { error } = await svc
        .from("audit_log")
        .insert(exportAuditInsert(gate.userId, scope));
      if (error) return { error: error.message };
    },
  });
});
