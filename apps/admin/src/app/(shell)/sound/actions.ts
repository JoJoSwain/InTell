"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { MusicCondition } from "@intell/shared";
import { createClient } from "@/lib/supabase/server";
import {
  canEditSound,
  isActiveStaff,
  loadStaff,
  type StaffRow,
} from "@/lib/staff";
import {
  type ActionAuthResult,
  type ServerActionResult,
  saveHref,
  serverActionError,
} from "@/lib/server-action-result";
import {
  DEFAULT_ZONE_BOUNDARY_GEOJSON,
  parseCommaSeparatedInts,
  parseMusicConditionJson,
  parsePolygonGeoJson,
  stemsOverMaxMessage,
} from "@/lib/sound/helpers";
import {
  groveCueAssetKindError,
  refuseMonoBed,
  resolveAssetKindError,
  validateMusicConditionAdmin,
} from "@/lib/sound/validate";

type SoundAuth = {
  supabase: Awaited<ReturnType<typeof createClient>>;
  staff: StaffRow;
};

async function requireSoundEditor(): Promise<ActionAuthResult<SoundAuth>> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/sign-in");
  const staff = await loadStaff(supabase, user.id);
  if (!isActiveStaff(staff) || !canEditSound(staff.role)) {
    return serverActionError("sound, editor or admin required");
  }
  return { ok: true, supabase, staff };
}

export async function saveAmbienceProfile(formData: FormData): Promise<ServerActionResult> {
  const auth = await requireSoundEditor();
  if (!auth.ok) return auth;
  const { supabase } = auth;
  const id = String(formData.get("id") ?? "");
  const density = Number(formData.get("density") ?? 1);
  const description = String(formData.get("description") ?? "").trim() || null;
  if (!id) return serverActionError("id required");
  if (!Number.isFinite(density) || density < 0) {
    return serverActionError("density must be a non-negative number");
  }
  const { error } = await supabase
    .from("ambience_profiles")
    .update({ density, description })
    .eq("id", id);
  if (error) return serverActionError(error.message);
  revalidatePath("/sound/profiles");
  revalidatePath(`/sound/profiles/${id}`);
  return { ok: true, href: saveHref(`/sound/profiles/${id}`) };
}

export async function saveAmbienceLayer(formData: FormData): Promise<ServerActionResult> {
  const auth = await requireSoundEditor();
  if (!auth.ok) return auth;
  const { supabase } = auth;
  const id = String(formData.get("id") ?? "");
  const profileId = String(formData.get("profile_id") ?? "");
  if (!id || !profileId) return serverActionError("layer id and profile required");

  const monthsRaw = String(formData.get("months") ?? "").trim();
  const nestingRaw = String(formData.get("nesting_mute_months") ?? "").trim();
  let months: number[];
  let nesting_mute_months: number[];
  try {
    months = parseCommaSeparatedInts(monthsRaw);
    nesting_mute_months = parseCommaSeparatedInts(nestingRaw);
  } catch (e) {
    return serverActionError(e instanceof Error ? e.message : "invalid months");
  }

  const payload = {
    name: String(formData.get("name") ?? "").trim(),
    kind: String(formData.get("kind") ?? "oneshot"),
    gain_db_min: Number(formData.get("gain_db_min") ?? 0),
    gain_db_max: Number(formData.get("gain_db_max") ?? 0),
    pan_min: Number(formData.get("pan_min") ?? -1),
    pan_max: Number(formData.get("pan_max") ?? 1),
    pitch_cents_min: Number(formData.get("pitch_cents_min") ?? 0),
    pitch_cents_max: Number(formData.get("pitch_cents_max") ?? 0),
    min_interval_s:
      String(formData.get("min_interval_s") ?? "").trim() === ""
        ? null
        : Number(formData.get("min_interval_s")),
    mean_interval_s:
      String(formData.get("mean_interval_s") ?? "").trim() === ""
        ? null
        : Number(formData.get("mean_interval_s")),
    max_concurrent: Number(formData.get("max_concurrent") ?? 1),
    crossfade_ms: Number(formData.get("crossfade_ms") ?? 4000),
    no_repeat_last: Number(formData.get("no_repeat_last") ?? 0),
    speaker_safe: formData.get("speaker_safe") === "on",
    wildlife_call: formData.get("wildlife_call") === "on",
    months,
    nesting_mute_months,
  };

  if (!payload.name) return serverActionError("name required");

  const { error } = await supabase
    .from("ambience_layers")
    .update(payload)
    .eq("id", id);
  if (error) return serverActionError(error.message);

  revalidatePath(`/sound/profiles/${profileId}`);
  revalidatePath(`/sound/profiles/${profileId}/layers/${id}`);
  return { ok: true, href: saveHref(`/sound/profiles/${profileId}/layers/${id}`) };
}

