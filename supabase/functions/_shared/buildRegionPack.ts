import type { SupabaseClient } from "npm:@supabase/supabase-js@2.119.2";
import { computeTies } from "./from-shared/ties.ts";
import { parseSnapshot } from "./from-shared/snapshots.ts";
import { persistPackIfChanged, type PackPersistResult } from "./packPersist.ts";
import { copyLandcoverGridToPublic } from "./storage.ts";

function maxTs(values: (string | null | undefined)[]): string {
  let best = "1970-01-01T00:00:00.000Z";
  for (const v of values) {
    if (!v) continue;
    const iso = new Date(v).toISOString();
    if (iso > best) best = iso;
  }
  return best;
}

export type AssembledRegionPack = {
  pack: Record<string, unknown>;
  assetShas: string[];
  bytesTotal: number;
};

/** Assemble a region pack body without persisting (Simulator / preview). */
export async function assembleRegionPackObject(
  client: SupabaseClient,
  regionId: string,
  opts: { copyLandcover?: boolean } = {},
): Promise<AssembledRegionPack> {
  const watermarks: string[] = [];
  const assetMap = new Map<
    string,
    { sha: string; ext: string; bytes: number; kind: string }
  >();

  const { data: region, error: rErr } = await client
    .from("regions")
    .select("id, timezone, pack_version, updated_at")
    .eq("id", regionId)
    .single();
  if (rErr || !region) throw new Error(`region ${regionId}: ${rErr?.message}`);
  watermarks.push(region.updated_at);

  const { data: sunPt, error: sunErr } = await client.rpc("fn_pack_geog_geojson", {
    p_scope: "region_sun",
    p_id: regionId,
  });
  if (sunErr || !sunPt) {
    throw new Error(`sun reference: ${sunErr?.message ?? "null"}`);
  }
  const coords = (sunPt as { coordinates: [number, number] }).coordinates;
  const sunReference = { lng: coords[0], lat: coords[1] };

  const { data: profileRows } = await client
    .from("published_snapshots")
    .select("data, published_at")
    .eq("entity", "ambience_profile");
  const ambienceProfiles = [];
  for (const row of profileRows ?? []) {
    const p = parseSnapshot("ambience_profile", row.data);
    if (p.regionId && p.regionId !== regionId) continue;
    if (p.regionId == null) continue; // skip global in M3a region pack unless needed
    watermarks.push(row.published_at);
    for (const layer of p.layers) {
      for (const sha of layer.assetShas) {
        const { data: a } = await client
          .from("audio_assets")
          .select("sha256, ext, bytes, kind")
          .eq("sha256", sha)
          .maybeSingle();
        if (a) {
          assetMap.set(a.sha256, {
            sha: a.sha256,
            ext: a.ext,
            bytes: a.bytes,
            kind: a.kind,
          });
        }
      }
    }
    const profileEntry: Record<string, unknown> = {
      id: p.id,
      slug: p.slug,
      name: p.name,
      layers: p.layers.map((l) => {
        const layer: Record<string, unknown> = {
          id: l.id,
          name: l.name,
          kind: l.kind,
          timeWindow: l.timeWindow,
          wildlifeCall: l.wildlifeCall,
          speakerSafe: l.speakerSafe,
          assetShas: l.assetShas,
        };
        if (l.months) layer.months = l.months;
        if (l.nestingMuteMonths) layer.nestingMuteMonths = l.nestingMuteMonths;
        if (l.gainDbMin !== undefined) layer.gainDbMin = l.gainDbMin;
        if (l.gainDbMax !== undefined) layer.gainDbMax = l.gainDbMax;
        if (l.panMin !== undefined) layer.panMin = l.panMin;
        if (l.panMax !== undefined) layer.panMax = l.panMax;
        // SOUND-V2 Part 2: always emit pan mode/amount (defaults range / 0.8).
        layer.panMode = l.panMode ?? "range";
        layer.panAmount =
          l.panAmount != null ? Number(l.panAmount) : 0.8;
        if (l.pitchCentsMin !== undefined) layer.pitchCentsMin = l.pitchCentsMin;
        if (l.pitchCentsMax !== undefined) layer.pitchCentsMax = l.pitchCentsMax;
        if (l.meanIntervalS != null) layer.meanIntervalS = l.meanIntervalS;
        if (l.minIntervalS != null) layer.minIntervalS = l.minIntervalS;
        if (l.maxConcurrent !== undefined) layer.maxConcurrent = l.maxConcurrent;
        if (l.noRepeatLast !== undefined) layer.noRepeatLast = l.noRepeatLast;
        if (l.crossfadeMs !== undefined) layer.crossfadeMs = l.crossfadeMs;
        if (l.assetWeights && l.assetWeights.length > 0) {
          layer.assetWeights = l.assetWeights;
        }
        return layer;
      }),
    };
    if (p.density !== undefined) profileEntry.density = p.density;
    ambienceProfiles.push(profileEntry);
  }

  const { data: zoneRows } = await client
    .from("published_snapshots")
    .select("data, published_at")
    .eq("entity", "ambience_zone");
  const ambienceZones = [];
  for (const row of zoneRows ?? []) {
    const z = parseSnapshot("ambience_zone", row.data);
    if (z.regionId !== regionId || z.status !== "published") continue;
    watermarks.push(row.published_at);
    ambienceZones.push({
      id: z.id,
      boundary: z.boundary,
      profileSlug: z.profileSlug,
      priority: z.priority,
      edgeFadeM: z.edgeFadeM,
    });
  }

  const { data: mzRows } = await client
    .from("published_snapshots")
    .select("data, published_at")
    .eq("entity", "music_zone");
  const musicZones = [];
  for (const row of mzRows ?? []) {
    const z = parseSnapshot("music_zone", row.data);
    if (z.regionId !== regionId || z.status !== "published") continue;
    watermarks.push(row.published_at);
    musicZones.push({
      id: z.id,
      boundary: z.boundary,
      edgeFadeM: z.edgeFadeM,
    });
  }

  const { data: cueRows } = await client
    .from("published_snapshots")
    .select("data, published_at")
    .eq("entity", "music_cue");
  const musicCues = [];
  for (const row of cueRows ?? []) {
    const cue = parseSnapshot("music_cue", row.data);
    if (cue.status !== "published" || !cue.musicZoneId) continue;
    if (!musicZones.some((z) => z.id === cue.musicZoneId)) continue;
    watermarks.push(row.published_at);
    for (const s of cue.stems) {
      const { data: a } = await client
        .from("audio_assets")
        .select("sha256, ext, bytes, kind")
        .eq("sha256", s.assetSha)
        .maybeSingle();
      if (a) {
        assetMap.set(a.sha256, {
          sha: a.sha256,
          ext: a.ext,
          bytes: a.bytes,
          kind: a.kind,
        });
      }
    }
    musicCues.push({
      id: cue.id,
      zoneId: cue.musicZoneId,
      timeWindow: cue.timeWindow,
      priority: cue.priority,
      conditions: cue.conditions,
      minDwellS: cue.minDwellS,
      crossfadeMs: cue.crossfadeMs,
      stems: cue.stems.map((s) => ({
        assetSha: s.assetSha,
        role: s.role,
        gainDb: s.gainDb,
        stateGains: s.stateGains.map((r) => ({
          when: r.when,
          gainDb: r.gain_db,
        })),
        loopStartMs: s.loopStartMs ?? null,
        loopEndMs: s.loopEndMs ?? null,
      })),
    });
  }

  const { data: uiRows } = await client
    .from("published_snapshots")
    .select("data, published_at")
    .eq("entity", "ui_cue");
  const uiCues = [];
  for (const row of uiRows ?? []) {
    const u = parseSnapshot("ui_cue", row.data);
    if (u.status !== "published") continue;
    if (u.regionId && u.regionId !== regionId) continue;
    watermarks.push(row.published_at);
    const { data: a } = await client
      .from("audio_assets")
      .select("sha256, ext, bytes, kind")
      .eq("sha256", u.assetSha)
      .maybeSingle();
    if (a) {
      assetMap.set(a.sha256, {
        sha: a.sha256,
        ext: a.ext,
        bytes: a.bytes,
        kind: a.kind,
      });
    }
    uiCues.push({
      key: u.key,
      language: u.language,
      assetSha: u.assetSha,
    });
  }

  const { data: landcover } = await client
    .from("landcover_grids")
    .select("*")
    .eq("region_id", regionId)
    .maybeSingle();
  const { data: landcoverClasses } = await client
    .from("landcover_classes")
    .select("code, name, profile_id");

  let landcoverOut: Record<string, unknown> | null = null;
  if (landcover) {
    const rawSha = String(landcover.sha ?? "");
    const gridSha = /^[0-9a-f]{64}$/i.test(rawSha) ? rawSha.toLowerCase() : null;
    if (gridSha) {
      if (opts.copyLandcover !== false) {
        try {
          await copyLandcoverGridToPublic(
            client,
            gridSha,
            String(landcover.file_path),
          );
        } catch (err) {
          // Pack still carries gridSha; phones fetch landcover/{sha}.* when present.
          console.warn(
            `landcover copy skipped: ${err instanceof Error ? err.message : String(err)}`,
          );
        }
      }
      const classes = [];
      for (const c of landcoverClasses ?? []) {
        const { data: prof } = c.profile_id
          ? await client
              .from("ambience_profiles")
              .select("slug")
              .eq("id", c.profile_id)
              .maybeSingle()
          : { data: null };
        classes.push({
          code: String(c.code),
          profileSlug: prof?.slug ?? "",
        });
      }
      landcoverOut = {
        gridSha,
        h3Resolution: landcover.h3_resolution,
        classes,
      };
    }
  }

  // M8 / ADR 0011 Chronicles: meetable carded characters whose home grove is in this region.
  const { data: regionGroves } = await client
    .from("groves")
    .select("id, music_key")
    .eq("region_id", regionId);
  const groveIdsInRegion = new Set((regionGroves ?? []).map((g) => String(g.id)));
  const musicKeyByGrove = new Map<string, string>();
  for (const g of regionGroves ?? []) {
    const key = g.music_key != null ? String(g.music_key).trim() : "";
    if (key) musicKeyByGrove.set(String(g.id), key);
  }

  const { data: fragSnapRows } = await client
    .from("published_snapshots")
    .select("data, published_at")
    .eq("entity", "fragment");
  type FragInfo = {
    id: string;
    groveId: string;
    storyOrder: number;
    status: string;
    teaser: Record<string, string>;
    characters: {
      characterId: string;
      introduces: boolean;
      isPrimary?: boolean;
    }[];
  };
  const fragById = new Map<string, FragInfo>();
  for (const row of fragSnapRows ?? []) {
    const f = parseSnapshot("fragment", row.data);
    watermarks.push(row.published_at);
    fragById.set(f.id, {
      id: f.id,
      groveId: f.groveId,
      storyOrder: f.storyOrder,
      status: f.status,
      teaser: f.teaser as Record<string, string>,
      characters: f.characters.map((c) => ({
        characterId: c.characterId,
        introduces: c.introduces,
        ...(c.isPrimary === true ? { isPrimary: true } : {}),
      })),
    });
  }

  const { data: charSnapRows } = await client
    .from("published_snapshots")
    .select("data, published_at")
    .eq("entity", "character");

  type ChronicleCandidate = {
    sortStoryOrder: number;
    sortFragId: string;
    entry: Record<string, unknown>;
  };
  const chronicleCandidates: ChronicleCandidate[] = [];

  // Featuring incidence for ties (published fragments only).
  type FeatLink = {
    fragmentId: string;
    characterId: string;
    fragmentStatus: string;
  };
  const featuringLinks: FeatLink[] = [];
  for (const f of fragById.values()) {
    for (const link of f.characters) {
      featuringLinks.push({
        fragmentId: f.id,
        characterId: link.characterId,
        fragmentStatus: f.status,
      });
    }
  }

  type CharMeta = {
    id: string;
    englishName: string;
    hasCard: boolean;
  };
  const allCharMeta: CharMeta[] = [];
  for (const row of charSnapRows ?? []) {
    const c = parseSnapshot("character", row.data);
    const en =
      c.publicName && typeof c.publicName === "object" && "en" in c.publicName
        ? String((c.publicName as { en?: string }).en ?? "")
        : "";
    allCharMeta.push({
      id: c.id,
      englishName: en,
      hasCard: Boolean(c.hasCard),
    });
  }

  function l10nBlank(value: unknown): boolean {
    if (value == null || typeof value !== "object") return true;
    const en = (value as { en?: unknown }).en;
    return typeof en !== "string" || en.trim() === "";
  }

  for (const row of charSnapRows ?? []) {
    const c = parseSnapshot("character", row.data);
    if (c.status !== "published") continue;
    if (!c.hasCard) continue;
    if (!c.homeGroveId || !groveIdsInRegion.has(c.homeGroveId)) continue;

    const introFrags = [...fragById.values()]
      .filter(
        (f) =>
          f.status === "published" &&
          f.characters.some(
            (link) => link.characterId === c.id && link.introduces,
          ),
      )
      .sort(
        (a, b) =>
          a.storyOrder - b.storyOrder || a.id.localeCompare(b.id),
      );
    const firstIntro = introFrags[0];
    if (!firstIntro) continue;

    watermarks.push(row.published_at);

    if (!c.portraitImageId) continue;
    const { data: imgRow } = await client
      .from("published_snapshots")
      .select("data")
      .eq("entity", "image")
      .eq("entity_id", c.portraitImageId)
      .maybeSingle();
    if (!imgRow) continue;
    const img = parseSnapshot("image", imgRow.data);
    assetMap.set(img.sha256, {
      sha: img.sha256,
      ext: img.ext,
      bytes: img.bytes,
      kind: "image",
    });

    let leitmotifSha: string | undefined;
    if (c.leitmotifAssetId) {
      const { data: audio } = await client
        .from("audio_assets")
        .select("sha256, ext, bytes, kind")
        .eq("id", c.leitmotifAssetId)
        .maybeSingle();
      if (audio) {
        leitmotifSha = audio.sha256;
        assetMap.set(audio.sha256, {
          sha: audio.sha256,
          ext: audio.ext,
          bytes: audio.bytes,
          kind: audio.kind,
        });
      }
    }

    const highlights = [];
    for (const h of [...(c.highlights ?? [])].sort((a, b) => a.slot - b.slot)) {
      const frag = fragById.get(h.fragmentId);
      if (!frag) continue;
      if (frag.status !== "published" && frag.status !== "retired") continue;
      highlights.push({
        slot: h.slot,
        fragmentId: h.fragmentId,
        groveId: frag.groveId,
        title: h.title,
        teaser: frag.teaser,
        retired: frag.status === "retired",
      });
    }

    const entry: Record<string, unknown> = {
      id: c.id,
      publicName: c.publicName,
      cardDescription: c.publicIntro,
      portraitSha: img.sha256,
      portraitAlt: img.altText,
      homeGroveId: c.homeGroveId,
      leitmotifDescription: c.leitmotifDescription ?? {},
      highlights,
    };
    if (leitmotifSha) entry.leitmotifSha = leitmotifSha;

    // ADR 0011 optional chronicles fields (schema 3 additive).
    if (c.cardRole && !l10nBlank(c.cardRole)) entry.role = c.cardRole;
    if (c.cardQuote && !l10nBlank(c.cardQuote)) {
      entry.fieldNote = c.cardQuote;
      if (c.cardQuoteFragmentId) entry.fieldNoteFragmentId = c.cardQuoteFragmentId;
    }
    const homeKey = musicKeyByGrove.get(c.homeGroveId);
    if (homeKey) entry.homeGroveKey = homeKey;

    const ties = computeTies(c.id, allCharMeta, featuringLinks);
    if (ties.length > 0) entry.ties = ties;

    // ADR 0015 — primary + earlier Contingency history (card home for Earlier rows).
    const primaryFragIds = [...fragById.values()]
      .filter(
        (f) =>
          (f.status === "published" || f.status === "retired") &&
          f.characters.some(
            (link) => link.characterId === c.id && link.isPrimary === true,
          ),
      )
      .map((f) => f.id);
    const historyFragmentIds: string[] = [];
    for (const fid of primaryFragIds) {
      const { data: revs } = await client
        .from("fragment_revisions")
        .select("revision_no, change_kind")
        .eq("fragment_id", fid);
      const contingents = (revs ?? [])
        .filter((r) => r.change_kind === "contingency")
        .map((r) => Number(r.revision_no));
      if (contingents.length < 2) continue;
      const current = Math.max(...contingents);
      if (contingents.some((n) => n < current)) historyFragmentIds.push(fid);
    }
    historyFragmentIds.sort();
    if (historyFragmentIds.length > 0) {
      entry.historyFragmentIds = historyFragmentIds;
    }

    chronicleCandidates.push({
      sortStoryOrder: firstIntro.storyOrder,
      sortFragId: firstIntro.id,
      entry,
    });
  }

  chronicleCandidates.sort(
    (a, b) =>
      a.sortStoryOrder - b.sortStoryOrder ||
      a.sortFragId.localeCompare(b.sortFragId) ||
      String(a.entry.id).localeCompare(String(b.entry.id)),
  );

  const assets = [...assetMap.values()].sort((a, b) => a.sha.localeCompare(b.sha));

  const pack: Record<string, unknown> = {
    schema: 3,
    regionId,
    packVersion: 0,
    builtAt: maxTs(watermarks),
    timezone: region.timezone,
    sunReference: { lat: sunReference.lat, lng: sunReference.lng },
    ambienceProfiles: ambienceProfiles.sort((a, b) =>
      String(a.slug).localeCompare(String(b.slug)),
    ),
    landcover: landcoverOut,
    ambienceZones: ambienceZones.sort((a, b) => String(a.id).localeCompare(String(b.id))),
    musicZones: musicZones.sort((a, b) => String(a.id).localeCompare(String(b.id))),
    musicCues: musicCues.sort((a, b) => String(a.id).localeCompare(String(b.id))),
    uiCues: uiCues.sort((a, b) => a.key.localeCompare(b.key) || a.language.localeCompare(b.language)),
    chronicles: {
      characters: chronicleCandidates.map((c) => c.entry),
    },
    assets: assets.map((a) => ({
      sha: a.sha,
      ext: a.ext,
      bytes: a.bytes,
      kind: a.kind,
    })),
  };

  return {
    pack,
    assetShas: assets.map((a) => a.sha.toLowerCase()),
    bytesTotal: assets.reduce((n, a) => n + a.bytes, 0),
  };
}

export async function buildRegionPack(
  client: SupabaseClient,
  regionId: string,
  reason?: string,
  releaseId?: string,
): Promise<PackPersistResult> {
  const assembled = await assembleRegionPackObject(client, regionId, {
    copyLandcover: true,
  });
  return persistPackIfChanged(client, {
    scope: "region",
    scopeId: regionId,
    body: assembled.pack,
    assetShas: assembled.assetShas,
    bytesTotal: assembled.bytesTotal,
    reason,
    releaseId,
  });
}
