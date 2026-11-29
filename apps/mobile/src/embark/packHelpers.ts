/**
 * Pack-index / installed-pack helpers for Embark (no origin logging).
 */
import {
  DEFAULT_TRIGGER_RADIUS_M,
  GrovePackDevice,
  PackIndexEntry,
  distanceMeters,
  nearestOpening,
  pickL10n,
  type EmbarkMode,
  type OpeningCandidate,
} from "@intell/shared";
import type { PackRow } from "../db/repos";

export type IndexOpening = OpeningCandidate & {
  name: string;
};

/** Grove openings from a pack index (skip entries without opening). */
export function openingsFromIndex(
  index: readonly PackIndexEntry[],
  lang = "en",
): IndexOpening[] {
  const out: IndexOpening[] = [];
  for (const entry of index) {
    if (entry.scope !== "grove" || !entry.opening) continue;
    out.push({
      groveId: entry.id,
      lat: entry.opening.lat,
      lng: entry.opening.lng,
      name: pickL10n(entry.name, lang) ?? "Grove",
    });
  }
  return out;
}

export function findNearestIndexOpening(
  origin: { lat: number; lng: number },
  index: readonly PackIndexEntry[],
  lang = "en",
): (IndexOpening & { straightDistanceM: number }) | null {
  const candidates = openingsFromIndex(index, lang);
  const nearest = nearestOpening(origin, candidates);
  if (!nearest) return null;
  const named = candidates.find((c) => c.groveId === nearest.groveId);
  if (!named) return null;
  return {
    ...named,
    straightDistanceM: distanceMeters(origin, {
      lat: named.lat,
      lng: named.lng,
    }),
  };
}

export function findIndexOpening(
  index: readonly PackIndexEntry[],
  groveId: string,
  lang = "en",
): IndexOpening | null {
  return openingsFromIndex(index, lang).find((o) => o.groveId === groveId) ?? null;
}

/** Optional journey passage from an installed grove pack. */
export function journeyPassageFor(
  packs: readonly PackRow[],
  groveId: string,
  mode: EmbarkMode,
  lang = "en",
): string | null {
  for (const row of packs) {
    if (row.scope !== "grove" || row.id !== groveId) continue;
    try {
      const pack = GrovePackDevice.parse(JSON.parse(row.manifest_json));
      const l10n = pack.grove.journeys[mode];
      if (!l10n) return null;
      return pickL10n(l10n, lang) ?? null;
    } catch {
      return null;
    }
  }
  return null;
}

/** Opening-root trigger radius from installed pack, else default 35 ft. */
export function openingRadiusM(
  packs: readonly PackRow[],
  groveId: string,
): number {
  for (const row of packs) {
    if (row.scope !== "grove" || row.id !== groveId) continue;
    try {
      const pack = GrovePackDevice.parse(JSON.parse(row.manifest_json));
      const openingId = pack.grove.openingFragmentId;
      const frag = pack.fragments.find((f) => f.id === openingId);
      if (frag?.radiusM != null && frag.radiusM > 0) return frag.radiusM;
    } catch {
      return DEFAULT_TRIGGER_RADIUS_M;
    }
  }
  return DEFAULT_TRIGGER_RADIUS_M;
}