export async function saveLayerAssetWeights(
  formData: FormData,
): Promise<ServerActionResult> {
  const auth = await requireSoundEditor();
  if (!auth.ok) return auth;
  const { supabase } = auth;
  const layerId = String(formData.get("layer_id") ?? "");
  const profileId = String(formData.get("profile_id") ?? "");
  if (!layerId || !profileId) return serverActionError("layer required");

  const assetIds = formData.getAll("asset_id").map((v) => String(v));
  const weights = formData.getAll("weight").map((v) => Number(v));

  const uniqueAssetIds = [
    ...new Set(assetIds.map((a) => a.trim()).filter(Boolean)),
  ];
  if (uniqueAssetIds.length) {
    const { data: assets, error: aErr } = await supabase
      .from("audio_assets")
      .select("id, kind, channels")
      .in("id", uniqueAssetIds);
    if (aErr) return serverActionError(aErr.message);
    const byId = new Map(
      ((assets ?? []) as { id: string; kind: string; channels: number }[]).map(
        (a) => [a.id, a],
      ),
    );
    for (const id of uniqueAssetIds) {
      const asset = byId.get(id);
      if (!asset) return serverActionError(`asset ${id} not found`);
      const mono = refuseMonoBed(asset.kind, asset.channels);
      if (mono) return serverActionError(mono);
    }
  }

  const rows: { asset_id: string; weight: number }[] = [];
  for (let i = 0; i < assetIds.length; i++) {
    const asset_id = assetIds[i]?.trim() ?? "";
    const weight = weights[i];
    if (!asset_id) continue;
    if (!Number.isFinite(weight) || weight < 0) {
      return serverActionError("weights must be non-negative numbers");
    }
    rows.push({ asset_id, weight });
  }

  const { error } = await supabase.rpc("fn_set_layer_assets", {
    p_layer_id: layerId,
    p_assets: rows,
  });
  if (error) return serverActionError(error.message);

  revalidatePath(`/sound/profiles/${profileId}/layers/${layerId}`);
  return {
    ok: true,
    href: saveHref(`/sound/profiles/${profileId}/layers/${layerId}`),
  };
}

export async function saveAmbienceZone(formData: FormData): Promise<ServerActionResult> {
  const auth = await requireSoundEditor();
  if (!auth.ok) return auth;
  const { supabase } = auth;
  const id = String(formData.get("id") ?? "");
  const boundaryRaw = String(formData.get("boundary") ?? "");
  const priority = Number(formData.get("priority") ?? 0);
  const edgeFadeM = Number(formData.get("edge_fade_m") ?? 0);
  const name = String(formData.get("name") ?? "").trim();
  const profileId = String(formData.get("profile_id") ?? "").trim();
  if (!id || !name) return serverActionError("id and name required");
  if (!profileId) return serverActionError("profile required");

  const { error } = await supabase
    .from("ambience_zones")
    .update({ name, priority, edge_fade_m: edgeFadeM, profile_id: profileId })
    .eq("id", id);
  if (error) return serverActionError(error.message);

  if (boundaryRaw.trim()) {
    const geo = parsePolygonGeoJson(boundaryRaw);
    if (typeof geo !== "string") return serverActionError(geo.error);
    const { error: bErr } = await supabase.rpc("fn_admin_set_zone_boundary", {
      p_kind: "ambience",
      p_zone_id: id,
      p_boundary_geojson: geo,
    });
    if (bErr) return serverActionError(bErr.message);
  }

  revalidatePath("/sound/zones");
  return { ok: true, href: saveHref("/sound/zones") };
}

