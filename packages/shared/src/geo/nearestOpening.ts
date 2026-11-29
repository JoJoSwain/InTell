import { distanceMeters, type LatLng } from "./polygon";

/** Grove opening from the pack index (TECH_SPEC §3.3 / DATA_MODEL §12.3). */
export type OpeningCandidate = {
  groveId: string;
  lat: number;
  lng: number;
};

/**
 * Nearest grove opening by straight-line distance (ADR 0005 §5).
 * Candidates without coordinates are the caller's responsibility to omit.
 * Ties break by `groveId` ascending for a stable pick.
 */
export function nearestOpening(
  origin: LatLng,
  candidates: readonly OpeningCandidate[],
): OpeningCandidate | null {
  if (candidates.length === 0) return null;
  let best: OpeningCandidate | null = null;
  let bestDist = Number.POSITIVE_INFINITY;
  for (const candidate of candidates) {
    const d = distanceMeters(origin, {
      lat: candidate.lat,
      lng: candidate.lng,
    });
    if (
      d < bestDist ||
      (d === bestDist &&
        best !== null &&
        candidate.groveId < best.groveId) ||
      (d === bestDist && best === null)
    ) {
      best = candidate;
      bestDist = d;
    }
  }
  return best;
}
