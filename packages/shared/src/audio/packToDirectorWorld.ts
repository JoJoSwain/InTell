/**
 * Convert GrovePack + RegionPack (+ optional landcover grid) → DirectorWorld.
 * Shared by admin Simulator and mobile (M7-A1).
 */
import type { GrovePack, RegionPack } from "../schemas/packs";
import {
  DEFAULT_DEPTH_BLOOM_TEXTURE_M,
  DEFAULT_HUSH_INTERVAL_MIN,
} from "./soundFeatures";
import type {
  AmbienceLayerInput,
  AmbienceProfileInput,
  AmbienceZoneInput,
} from "./ambience";
import type { DirectorFragment, DirectorMusicCue, DirectorWorld } from "./directorTypes";
import { landcoverCellsAt, type LandcoverGrid } from "../geo/landcover";
import { GROVE_MUSIC_EDGE_FADE_M } from "./music";
import { musicBoundaryHull } from "../geo/musicHull";
import type { GeoJsonArea, GeoJsonPolygon } from "../geo/polygon";

export type PackToDirectorWorldOptions = {
  /** Loaded landcover JSON (cells map). When omitted with a listener, cells are null. */
  landcoverGrid?: LandcoverGrid | null;
  /** Point used for `landcoverCellsAt`. Defaults to opening fragment / first fragment. */
  listener?: { lat: number; lng: number } | null;
  timeZone?: string;
  hushIntervalMin?: number;
  engineCaps?: DirectorWorld["engineCaps"];
  /**
   * Session unlock set (SOUND-V2). Fragments not in the set are marked `locked`
   * (including pack-physical). When omitted, pack physical|standard is kept.
   */
  unlockedIds?: ReadonlySet<string>;
};

function l10nEn(value: unknown): string {
  if (value && typeof value === "object" && "en" in value) {
    const en = (value as { en?: unknown }).en;
    if (typeof en === "string") return en;
  }
  return "";
}

function multiToPolygon(
  boundary: GrovePack["grove"]["boundary"],
): GeoJsonPolygon {
  const first = boundary.coordinates[0]?.[0];
  if (!first || first.length < 4) {
    return {
      type: "Polygon",
      coordinates: [
        [
          [-111.93, 40.96],
          [-111.92, 40.96],
          [-111.92, 40.962],
          [-111.93, 40.962],
          [-111.93, 40.96],
        ],
      ],
    };
  }
  return { type: "Polygon", coordinates: [first as [number, number][]] };
}

function mapProfiles(region: RegionPack): AmbienceProfileInput[] {
  return region.ambienceProfiles.map((p) => {
    const layers: AmbienceLayerInput[] = p.layers.map((l) => ({
      id: l.id,
      kind: l.kind === "bed" ? "bed" : "oneshot",
      timeWindow: l.timeWindow,
      months: l.months ?? [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12],
      wildlifeCall: l.wildlifeCall,
      nestingMuteMonths: l.nestingMuteMonths ?? [],
      speakerSafe: l.speakerSafe,
      gainDbMin: l.gainDbMin ?? -18,
      gainDbMax: l.gainDbMax ?? -10,
      panMode: l.panMode,
      panAmount: l.panAmount,
      panMin: l.panMin ?? -0.5,
      panMax: l.panMax ?? 0.5,
      pitchCentsMin: l.pitchCentsMin ?? 0,
      pitchCentsMax: l.pitchCentsMax ?? 0,
      noRepeatLast: l.noRepeatLast ?? 1,
      crossfadeMs: l.crossfadeMs ?? 4000,
      meanIntervalS: l.meanIntervalS,
      minIntervalS: l.minIntervalS,
      maxConcurrent: l.maxConcurrent,
      assets: l.assetShas.map((sha, i) => ({
        sha,
        weight: l.assetWeights?.[i] ?? 1,
      })),
    }));
    return { slug: p.slug, density: p.density ?? 1, layers };
  });
}

function mapZones(
  grove: GrovePack,
  region: RegionPack,
): AmbienceZoneInput[] {
  const fromGrove = grove.ambienceZones.map((z) => ({
    id: z.id,
    boundary: z.boundary,
    profileSlug: z.profileSlug,
    priority: z.priority,
    edgeFadeM: z.edgeFadeM,
  }));
  const fromRegion = region.ambienceZones.map((z) => ({
    id: z.id,
    boundary: z.boundary,
    profileSlug: z.profileSlug,
    priority: z.priority,
    edgeFadeM: z.edgeFadeM,
  }));
  return [...fromGrove, ...fromRegion];
}