export async function saveMusicZone(formData: FormData): Promise<ServerActionResult> {
  const auth = await requireSoundEditor();
  if (!auth.ok) return auth;
  const { supabase } = auth;
  const id = String(formData.get("id") ?? "");
  const boundaryRaw = String(formData.get("boundary") ?? "");
  const priority = Number(formData.get("priority") ?? 0);
  const edgeFadeM = Number(formData.get("edge_fade_m") ?? 0);
  const name = String(formData.get("name") ?? "").trim();
  if (!id || !name) return serverActionError("id and name required");

  const { error } = await supabase
    .from("music_zones")
    .update({ name, priority, edge_fade_m: edgeFadeM })
    .eq("id", id);
  if (error) return serverActionError(error.message);

  if (boundaryRaw.trim()) {
    const geo = parsePolygonGeoJson(boundaryRaw);
    if (typeof geo !== "string") return serverActionError(geo.error);
    const { error: bErr } = await supabase.rpc("fn_admin_set_zone_boundary", {
      p_kind: "music",
      p_zone_id: id,
      p_boundary_geojson: geo,
    });
    if (bErr) return serverActionError(bErr.message);
  }

  revalidatePath("/sound/zones");
  return { ok: true, href: saveHref("/sound/zones") };
}

async function assertCueConditions(
  supabase: Awaited<ReturnType<typeof createClient>>,
  cueId: string,
  condition: MusicCondition,
  opts?: { groveId?: string | null; timeWindow?: string },
): Promise<string | null> {
  const { data: cue, error } = await supabase
    .from("music_cues")
    .select("id, grove_id, time_window, conditions")
    .eq("id", cueId)
    .maybeSingle();
  if (error) return error.message;
  if (!cue) return "cue not found";

  const fragmentIds = [
    ...(condition.heardAll ?? []),
    ...(condition.heardAny ?? []),
    ...(condition.notHeard ?? []),
  ];
  const existing = new Set<string>();
  if (fragmentIds.length) {
    const { data: frags, error: fErr } = await supabase
      .from("fragments")
      .select("id")
      .in("id", fragmentIds);
    if (fErr) return fErr.message;
    for (const f of frags ?? []) existing.add(f.id as string);
  }

  const groveId =
    opts && "groveId" in opts
      ? (opts.groveId ?? null)
      : (cue.grove_id as string | null);
  const window =
    opts?.timeWindow ?? (cue.time_window as string);
  let heardAllLengths: number[] = [
    condition.heardAll?.length ? condition.heardAll.length : 0,
  ];
  if (groveId) {
    const { data: siblings, error: sErr } = await supabase
      .from("music_cues")
      .select("id, conditions")
      .eq("grove_id", groveId)
      .eq("time_window", window);
    if (sErr) return sErr.message;
    heardAllLengths = [];
    for (const row of siblings ?? []) {
      const id = row.id as string;
      const cond =
        id === cueId
          ? condition
          : ((row.conditions ?? {}) as MusicCondition);
      const n = Array.isArray(cond.heardAll) ? cond.heardAll.length : 0;
      heardAllLengths.push(n);
    }
    if (!(siblings ?? []).some((r) => r.id === cueId)) {
      heardAllLengths.push(condition.heardAll?.length ? condition.heardAll.length : 0);
    }
  }

  return validateMusicConditionAdmin(condition, {
    existingFragmentIds: existing,
    heardAllLengthsInWindow: heardAllLengths,
  });
}

async function assertResolveKinds(
  supabase: Awaited<ReturnType<typeof createClient>>,
  assetIds: { id: string | null; label: string }[],
): Promise<string | null> {
  const ids = assetIds.map((a) => a.id).filter((id): id is string => Boolean(id));
  if (!ids.length) return null;
  const { data, error } = await supabase
    .from("audio_assets")
    .select("id, kind")
    .in("id", ids);
  if (error) return error.message;
  const byId = new Map(
    ((data ?? []) as { id: string; kind: string }[]).map((a) => [a.id, a.kind]),
  );
  for (const { id, label } of assetIds) {
    if (!id) continue;
    const kind = byId.get(id);
    if (!kind) return `${label}: asset not found`;
    const err = resolveAssetKindError(kind, label);
    if (err) return err;
  }
  return null;
}

