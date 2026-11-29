import { describe, expect, it } from "vitest";
import { latLngToCell } from "h3-js";
import { landcoverCellsAt } from "./landcover";

describe("landcoverCellsAt", () => {
  const res = 9;
  const point = { lat: 40.96122, lng: -111.92896 };
  const center = latLngToCell(point.lat, point.lng, res);

  it("returns 7 cells with center first", () => {
    const grid = {
      h3Resolution: res,
      cells: { [center]: 41 },
    };
    const cells = landcoverCellsAt(grid, point);
    expect(cells).toHaveLength(7);
    expect(cells[0]).toBe("41");
    expect(cells.slice(1).every((c) => c === null)).toBe(true);
  });

  it("stringifies numeric class codes", () => {
    const grid = {
      h3Resolution: res,
      cells: { [center]: "90" },
    };
    expect(landcoverCellsAt(grid, point)[0]).toBe("90");
  });
});