function mapMusicCues(
  grove: GrovePack,
  region: RegionPack,
): DirectorMusicCue[] {
  const hull = musicBoundaryHull(
    grove.fragments.map((f) => ({
      id: f.id,
      tier: f.tier,
      lat: f.lat,
      lng: f.lng,
    })),
  );
  const groveBoundary: GeoJsonArea =
    hull ?? multiToPolygon(grove.grove.boundary);
  const cues: DirectorMusicCue[] = [];

  for (const c of grove.music.cues) {
    cues.push({
      id: c.id,
      timeWindow: c.timeWindow,
      priority: c.priority,
      conditions: c.conditions,
      minDwellS: c.minDwellS,
      crossfadeMs: c.crossfadeMs,
      // Authored zone wins; else convex hull of all fragment circles.
      boundary: c.zone ?? groveBoundary,
      edgeFadeM: c.edgeFadeM ?? GROVE_MUSIC_EDGE_FADE_M,
      stems: c.stems.map((s) => ({
        assetSha: s.assetSha,
        role: s.role,
        gainDb: s.gainDb,
        stateGains: s.stateGains,
      })),
      resolveRootSha: c.resolveRootAssetSha,
      resolveBranchSha: c.resolveBranchAssetSha,
      resolveLeafSha: c.resolveLeafAssetSha,
    });
  }

  for (const c of region.musicCues) {
    const zone = region.musicZones.find((z) => z.id === c.zoneId);
    if (!zone) continue;
    cues.push({
      id: c.id,
      timeWindow: c.timeWindow,
      priority: c.priority,
      conditions: c.conditions,
      minDwellS: c.minDwellS,
      crossfadeMs: c.crossfadeMs,
      boundary: zone.boundary,
      edgeFadeM: zone.edgeFadeM,
      stems: c.stems.map((s) => ({
        assetSha: s.assetSha,
        role: s.role,
        gainDb: s.gainDb,
        stateGains: s.stateGains,
      })),
    });
  }

  return cues;
}

function packVisibility(
  visibility: "standard" | "physical",
): "standard" | "physical" {
  return visibility === "physical" ? "physical" : "standard";
}

/**
 * Session unlock → director visibility. Not unlocked (including pack-physical)
 * becomes `locked`.
 */
export function directorFragmentVisibility(
  packVisibility: "standard" | "physical",
  unlocked: boolean,
): DirectorFragment["visibility"] {
  return unlocked ? packVisibility : "locked";
}

function mapFragments(
  grove: GrovePack,
  unlockedIds?: ReadonlySet<string>,
): DirectorFragment[] {
  const breathByFragment = new Map<string, number[]>();
  const swellByFragment = new Map<
    string,
    NonNullable<DirectorFragment["swellCuesMsByWindow"]>
  >();
  const narrationByFragment = new Map<
    string,
    NonNullable<DirectorFragment["narrationShaByWindow"]>
  >();
  const chordByFragment = new Map<
    string,
    NonNullable<DirectorFragment["chordShaByWindow"]>
  >();

  for (const rev of grove.revisions) {
    for (const v of rev.versions) {
      if (v.breathPointsMs?.length) {
        breathByFragment.set(rev.fragmentId, [...v.breathPointsMs]);
      }
      const swell =
        "swellCuesMs" in v
          ? (v as { swellCuesMs?: number[] }).swellCuesMs
          : undefined;
      if (swell?.length) {
        const swells = swellByFragment.get(rev.fragmentId) ?? {};
        swells[v.timeWindow] = [...swell];
        swellByFragment.set(rev.fragmentId, swells);
      }
      const existing = narrationByFragment.get(rev.fragmentId) ?? {};
      existing[v.timeWindow] = v.assetSha;
      narrationByFragment.set(rev.fragmentId, existing);
      const chordSha =
        "chordSha" in v
          ? (v as { chordSha?: string }).chordSha
          : undefined;
      if (chordSha) {
        const chords = chordByFragment.get(rev.fragmentId) ?? {};
        chords[v.timeWindow] = chordSha;
        chordByFragment.set(rev.fragmentId, chords);
      }
    }
  }

  return grove.fragments.map((f) => {
    const packVis = packVisibility(f.visibility);
    const unlocked = unlockedIds ? unlockedIds.has(f.id) : true;
    return {
      id: f.id,
      lat: f.lat,
      lng: f.lng,
      radiusM: f.radiusM ?? 10.67,
      tier: f.tier,
      visibility: directorFragmentVisibility(packVis, unlocked),
      title: l10nEn(f.title) || f.id.slice(0, 8),
      beaconSha: f.beaconAssetSha ?? null,
      chordShaByWindow: chordByFragment.get(f.id),
      teaserLockedSha: f.teaserLockedAssetSha ?? null,
      resolveSha: f.resolveAssetSha ?? null,
      breathPointsMs: breathByFragment.get(f.id),
      swellCuesMsByWindow: swellByFragment.get(f.id),
      narrationShaByWindow: narrationByFragment.get(f.id),
    };
  });
}