export async function saveMusicCue(formData: FormData): Promise<ServerActionResult> {
  const auth = await requireSoundEditor();
  if (!auth.ok) return auth;
  const { supabase } = auth;
  const id = String(formData.get("id") ?? "");
  if (!id) return serverActionError("cue id required");

  const conditionsRaw = String(formData.get("conditions_json") ?? "{}");
  const parsed = parseMusicConditionJson(conditionsRaw);
  if ("error" in parsed) return serverActionError(parsed.error);

  const strict = MusicCondition.safeParse(parsed);
  if (!strict.success) {
    return serverActionError(strict.error.errors[0]?.message ?? "invalid conditions");
  }

  const groveId = String(formData.get("grove_id") ?? "").trim() || null;
  const musicZoneId =
    String(formData.get("music_zone_id") ?? "").trim() || null;
  const timeWindow = String(formData.get("time_window") ?? "").trim();
  if (timeWindow !== "day" && timeWindow !== "night") {
    return serverActionError("time_window must be day or night");
  }
  if ((groveId == null) === (musicZoneId == null)) {
    return serverActionError("set exactly one of grove or music zone");
  }

  const condErr = await assertCueConditions(supabase, id, strict.data, {
    groveId,
    timeWindow,
  });
  if (condErr) return serverActionError(condErr);

  const payload = {
    name: String(formData.get("name") ?? "").trim(),
    priority: Number(formData.get("priority") ?? 0),
    min_dwell_s: Number(formData.get("min_dwell_s") ?? 0),
    crossfade_ms: Number(formData.get("crossfade_ms") ?? 6000),
    grove_id: groveId,
    music_zone_id: musicZoneId,
    time_window: timeWindow as "day" | "night",
    resolve_root_asset_id:
      String(formData.get("resolve_root_asset_id") ?? "").trim() || null,
    resolve_branch_asset_id:
      String(formData.get("resolve_branch_asset_id") ?? "").trim() || null,
    resolve_leaf_asset_id:
      String(formData.get("resolve_leaf_asset_id") ?? "").trim() || null,
    conditions: strict.data,
  };

  if (!payload.name) return serverActionError("name required");

  const kindErr = await assertResolveKinds(supabase, [
    { id: payload.resolve_root_asset_id, label: "resolve root" },
    { id: payload.resolve_branch_asset_id, label: "resolve branch" },
    { id: payload.resolve_leaf_asset_id, label: "resolve leaf" },
  ]);
  if (kindErr) return serverActionError(kindErr);

  const { error } = await supabase.from("music_cues").update(payload).eq("id", id);
  if (error) return serverActionError(error.message);

  revalidatePath("/sound/music");
  revalidatePath(`/sound/music/cues/${id}`);
  return { ok: true, href: saveHref(`/sound/music/cues/${id}`) };
}

export async function saveMusicCueStems(
  formData: FormData,
): Promise<ServerActionResult> {
  const auth = await requireSoundEditor();
  if (!auth.ok) return auth;
  const { supabase } = auth;
  const cueId = String(formData.get("cue_id") ?? "");
  if (!cueId) return serverActionError("cue id required");

  const assetIds = formData.getAll("stem_asset_id").map((v) => String(v));
  const roles = formData.getAll("stem_role").map((v) => String(v));
  const gainDbs = formData.getAll("stem_gain_db").map((v) => Number(v));
  const stateGains = formData.getAll("stem_state_gains_json").map((v) =>
    String(v).trim(),
  );

  const stems: {
    asset_id: string;
    role: string;
    gain_db: number;
    state_gains: unknown;
  }[] = [];
  for (let i = 0; i < assetIds.length; i++) {
    const asset_id = assetIds[i]?.trim() ?? "";
    if (!asset_id) continue;
    const gain_db = gainDbs[i] ?? 0;
    const role = roles[i]?.trim() || "stem";
    let state_gains: unknown = [];
    const sgRaw = stateGains[i] ?? "[]";
    if (sgRaw.trim()) {
      try {
        state_gains = JSON.parse(sgRaw);
      } catch {
        return serverActionError("state_gains must be valid JSON array");
      }
    }
    stems.push({ asset_id, role, gain_db, state_gains });
  }

  const stemMsg = stemsOverMaxMessage(stems.length);
  if (stemMsg) return serverActionError(stemMsg);

  const { error } = await supabase.rpc("fn_set_music_cue_stems", {
    p_cue_id: cueId,
    p_stems: stems,
  });
  if (error) return serverActionError(error.message);

  revalidatePath(`/sound/music/cues/${cueId}`);
  return { ok: true, href: saveHref(`/sound/music/cues/${cueId}`) };
}

