/**
 * H3 landcover neighbourhood for the AudioDirector (AUDIO_SPEC §3.1).
 *
 * Note for Lane B (Hermes): `h3-js` is Emscripten/WASM and can throw on Hermes
 * when constructing `TextDecoder("utf-16le")` (uber/h3-js#203). Mobile should
 * polyfill TextDecoder (e.g. fast-text-encoding) before importing this module,
 * or use a RN-safe H3 build. Admin (V8) is fine.
 */
import { gridDisk, latLngToCell } from "h3-js";

export type LandcoverGrid = {
  h3Resolution: number;
  /** H3 index → NLCD class code (number or decimal string). */
  cells: Readonly<Record<string, string | number>>;
};

/**
 * Center cell + its 6 neighbors (7 codes). Index 0 is the center.
 * Missing cells are `null`. Codes are decimal strings for `classToProfile`.
 */
export function landcoverCellsAt(
  grid: LandcoverGrid,
  point: { lat: number; lng: number },
): (string | null)[] {
  const center = latLngToCell(point.lat, point.lng, grid.h3Resolution);
  const disk = gridDisk(center, 1);
  return disk.map((h3) => {
    const raw = grid.cells[h3];
    if (raw === undefined || raw === null) return null;
    return String(raw);
  });
}
