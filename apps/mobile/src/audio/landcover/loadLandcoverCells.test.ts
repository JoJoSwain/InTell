import { latLngToCell } from "h3-js";
import {
  getLandcoverApi,
  parseLandcoverGridJson,
  resetLandcoverApiForTests,
} from "./loadLandcoverCells";
import { ensureTextDecoderUtf16le } from "./textDecoderUtf16le";

afterEach(() => {
  resetLandcoverApiForTests();
});

describe("parseLandcoverGridJson", () => {
  it("accepts tools/landcover shape and ignores center", () => {
    const grid = parseLandcoverGridJson({
      h3Resolution: 9,
      center: { lat: 40.96, lng: -111.93 },
      cells: { "8928308280fffff": 90, abc: "41" },
    });
    expect(grid.h3Resolution).toBe(9);
    expect(grid.cells["8928308280fffff"]).toBe(90);
    expect(grid.cells.abc).toBe("41");
  });

  it("rejects missing cells", () => {
    expect(() => parseLandcoverGridJson({ h3Resolution: 9 })).toThrow();
  });
});

describe("getLandcoverApi (lazy)", () => {
  it("landcoverCellsAt returns 7 cells with center code", async () => {
    ensureTextDecoderUtf16le();
    const api = await getLandcoverApi();
    const lat = 37.7749;
    const lng = -122.4194;
    const h3 = latLngToCell(lat, lng, 9);
    const grid = {
      h3Resolution: 9,
      cells: { [h3]: "41" },
    };
    const cells = api.landcoverCellsAt(grid, { lat, lng });
    expect(cells).toHaveLength(7);
    expect(cells[0]).toBe("41");
  });
});