export async function saveGroveSoundCues(
  formData: FormData,
): Promise<ServerActionResult> {
  const auth = await requireSoundEditor();
  if (!auth.ok) return auth;
  const { supabase } = auth;
  const groveId = String(formData.get("grove_id") ?? "");
  if (!groveId) return serverActionError("grove id required");

  const depth = Number(formData.get("depth_bloom_texture_m") ?? 15);
  if (!Number.isFinite(depth) || depth <= 0) {
    return serverActionError("depth bloom texture must be positive");
  }
  const { error: gErr } = await supabase
    .from("groves")
    .update({ depth_bloom_texture_m: depth })
    .eq("id", groveId);
  if (gErr) return serverActionError(gErr.message);

  const kinds = [
    "beacon_root",
    "beacon_branch",
    "beacon_leaf",
    "threshold_motif_day",
    "threshold_motif_night",
  ] as const;

  const assetIdsByKind: { kind: (typeof kinds)[number]; assetId: string }[] = [];
  for (const kind of kinds) {
    const assetId = String(formData.get(`asset_${kind}`) ?? "").trim();
    if (assetId) assetIdsByKind.push({ kind, assetId });
  }

  if (assetIdsByKind.length) {
    const ids = assetIdsByKind.map((a) => a.assetId);
    const { data: assets, error: aErr } = await supabase
      .from("audio_assets")
      .select("id, kind")
      .in("id", ids);
    if (aErr) return serverActionError(aErr.message);
    const byId = new Map(
      ((assets ?? []) as { id: string; kind: string }[]).map((a) => [
        a.id,
        a.kind,
      ]),
    );
    for (const { kind, assetId } of assetIdsByKind) {
      const assetKind = byId.get(assetId);
      if (!assetKind) return serverActionError(`asset ${assetId} not found`);
      const kindErr = groveCueAssetKindError(kind, assetKind);
      if (kindErr) return serverActionError(kindErr);
    }
  }

  for (const kind of kinds) {
    const assetId = String(formData.get(`asset_${kind}`) ?? "").trim();
    const { data: existing } = await supabase
      .from("grove_sound_cues")
      .select("id")
      .eq("grove_id", groveId)
      .eq("kind", kind)
      .maybeSingle();

    if (!assetId) {
      if (existing?.id) {
        await supabase.from("grove_sound_cues").delete().eq("id", existing.id);
      }
      continue;
    }

    if (existing?.id) {
      const { error } = await supabase
        .from("grove_sound_cues")
        .update({ asset_id: assetId })
        .eq("id", existing.id);
      if (error) return serverActionError(error.message);
    } else {
      const { error } = await supabase.from("grove_sound_cues").insert({
        grove_id: groveId,
        kind,
        asset_id: assetId,
      });
      if (error) return serverActionError(error.message);
    }
  }

  revalidatePath(`/sound/groves/${groveId}/cues`);
  return { ok: true, href: saveHref(`/sound/groves/${groveId}/cues`) };
}

