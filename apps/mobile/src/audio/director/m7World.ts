/**
 * M7 director world: packToDirectorWorld + landcover (lazy) + rebuild cache.
 */
import {
  DEFAULT_DEPTH_BLOOM_TEXTURE_M,
  DEFAULT_HUSH_INTERVAL_MIN,
  defaultDirectorSettings,
  type AudioRoute,
  type DirectorFragment,
  type DirectorSettings,
  type DirectorWorld,
  type TimeWindow,
} from "@intell/shared";
import {
  getLandcoverApi,
  parseLandcoverGridJson,
  type LandcoverGrid,
} from "../landcover/loadLandcoverCells";
import { readLocalTextFile } from "../landcover/readLocalText";
import { pushAudioBreadcrumb } from "../session/audioBreadcrumbs";
import type {
  FragmentPackMeta,
  PackedSession,
  RegionPackParsed,
} from "../../session/sessionWorld";

/** Layers are on; DirectorSettings + route gate playback. */
export const M7_LAYERS = {
  surroundings: true,
  music: true,
  beacons: true,
  hush: true,
} as const;

export function m7DirectorSettings(
  route: DirectorSettings["route"] = "headphones",
): DirectorSettings {
  return {
    ...defaultDirectorSettings(route),
    // Shared default is false until a region chime asset exists (Settings UI later).
    chimeOn: false,
  };
}

export function directorFragmentsFromMeta(
  meta: Record<string, FragmentPackMeta>,
  fragments: PackedSession["world"]["fragments"],
  unlockedIds?: ReadonlySet<string>,
): DirectorFragment[] {
  return fragments.map((f) => {
    const m = meta[f.id];
    const narrationShaByWindow: Partial<Record<TimeWindow, string>> = {};
    if (m) {
      for (const [window, asset] of Object.entries(m.narrationByWindow) as [
        TimeWindow,
        { sha: string },
      ][]) {
        narrationShaByWindow[window] = asset.sha;
      }
    }
    const packVis = f.visibility === "physical" ? "physical" : "standard";
    const unlocked = unlockedIds ? unlockedIds.has(f.id) : true;
    return {
      id: f.id,
      lat: f.lat,
      lng: f.lng,
      radiusM: f.radiusM ?? 0,
      tier: f.tier,
      // Same rule as packToDirectorWorld.directorFragmentVisibility (landcover entry).
      visibility: unlocked ? packVis : "locked",
      title:
        m?.narrationByWindow.day?.title ??
        m?.narrationByWindow.night?.title ??
        "",
      beaconSha: m?.beaconSha ?? null,
      teaserLockedSha: m?.teaserLockedSha ?? null,
      resolveSha: m?.resolveSha ?? null,
      breathPointsMs:
        m?.narrationByWindow.day?.breathPointsMs ??
        m?.narrationByWindow.night?.breathPointsMs,
      narrationShaByWindow,
    };
  });
}

/** Narration-only fallback when the grove pack is missing (tests / partial installs). */
export function buildNarrationFallbackWorld(
  packed: PackedSession,
  groveId: string,
  narrationDecodeHz: number,
  unlockedIds?: ReadonlySet<string>,
): DirectorWorld {
  return {
    groveId,
    timeZone: packed.timeZone ?? "UTC",
    allowsSpeakerWildlife: packed.allowsSpeakerWildlife,
    hushIntervalMin: DEFAULT_HUSH_INTERVAL_MIN,
    depthBloomTextureM:
      packed.depthBloomTextureM || DEFAULT_DEPTH_BLOOM_TEXTURE_M,
    fragments: directorFragmentsFromMeta(
      packed.meta,
      packed.world.fragments,
      unlockedIds,
    ),
    musicCues: [],
    ambienceZones: [],
    ambienceProfiles: [],
    classToProfile: new Map(),
    landcoverCells: [null, null, null, null, null, null, null],
    motifDaySha: packed.motifDaySha,
    motifNightSha: packed.motifNightSha,
    groveBeaconByTier: {},
    hushListenSha: null,
    engineCaps: { canStreamBeds: false, narrationDecodeHz },
  };
}

function emptyRegionStub(regionId: string, builtAt: string): RegionPackParsed {
  return {
    schema: 2,
    regionId,
    packVersion: 0,
    builtAt,
    timezone: "UTC",
    sunReference: { lat: 0, lng: 0 },
    ambienceProfiles: [],
    landcover: null,
    ambienceZones: [],
    musicZones: [],
    musicCues: [],
    uiCues: [],
    assets: [],
  } as RegionPackParsed;
}

function settingsCacheKey(settings: DirectorSettings): string {
  return [
    settings.route,
    settings.hushOn ? "1" : "0",
    settings.beaconsEnabled ? "1" : "0",
    settings.chimeOn ? "1" : "0",
    settings.busGainDb.music,
    settings.busGainDb.surroundings,
    settings.batterySaver ? "1" : "0",
    settings.thermal ? "1" : "0",
  ].join("|");
}

export type M7WorldRequest = {
  packed: PackedSession;
  groveId: string;
  timeWindow: TimeWindow;
  settings: DirectorSettings;
  /** Live AudioContext.sampleRate — never a hard-coded 48000. */
  narrationDecodeHz: number;
  listener?: { lat: number; lng: number } | null;
  /** Resolved local uri for region.landcover.gridSha, if any. */
  landcoverUri?: string | null;
  /** Optional pre-parsed grid (tests). */
  landcoverGrid?: LandcoverGrid | null;
  /** Session unlock set — fragments not listed are director-locked. */
  unlockedIds?: ReadonlySet<string>;
};

