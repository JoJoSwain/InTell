import { GROVE_BUFFER_M } from "../geo/groveShape";
import { distanceMeters, type LatLng } from "../geo/polygon";
import { CHORD_SWITCH_HYSTERESIS_P } from "./soundFeatures";

const TIER_RANK = { root: 0, branch: 1, leaf: 2 } as const;

export type ChordTier = "root" | "branch" | "leaf";

export type ChordCandidate = {
  id: string;
  tier: ChordTier;
  lat: number;
  lng: number;
  radiusM: number;
};

/**
 * Depth into the fragment circle: 0 at R (silent), 1 at/inside trigger r.
 * p = clamp((R − d) / (R − r), 0, 1).
 */
export function chordProximityP(input: {
  distanceM: number;
  tier: ChordTier;
  radiusM: number;
}): number {
  const R = GROVE_BUFFER_M[input.tier];
  const r = Math.min(input.radiusM, R);
  if (!(R > r)) return input.distanceM <= r ? 1 : 0;
  const p = (R - input.distanceM) / (R - r);
  return Math.min(1, Math.max(0, p));
}

/** Equal-power gain from proximity; −∞ when silent (p = 0). */
export function chordGainDbFromP(p: number): number {
  if (p <= 0) return Number.NEGATIVE_INFINITY;
  if (p >= 1) return 0;
  const amp = Math.sin((p * Math.PI) / 2);
  return 20 * Math.log10(amp);
}

export function chordMix(
  listener: LatLng,
  candidate: ChordCandidate,
): { p: number; gainDb: number; distanceM: number } {
  const distanceM = distanceMeters(listener, candidate);
  const p = chordProximityP({
    distanceM,
    tier: candidate.tier,
    radiusM: candidate.radiusM,
  });
  return { p, gainDb: chordGainDbFromP(p), distanceM };
}

/**
 * Deepest-in chord (highest p). Ties: Root > Branch > Leaf, then id.
 * Keep current unless another’s p is higher by ≥ CHORD_SWITCH_HYSTERESIS_P
 * or the current p is 0.
 */
export function chooseChord(input: {
  listener: LatLng;
  eligible: readonly ChordCandidate[];
  currentId: string | null;
}): string | null {
  if (input.eligible.length === 0) return null;

  const scored = input.eligible
    .map((c) => {
      const mix = chordMix(input.listener, c);
      return { ...c, ...mix };
    })
    .filter((c) => c.p > 0);

  if (scored.length === 0) return null;

  scored.sort((a, b) => {
    if (a.p !== b.p) return b.p - a.p;
    const tier = TIER_RANK[a.tier] - TIER_RANK[b.tier];
    if (tier !== 0) return tier;
    return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
  });

  const best = scored[0];
  if (!best) return null;

  if (input.currentId) {
    const current = scored.find((c) => c.id === input.currentId);
    if (current && current.p > 0 && best.id !== current.id) {
      if (best.p - current.p < CHORD_SWITCH_HYSTERESIS_P) {
        return input.currentId;
      }
    }
  }
  return best.id;
}

/** Resolve version chord → fragment chord → grove tier fallback. */
export function resolveChordSha(input: {
  versionChordSha?: string | null;
  fragmentBeaconSha?: string | null;
  tierFallbackSha?: string | null;
}): string | null {
  return (
    input.versionChordSha ??
    input.fragmentBeaconSha ??
    input.tierFallbackSha ??
    null
  );
}

/** Voice id includes sha8 so Day/Night or revision sha changes crossfade. */
export function chordVoiceId(fragmentId: string, sha: string): string {
  return `chord:${fragmentId}:${sha.slice(0, 8)}`;
}