/** Register an uploaded H3 landcover grid. Always bumps version; never reuses the same sha. */
export async function registerLandcoverGrid(
  formData: FormData,
): Promise<ServerActionResult> {
  const auth = await requireSoundEditor();
  if (!auth.ok) return auth;
  const { supabase } = auth;
  const regionId = String(formData.get("region_id") ?? "");
  const filePath = String(formData.get("file_path") ?? "").trim();
  const source = String(formData.get("source") ?? "upload").trim() || "upload";
  const sha = String(formData.get("sha") ?? "").trim();
  const h3Resolution = Number(formData.get("h3_resolution") ?? 9);
  if (!regionId || !filePath) {
    return serverActionError("region and file path required");
  }
  if (!Number.isFinite(h3Resolution) || h3Resolution < 0 || h3Resolution > 15) {
    return serverActionError("h3_resolution must be 0–15");
  }

  if (!/^[0-9a-f]{64}$/i.test(sha)) {
    return serverActionError("sha must be a 64-char hex digest of the grid file");
  }
  const shaNorm = sha.toLowerCase();

  const { data: existing } = await supabase
    .from("landcover_grids")
    .select("version, sha, file_path")
    .eq("region_id", regionId)
    .maybeSingle();
  // Always a new version + new content-addressed object; refuse no-op re-register
  // of the same sha (staff should upload a new build).
  if (existing?.sha && existing.sha.toLowerCase() === shaNorm) {
    return serverActionError(
      "this grid sha is already registered for the region; rebuild the JSON for a new version",
    );
  }
  const version = (existing?.version ?? 0) + 1;
  const sourceLabel = `${source} sha:${shaNorm.slice(0, 12)}`;

  const row = {
    region_id: regionId,
    h3_resolution: h3Resolution,
    source: sourceLabel,
    file_path: filePath,
    version,
    generated_at: new Date().toISOString(),
    sha: shaNorm,
  };
  const { error } = await supabase
    .from("landcover_grids")
    .upsert(row, { onConflict: "region_id" });
  if (error) return serverActionError(error.message);
  revalidatePath("/sound/landcover");
  return { ok: true, href: saveHref("/sound/landcover") };
}

export async function createAmbienceProfile(
  formData: FormData,
): Promise<ServerActionResult> {
  const auth = await requireSoundEditor();
  if (!auth.ok) return auth;
  const { supabase } = auth;
  const slug = String(formData.get("slug") ?? "").trim();
  const name = String(formData.get("name") ?? "").trim();
  const regionId = String(formData.get("region_id") ?? "").trim() || null;
  const density = Number(formData.get("density") ?? 1);
  const description = String(formData.get("description") ?? "").trim() || null;
  if (!slug || !name) return serverActionError("slug and name required");
  if (!Number.isFinite(density) || density < 0.1 || density > 3) {
    return serverActionError("density must be between 0.1 and 3");
  }
  const { data, error } = await supabase
    .from("ambience_profiles")
    .insert({ slug, name, region_id: regionId, density, description })
    .select("id")
    .single();
  if (error) return serverActionError(error.message);
  const id = data.id as string;
  revalidatePath("/sound/profiles");
  return { ok: true, href: saveHref(`/sound/profiles/${id}`) };
}

export async function duplicateAmbienceProfile(
  formData: FormData,
): Promise<ServerActionResult> {
  const auth = await requireSoundEditor();
  if (!auth.ok) return auth;
  const { supabase } = auth;
  const sourceId = String(formData.get("source_id") ?? "").trim();
  const slug = String(formData.get("slug") ?? "").trim();
  const name = String(formData.get("name") ?? "").trim();
  if (!sourceId || !slug || !name) {
    return serverActionError("source, slug and name required");
  }
  const { data, error } = await supabase.rpc("fn_duplicate_ambience_profile", {
    p_source_id: sourceId,
    p_new_slug: slug,
    p_new_name: name,
  });
  if (error) return serverActionError(error.message);
  const id = data as string;
  revalidatePath("/sound/profiles");
  return { ok: true, href: saveHref(`/sound/profiles/${id}`) };
}