function unlockCacheKey(unlockedIds: ReadonlySet<string> | undefined): string {
  if (!unlockedIds) return "*";
  return [...unlockedIds].sort().join(",");
}

type CacheEntry = {
  rebuildKey: string;
  world: DirectorWorld;
  /** H3 index of last listener center, when landcover was applied. */
  h3Center: string | null;
  grid: LandcoverGrid | null;
};

/**
 * Cached pack→world builder. Full rebuild on grove / region version / timeWindow /
 * settings / route; landcoverCells patch only when the H3 center cell changes.
 */
export class M7WorldCache {
  private entry: CacheEntry | null = null;
  /** N2: failed grid loads — try once per session per sha, then zone-only. */
  private failedGridShas = new Set<string>();

  clear(): void {
    this.entry = null;
    this.failedGridShas.clear();
  }

  async getWorld(req: M7WorldRequest): Promise<DirectorWorld> {
    const grove = req.packed.grovePacks[req.groveId];
    if (!grove) {
      pushAudioBreadcrumb(
        `m7-world grove-missing ${req.groveId.slice(0, 8)}`,
      );
      return buildNarrationFallbackWorld(
        req.packed,
        req.groveId,
        req.narrationDecodeHz,
        req.unlockedIds,
      );
    }

    const regionId = grove.regionId;
    const installedRegion = req.packed.regionPacks[regionId];
    if (!installedRegion) {
      pushAudioBreadcrumb(`m7-world region-missing ${regionId.slice(0, 8)}`);
    }
    const region: RegionPackParsed =
      installedRegion ?? emptyRegionStub(regionId, grove.builtAt);

    const rebuildKey = [
      req.groveId,
      regionId,
      String(region.packVersion),
      req.timeWindow,
      settingsCacheKey(req.settings),
      String(Math.round(req.narrationDecodeHz)),
      unlockCacheKey(req.unlockedIds),
    ].join(":");

    const api = await getLandcoverApi();

    let grid = req.landcoverGrid ?? this.entry?.grid ?? null;
    const gridSha = region.landcover?.gridSha ?? null;
    if (
      !grid &&
      gridSha &&
      req.landcoverUri &&
      !this.failedGridShas.has(gridSha)
    ) {
      try {
        const text = await readLocalTextFile(req.landcoverUri);
        grid = parseLandcoverGridJson(JSON.parse(text) as unknown);
      } catch {
        this.failedGridShas.add(gridSha);
        pushAudioBreadcrumb(
          `landcover grid-load-failed ${gridSha.slice(0, 8)}`,
        );
        grid = null;
      }
    }

    const listener =
      req.listener ??
      (() => {
        const opening = grove.fragments.find(
          (f) => f.id === grove.grove.openingFragmentId,
        );
        if (opening) return { lat: opening.lat, lng: opening.lng };
        const first = grove.fragments[0];
        return first ? { lat: first.lat, lng: first.lng } : null;
      })();

    if (this.entry && this.entry.rebuildKey === rebuildKey) {
      // Patch landcover cells only when H3 center changes.
      if (grid && listener) {
        const cells = api.landcoverCellsAt(grid, listener);
        const centerKey = cells.map((c) => c ?? "-").join(",");
        if (centerKey !== this.entry.h3Center) {
          this.entry.world = {
            ...this.entry.world,
            landcoverCells: cells,
          };
          this.entry.h3Center = centerKey;
          this.entry.grid = grid;
        }
      }
      return this.entry.world;
    }

    const world = api.packToDirectorWorld(grove, region, {
      listener: listener ?? undefined,
      landcoverGrid: grid ?? undefined,
      timeZone: req.packed.timeZone ?? region.timezone,
      hushIntervalMin: DEFAULT_HUSH_INTERVAL_MIN,
      engineCaps: {
        canStreamBeds: false,
        narrationDecodeHz: req.narrationDecodeHz,
      },
      unlockedIds: req.unlockedIds,
    });

    // Prefer session-computed depth when pack omitted it (already in converter).
    if (
      !grove.grove.depthBloomTextureM &&
      req.packed.depthBloomTextureM > 0
    ) {
      world.depthBloomTextureM = req.packed.depthBloomTextureM;
    }

    const h3Center =
      grid && listener
        ? api.landcoverCellsAt(grid, listener).map((c) => c ?? "-").join(",")
        : null;

    this.entry = {
      rebuildKey,
      world,
      h3Center,
      grid,
    };
    return world;
  }
}

/** @deprecated Prefer M7WorldCache — sync helper for tests that skip landcover. */
export async function buildM7DirectorWorld(
  packed: PackedSession,
  groveId: string,
  opts: {
    narrationDecodeHz: number;
    settings?: DirectorSettings;
    timeWindow?: TimeWindow;
    listener?: { lat: number; lng: number } | null;
    landcoverGrid?: LandcoverGrid | null;
    landcoverUri?: string | null;
  },
): Promise<DirectorWorld> {
  const cache = new M7WorldCache();
  return cache.getWorld({
    packed,
    groveId,
    timeWindow: opts.timeWindow ?? packed.world.timeWindow,
    settings: opts.settings ?? m7DirectorSettings(),
    narrationDecodeHz: opts.narrationDecodeHz,
    listener: opts.listener,
    landcoverGrid: opts.landcoverGrid,
    landcoverUri: opts.landcoverUri,
  });
}

export type { AudioRoute };
