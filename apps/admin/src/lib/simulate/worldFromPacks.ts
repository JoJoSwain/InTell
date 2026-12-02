/**
 * Build a SimulatorWorld from strict GrovePack + RegionPack (staff preview).
 * Uses shared packToDirectorWorld for hush / beacons / landcoverCells.
 */
import {
  GrovePack,
  RegionPack,
  DEFAULT_DEPTH_BLOOM_TEXTURE_M,
  DEFAULT_HUSH_INTERVAL_MIN,
  type GrovePack as GrovePackT,
  type RegionPack as RegionPackT,
} from "@intell/shared";
import {
  packToDirectorWorld,
  type LandcoverGrid,
} from "@intell/shared/landcover";
import type {
  SimFragment,
  SimMusicCue,
  SimulatorWorld,
} from "./harness";
import { buildDemoWorld, DEMO_ORIGIN } from "./demoWorld";

export type SimulatorAssetUrl = {
  sha: string;
  ext: string;
  url: string;
  expiresAt: string;
};

export type SimulatorPackPayload = {
  grove: GrovePackT;
  region: RegionPackT;
  assets: SimulatorAssetUrl[];
};

export type WorldFromPacksResult = {
  world: SimulatorWorld;
  origin: { lat: number; lng: number };
  breathByFragment: Record<string, number[]>;
  swellByFragment: Record<string, number[]>;
  assetUrls: Map<string, string>;
  empty: boolean;
};

function l10nEn(value: unknown): string {
  if (value && typeof value === "object" && "en" in value) {
    const en = (value as { en?: unknown }).en;
    if (typeof en === "string") return en;
  }
  return "";
}

/**
 * Parse and convert preview/simulate packs into a harness world.
 * Throws zod errors for invalid packs (caller surfaces them).
 */
export function worldFromPacks(
  raw: {
    grove: unknown;
    region: unknown;
    assets?: SimulatorAssetUrl[];
    landcoverGrid?: LandcoverGrid | null;
  },
): WorldFromPacksResult {
  const grove = GrovePack.parse(raw.grove);
  const region = RegionPack.parse(raw.region);

  const opening = grove.fragments.find(
    (f) => f.id === grove.grove.openingFragmentId,
  );
  const origin = opening
    ? { lat: opening.lat, lng: opening.lng }
    : grove.fragments[0]
      ? { lat: grove.fragments[0].lat, lng: grove.fragments[0].lng }
      : DEMO_ORIGIN;

  const director = packToDirectorWorld(grove, region, {
    landcoverGrid: raw.landcoverGrid ?? null,
    listener: origin,
    hushIntervalMin: DEFAULT_HUSH_INTERVAL_MIN,
  });

  const fragments: SimFragment[] = director.fragments.map((f) => ({
    id: f.id,
    lat: f.lat,
    lng: f.lng,
    radiusM: f.radiusM,
    tier: f.tier,
    visibility: f.visibility === "physical" ? "physical" : "standard",
    title: f.title || l10nEn(grove.fragments.find((g) => g.id === f.id)?.title),
    beaconAssetSha: f.beaconSha ?? null,
    teaserLockedSha: f.teaserLockedSha ?? null,
    resolveAssetSha: f.resolveSha ?? null,
    narrationShaByWindow: f.narrationShaByWindow
      ? { ...f.narrationShaByWindow }
      : undefined,
  }));

  const cues: SimMusicCue[] = director.musicCues.map((c) => ({
    id: c.id,
    name: c.id.slice(0, 8),
    timeWindow: c.timeWindow,
    priority: c.priority,
    conditions: c.conditions,
    minDwellS: c.minDwellS,
    crossfadeMs: c.crossfadeMs,
    boundary: c.boundary,
    edgeFadeM: c.edgeFadeM,
    stems: c.stems,
    resolveRootSha: c.resolveRootSha,
    resolveBranchSha: c.resolveBranchSha,
    resolveLeafSha: c.resolveLeafSha,
  }));

  const breathByFragment: Record<string, number[]> = {};
  const swellByFragment: Record<string, number[]> = {};
  for (const rev of grove.revisions) {
    for (const v of rev.versions) {
      if (v.breathPointsMs?.length) {
        breathByFragment[rev.fragmentId] = [...v.breathPointsMs];
      }
      if (v.swellCuesMs?.length) {
        swellByFragment[rev.fragmentId] = [...v.swellCuesMs];
      }
    }
  }

  const assetUrls = new Map<string, string>();
  for (const a of raw.assets ?? []) {
    if (a.url) assetUrls.set(a.sha, a.url);
  }

  const empty = fragments.length === 0;

  const world: SimulatorWorld = {
    groveId: director.groveId,
    fragments,
    cues,
    ambienceZones: [...director.ambienceZones],
    profiles: [...director.ambienceProfiles],
    classToProfile: new Map(director.classToProfile),
    landcoverCells: [...director.landcoverCells],
    motifDaySha: director.motifDaySha,
    motifNightSha: director.motifNightSha,
    depthBloomTextureM:
      director.depthBloomTextureM ?? DEFAULT_DEPTH_BLOOM_TEXTURE_M,
    allowsSpeakerWildlife: director.allowsSpeakerWildlife,
    hushIntervalMin: director.hushIntervalMin,
    groveBeaconByTier: { ...director.groveBeaconByTier },
    hushListenSha: director.hushListenSha ?? null,
    timeZone: director.timeZone,
  };

  return {
    world,
    origin,
    breathByFragment,
    swellByFragment,
    assetUrls,
    empty,
  };
}

/** Fallback when pack build fails or grove has no content. */
export function demoWorldFallback(groveId: string): WorldFromPacksResult {
  const world = buildDemoWorld({ groveId });
  return {
    world,
    origin: DEMO_ORIGIN,
    breathByFragment: {},
    swellByFragment: {},
    assetUrls: new Map(),
    empty: true,
  };
}