export async function createAmbienceLayer(
  formData: FormData,
): Promise<ServerActionResult> {
  const auth = await requireSoundEditor();
  if (!auth.ok) return auth;
  const { supabase } = auth;
  const profileId = String(formData.get("profile_id") ?? "").trim();
  const name = String(formData.get("name") ?? "").trim();
  const kind = String(formData.get("kind") ?? "oneshot").trim();
  const timeWindow = String(formData.get("time_window") ?? "day").trim();
  if (!profileId || !name) return serverActionError("profile and name required");
  if (kind !== "bed" && kind !== "oneshot") {
    return serverActionError("kind must be bed or oneshot");
  }
  if (timeWindow !== "day" && timeWindow !== "night") {
    return serverActionError("time_window must be day or night");
  }
  const row = {
    profile_id: profileId,
    name,
    kind,
    time_window: timeWindow as "day" | "night",
    mean_interval_s: kind === "oneshot" ? 14 : null,
    min_interval_s: kind === "oneshot" ? 5 : null,
    max_concurrent: kind === "bed" ? 1 : 2,
  };
  const { data, error } = await supabase
    .from("ambience_layers")
    .insert(row)
    .select("id")
    .single();
  if (error) return serverActionError(error.message);
  const id = data.id as string;
  revalidatePath(`/sound/profiles/${profileId}`);
  revalidatePath(`/sound/profiles/${profileId}/layers/${id}`);
  return {
    ok: true,
    href: saveHref(`/sound/profiles/${profileId}`),
  };
}

export async function duplicateAmbienceLayer(
  formData: FormData,
): Promise<ServerActionResult> {
  const auth = await requireSoundEditor();
  if (!auth.ok) return auth;
  const { supabase } = auth;
  const sourceId = String(formData.get("source_id") ?? "").trim();
  const profileId = String(formData.get("profile_id") ?? "").trim();
  if (!sourceId || !profileId) {
    return serverActionError("source layer and profile required");
  }
  const { data, error } = await supabase.rpc("fn_duplicate_ambience_layer", {
    p_source_id: sourceId,
  });
  if (error) return serverActionError(error.message);
  const id = data as string;
  revalidatePath(`/sound/profiles/${profileId}`);
  return {
    ok: true,
    href: saveHref(`/sound/profiles/${profileId}/layers/${id}`),
  };
}

export async function createAmbienceZone(
  formData: FormData,
): Promise<ServerActionResult> {
  const auth = await requireSoundEditor();
  if (!auth.ok) return auth;
  const { supabase } = auth;
  const regionId = String(formData.get("region_id") ?? "").trim();
  const profileId = String(formData.get("profile_id") ?? "").trim();
  const name = String(formData.get("name") ?? "").trim();
  const boundaryRaw =
    String(formData.get("boundary") ?? "").trim() ||
    DEFAULT_ZONE_BOUNDARY_GEOJSON;
  const priority = Number(formData.get("priority") ?? 100);
  const edgeFadeM = Number(formData.get("edge_fade_m") ?? 40);
  if (!regionId || !profileId || !name) {
    return serverActionError("region, profile and name required");
  }
  const geo = parsePolygonGeoJson(boundaryRaw);
  if (typeof geo !== "string") return serverActionError(geo.error);
  const { data, error } = await supabase.rpc("fn_admin_create_zone", {
    p_kind: "ambience",
    p_region_id: regionId,
    p_name: name,
    p_boundary_geojson: geo,
    p_profile_id: profileId,
    p_priority: priority,
    p_edge_fade_m: edgeFadeM,
  });
  if (error) return serverActionError(error.message);
  void data;
  revalidatePath("/sound/zones");
  return { ok: true, href: saveHref("/sound/zones") };
}

export async function createMusicZone(
  formData: FormData,
): Promise<ServerActionResult> {
  const auth = await requireSoundEditor();
  if (!auth.ok) return auth;
  const { supabase } = auth;
  const regionId = String(formData.get("region_id") ?? "").trim();
  const name = String(formData.get("name") ?? "").trim();
  const boundaryRaw =
    String(formData.get("boundary") ?? "").trim() ||
    DEFAULT_ZONE_BOUNDARY_GEOJSON;
  const priority = Number(formData.get("priority") ?? 100);
  const edgeFadeM = Number(formData.get("edge_fade_m") ?? 60);
  if (!regionId || !name) {
    return serverActionError("region and name required");
  }
  const geo = parsePolygonGeoJson(boundaryRaw);
  if (typeof geo !== "string") return serverActionError(geo.error);
  const { error } = await supabase.rpc("fn_admin_create_zone", {
    p_kind: "music",
    p_region_id: regionId,
    p_name: name,
    p_boundary_geojson: geo,
    p_profile_id: null,
    p_priority: priority,
    p_edge_fade_m: edgeFadeM,
  });
  if (error) return serverActionError(error.message);
  revalidatePath("/sound/zones");
  return { ok: true, href: saveHref("/sound/zones") };
}

