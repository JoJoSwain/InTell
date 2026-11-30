/**
 * Lazy landcover grid → H3 cells. Imports @intell/shared/landcover only after
 * the utf-16le TextDecoder shim (Hermes). Never import h3 from the app root.
 */

import { z } from "zod";
import { pushAudioBreadcrumb } from "../session/audioBreadcrumbs";
import { ensureTextDecoderUtf16le } from "./textDecoderUtf16le";

/** Matches shared LandcoverGrid — kept local so we never statically import the subpath. */
export type LandcoverGrid = {
  h3Resolution: number;
  cells: Readonly<Record<string, string | number>>;
};

/** On-disk landcover asset from tools/landcover (`{ h3Resolution, center?, cells }`). */
export const LandcoverGridFile = z.object({
  h3Resolution: z.number().int().positive(),
  center: z.unknown().optional(),
  cells: z.record(z.union([z.string(), z.number()])),
});

type PackToDirectorWorld = (typeof import("@intell/shared/landcover"))["packToDirectorWorld"];

export type LandcoverApi = {
  landcoverCellsAt: (
    grid: LandcoverGrid,
    point: { lat: number; lng: number },
  ) => (string | null)[];
  packToDirectorWorld: PackToDirectorWorld;
};

let landcoverApiPromise: Promise<LandcoverApi> | null = null;

async function loadLandcoverApi(): Promise<LandcoverApi> {
  ensureTextDecoderUtf16le();
  // Jest (CJS) rejects dynamic import() without --experimental-vm-modules.
  // Hermes/Metro use import(); both stay lazy (first director-world build only).
  const mod =
    typeof process !== "undefined" && process.env.JEST_WORKER_ID != null
      ? // eslint-disable-next-line @typescript-eslint/no-require-imports -- Jest CJS
        (require("@intell/shared/landcover") as typeof import("@intell/shared/landcover"))
      : await import("@intell/shared/landcover");
  return {
    landcoverCellsAt: mod.landcoverCellsAt,
    packToDirectorWorld: mod.packToDirectorWorld,
  };
}

/** Cached dynamic import of the landcover subpath (after TextDecoder shim). */
export function getLandcoverApi(): Promise<LandcoverApi> {
  landcoverApiPromise ??= loadLandcoverApi();
  return landcoverApiPromise;
}

/** Reset for tests. */
export function resetLandcoverApiForTests(): void {
  landcoverApiPromise = null;
}

/** Parse landcover JSON bytes into a shared LandcoverGrid (ignores `center`). */
export function parseLandcoverGridJson(raw: unknown): LandcoverGrid {
  const parsed = LandcoverGridFile.parse(raw);
  return {
    h3Resolution: parsed.h3Resolution,
    cells: parsed.cells,
  };
}

/**
 * Fetch + parse a local landcover JSON asset, then return the 7-cell neighbourhood.
 */
export async function loadLandcoverCellsNear(args: {
  uri: string;
  lat: number;
  lng: number;
}): Promise<{ grid: LandcoverGrid; cells: (string | null)[] }> {
  let text: string;
  try {
    const res = await fetch(args.uri);
    if (!res.ok) {
      throw new Error(`landcover fetch ${res.status}`);
    }
    text = await res.text();
  } catch (err) {
    pushAudioBreadcrumb("landcover fetch-failed");
    throw err;
  }

  let grid: LandcoverGrid;
  try {
    grid = parseLandcoverGridJson(JSON.parse(text) as unknown);
  } catch (err) {
    pushAudioBreadcrumb("landcover json-invalid");
    throw err;
  }

  const api = await getLandcoverApi();
  const cells = api.landcoverCellsAt(grid, { lat: args.lat, lng: args.lng });
  return { grid, cells };
}
