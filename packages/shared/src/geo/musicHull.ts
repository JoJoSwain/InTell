/**
 * Grove music / session containment boundary: convex hull of fragment
 * buffer circles (WALK-HOME-FIXES-2). Map outline stays groveShape of
 * revealed fragments only (ADR 0010).
 */

import {
  GROVE_BUFFER_M,
  type GroveShapeFragment,
} from "./groveShape";
import type { GeoJsonMultiPolygon, LatLng } from "./polygon";

const EARTH_RADIUS_M = 6_371_000;
const HULL_SAMPLES_PER_CIRCLE = 64;

function clamp(n: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, n));
}

function project(lat: number, lng: number, origin: LatLng): { x: number; y: number } {
  const φ = (lat * Math.PI) / 180;
  const λ = (lng * Math.PI) / 180;
  const φ0 = (origin.lat * Math.PI) / 180;
  const λ0 = (origin.lng * Math.PI) / 180;
  const cosc = clamp(
    Math.sin(φ0) * Math.sin(φ) + Math.cos(φ0) * Math.cos(φ) * Math.cos(λ - λ0),
    -1,
    1,
  );
  const c = Math.acos(cosc);
  if (c < 1e-12) return { x: 0, y: 0 };
  const k = c / Math.sin(c);
  return {
    x: EARTH_RADIUS_M * k * Math.cos(φ) * Math.sin(λ - λ0),
    y:
      EARTH_RADIUS_M *
      k *
      (Math.cos(φ0) * Math.sin(φ) - Math.sin(φ0) * Math.cos(φ) * Math.cos(λ - λ0)),
  };
}

function unproject(x: number, y: number, origin: LatLng): LatLng {
  const ρ = Math.hypot(x, y);
  const φ0 = (origin.lat * Math.PI) / 180;
  const λ0 = (origin.lng * Math.PI) / 180;
  if (ρ < 1e-9) return { lat: origin.lat, lng: origin.lng };
  const c = ρ / EARTH_RADIUS_M;
  const lat = Math.asin(
    clamp(Math.cos(c) * Math.sin(φ0) + (y * Math.sin(c) * Math.cos(φ0)) / ρ, -1, 1),
  );
  const lng =
    λ0 +
    Math.atan2(
      x * Math.sin(c),
      ρ * Math.cos(φ0) * Math.cos(c) - y * Math.sin(φ0) * Math.sin(c),
    );
  return { lat: (lat * 180) / Math.PI, lng: (lng * 180) / Math.PI };
}

function round7(n: number): number {
  return Math.round(n * 1e7) / 1e7;
}

type Pt = { x: number; y: number };

function cross(o: Pt, a: Pt, b: Pt): number {
  return (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);
}

function convexHull(points: Pt[]): Pt[] {
  if (points.length <= 1) return points.slice();
  const pts = [...points].sort((a, b) => a.x - b.x || a.y - b.y);
  const lower: Pt[] = [];
  for (const p of pts) {
    while (
      lower.length >= 2 &&
      cross(lower[lower.length - 2]!, lower[lower.length - 1]!, p) <= 0
    ) {
      lower.pop();
    }
    lower.push(p);
  }
  const upper: Pt[] = [];
  for (let i = pts.length - 1; i >= 0; i -= 1) {
    const p = pts[i]!;
    while (
      upper.length >= 2 &&
      cross(upper[upper.length - 2]!, upper[upper.length - 1]!, p) <= 0
    ) {
      upper.pop();
    }
    upper.push(p);
  }
  upper.pop();
  lower.pop();
  return lower.concat(upper);
}

/**
 * Convex hull around every fragment's {@link GROVE_BUFFER_M} circle.
 * Used for music cue / session containment — not for the map outline.
 */
export function musicBoundaryHull(
  fragments: readonly GroveShapeFragment[],
): GeoJsonMultiPolygon | null {
  if (fragments.length === 0) return null;
  const sorted = fragments.slice().sort((a, b) => a.id.localeCompare(b.id));
  const origin = {
    lat: sorted.reduce((sum, f) => sum + f.lat, 0) / sorted.length,
    lng: sorted.reduce((sum, f) => sum + f.lng, 0) / sorted.length,
  };

  const samples: Pt[] = [];
  for (const frag of sorted) {
    const r = GROVE_BUFFER_M[frag.tier];
    if (!(r > 0)) continue;
    const c = project(frag.lat, frag.lng, origin);
    for (let i = 0; i < HULL_SAMPLES_PER_CIRCLE; i += 1) {
      const th = (i * Math.PI * 2) / HULL_SAMPLES_PER_CIRCLE;
      samples.push({
        x: c.x + r * Math.cos(th),
        y: c.y + r * Math.sin(th),
      });
    }
  }
  if (samples.length === 0) return null;

  const hull = convexHull(samples);
  if (hull.length < 3) return null;

  const ring: number[][] = hull.map((p) => {
    const g = unproject(p.x, p.y, origin);
    return [round7(g.lng), round7(g.lat)];
  });
  const first = ring[0];
  if (!first || first[0] === undefined || first[1] === undefined) return null;
  ring.push([first[0], first[1]]);

  // Ensure CCW exterior
  let area = 0;
  for (let i = 0; i < ring.length - 1; i += 1) {
    const a = ring[i]!;
    const b = ring[i + 1]!;
    area += (a[0] ?? 0) * (b[1] ?? 0) - (b[0] ?? 0) * (a[1] ?? 0);
  }
  if (area < 0) {
    const unique = ring.slice(0, -1).reverse();
    const u0 = unique[0];
    if (!u0 || u0[0] === undefined || u0[1] === undefined) return null;
    return {
      type: "MultiPolygon",
      coordinates: [[[...unique, [u0[0], u0[1]]]]],
    };
  }

  return { type: "MultiPolygon", coordinates: [[ring]] };
}