export async function createMusicCue(
  formData: FormData,
): Promise<ServerActionResult> {
  const auth = await requireSoundEditor();
  if (!auth.ok) return auth;
  const { supabase } = auth;
  const name = String(formData.get("name") ?? "").trim();
  const groveId = String(formData.get("grove_id") ?? "").trim() || null;
  const musicZoneId =
    String(formData.get("music_zone_id") ?? "").trim() || null;
  const timeWindow = String(formData.get("time_window") ?? "day").trim();
  if (!name) return serverActionError("name required");
  if (timeWindow !== "day" && timeWindow !== "night") {
    return serverActionError("time_window must be day or night");
  }
  if ((groveId == null) === (musicZoneId == null)) {
    return serverActionError("set exactly one of grove or music zone");
  }
  const { data, error } = await supabase
    .from("music_cues")
    .insert({
      name,
      grove_id: groveId,
      music_zone_id: musicZoneId,
      time_window: timeWindow as "day" | "night",
      status: "draft",
      conditions: {},
    })
    .select("id")
    .single();
  if (error) return serverActionError(error.message);
  const id = data.id as string;
  revalidatePath("/sound/music");
  return { ok: true, href: saveHref(`/sound/music/cues/${id}`) };
}

export async function duplicateMusicCue(
  formData: FormData,
): Promise<ServerActionResult> {
  const auth = await requireSoundEditor();
  if (!auth.ok) return auth;
  const { supabase } = auth;
  const sourceId = String(formData.get("source_id") ?? "").trim();
  const name = String(formData.get("name") ?? "").trim();
  if (!sourceId || !name) return serverActionError("source and name required");
  const { data, error } = await supabase.rpc("fn_duplicate_music_cue", {
    p_source_id: sourceId,
    p_new_name: name,
  });
  if (error) return serverActionError(error.message);
  const id = data as string;
  revalidatePath("/sound/music");
  return { ok: true, href: saveHref(`/sound/music/cues/${id}`) };
}

export async function saveHushListenCue(
  formData: FormData,
): Promise<ServerActionResult> {
  const auth = await requireSoundEditor();
  if (!auth.ok) return auth;
  const { supabase } = auth;
  const id = String(formData.get("id") ?? "").trim();
  const assetId = String(formData.get("asset_id") ?? "").trim();
  if (!id || !assetId) return serverActionError("cue and asset required");

  const { data: asset, error: aErr } = await supabase
    .from("audio_assets")
    .select("id, kind")
    .eq("id", assetId)
    .maybeSingle();
  if (aErr) return serverActionError(aErr.message);
  if (!asset) return serverActionError("asset not found");
  if (asset.kind !== "voice_cue") {
    return serverActionError("hush_listen requires a voice_cue asset");
  }

  const { error } = await supabase
    .from("ui_cues")
    .update({ asset_id: assetId })
    .eq("id", id)
    .eq("key", "hush_listen");
  if (error) return serverActionError(error.message);
  revalidatePath("/sound/hush");
  return { ok: true, href: saveHref("/sound/hush") };
}

export async function saveLandcoverClassProfiles(
  formData: FormData,
): Promise<ServerActionResult> {
  const auth = await requireSoundEditor();
  if (!auth.ok) return auth;
  const { supabase } = auth;
  const codes = formData.getAll("code").map((v) => String(v));
  const profileIds = formData.getAll("profile_id").map((v) => String(v));
  if (!codes.length) return serverActionError("no class rows");

  const mappings: { code: number; profile_id: string | null }[] = [];
  for (let i = 0; i < codes.length; i++) {
    const code = Number(codes[i]);
    if (!Number.isFinite(code)) {
      return serverActionError(`invalid class code ${codes[i]}`);
    }
    const profile_id = (profileIds[i] ?? "").trim() || null;
    mappings.push({ code, profile_id });
  }

  const { error } = await supabase.rpc("fn_set_landcover_class_profiles", {
    p_mappings: mappings,
  });
  if (error) return serverActionError(error.message);
  revalidatePath("/sound/landcover");
  return { ok: true, href: saveHref("/sound/landcover") };
}