function groveBeaconByTier(
  grove: GrovePack,
): DirectorWorld["groveBeaconByTier"] {
  const out: DirectorWorld["groveBeaconByTier"] = {};
  for (const cue of grove.soundCues ?? []) {
    if (cue.kind === "beacon_root") out.root = cue.assetSha;
    else if (cue.kind === "beacon_branch") out.branch = cue.assetSha;
    else if (cue.kind === "beacon_leaf") out.leaf = cue.assetSha;
  }
  return out;
}

function resolveListener(
  grove: GrovePack,
  listener: PackToDirectorWorldOptions["listener"],
): { lat: number; lng: number } | null {
  if (listener) return listener;
  const opening = grove.fragments.find(
    (f) => f.id === grove.grove.openingFragmentId,
  );
  if (opening) return { lat: opening.lat, lng: opening.lng };
  const first = grove.fragments[0];
  if (first) return { lat: first.lat, lng: first.lng };
  return null;
}

export function packToDirectorWorld(
  grove: GrovePack,
  region: RegionPack,
  options: PackToDirectorWorldOptions = {},
): DirectorWorld {
  const classToProfile = new Map<string, string>();
  for (const c of region.landcover?.classes ?? []) {
    classToProfile.set(c.code, c.profileSlug);
  }

  const point = resolveListener(grove, options.listener);
  let landcoverCells: (string | null)[] = [
    null,
    null,
    null,
    null,
    null,
    null,
    null,
  ];
  if (options.landcoverGrid && point) {
    landcoverCells = landcoverCellsAt(options.landcoverGrid, point);
  }

  const motifDay = grove.soundCues?.find((s) => s.kind === "threshold_motif_day");
  const motifNight = grove.soundCues?.find(
    (s) => s.kind === "threshold_motif_night",
  );
  const hush = region.uiCues.find((u) => u.key === "hush_listen");
  const lockedCue = region.uiCues.find((u) => u.key === "locked_cue");

  return {
    groveId: grove.groveId,
    timeZone: options.timeZone ?? region.timezone,
    allowsSpeakerWildlife: grove.grove.allowsSpeakerWildlifeSounds,
    hushIntervalMin: options.hushIntervalMin ?? DEFAULT_HUSH_INTERVAL_MIN,
    depthBloomTextureM:
      grove.grove.depthBloomTextureM ?? DEFAULT_DEPTH_BLOOM_TEXTURE_M,
    fragments: mapFragments(grove, options.unlockedIds),
    musicCues: mapMusicCues(grove, region),
    ambienceZones: mapZones(grove, region),
    ambienceProfiles: mapProfiles(region),
    classToProfile,
    landcoverCells,
    motifDaySha: motifDay?.assetSha ?? null,
    motifNightSha: motifNight?.assetSha ?? null,
    groveBeaconByTier: groveBeaconByTier(grove),
    lockedCueSha: lockedCue?.assetSha ?? null,
    hushListenSha: hush?.assetSha ?? null,
    engineCaps: options.engineCaps ?? {
      canStreamBeds: false,
      narrationDecodeHz: 24_000,
    },
    tempoBpm: grove.grove.music?.tempoBpm ?? null,
    meterBeats: grove.grove.music?.meterBeats ?? null,
    musicKey: grove.grove.music?.key ?? null,
  };
}
