import { PackIndexEntry } from "@intell/shared";
import {
  installableGrovesFromIndex,
  missingGrovesFromIndex,
  needsGroveInstall,
} from "./emptyState";
import { formatBytes } from "./formatBytes";

test("zero grove packs → empty state; after install → gone", () => {
  expect(needsGroveInstall([])).toBe(true);
  expect(
    needsGroveInstall([
      {
        scope: "region",
        id: "r",
        version: 1,
        manifest_json: "{}",
        installed_at: "",
      },
    ]),
  ).toBe(true);
  expect(
    needsGroveInstall([
      {
        scope: "grove",
        id: "g",
        version: 1,
        manifest_json: "{}",
        installed_at: "",
      },
    ]),
  ).toBe(false);
});

test("installableGrovesFromIndex lists groves by name", () => {
  const a = PackIndexEntry.parse({
    scope: "grove",
    id: "aaaaaaaa-bbbb-4ccc-8ddd-000000000001",
    version: 1,
    manifestPath: "g/a/manifest.json",
    manifestSha256: "a".repeat(64),
    bytesTotal: 1_500_000,
    name: { en: "Cedar" },
    bbox: [-112, 40, -111, 41],
  });
  const b = PackIndexEntry.parse({
    scope: "grove",
    id: "aaaaaaaa-bbbb-4ccc-8ddd-000000000002",
    version: 1,
    manifestPath: "g/b/manifest.json",
    manifestSha256: "b".repeat(64),
    bytesTotal: 800_000,
    name: { en: "Aspen" },
    bbox: [-112, 40, -111, 41],
  });
  const region = PackIndexEntry.parse({
    scope: "region",
    id: "aaaaaaaa-bbbb-4ccc-8ddd-000000000099",
    version: 1,
    manifestPath: "r/manifest.json",
    manifestSha256: "c".repeat(64),
    bytesTotal: 100,
    name: { en: "Region" },
    bbox: [-112, 40, -111, 41],
  });
  const list = installableGrovesFromIndex([a, region, b]);
  expect(list.map((g) => g.name)).toEqual(["Aspen", "Cedar"]);
  expect(list[0]?.bytesTotal).toBe(800_000);
});

test("missingGrovesFromIndex omits installed grove packs", () => {
  const a = PackIndexEntry.parse({
    scope: "grove",
    id: "aaaaaaaa-bbbb-4ccc-8ddd-000000000001",
    version: 1,
    manifestPath: "g/a/manifest.json",
    manifestSha256: "a".repeat(64),
    bytesTotal: 1_500_000,
    name: { en: "Cedar" },
    bbox: [-112, 40, -111, 41],
  });
  const b = PackIndexEntry.parse({
    scope: "grove",
    id: "aaaaaaaa-bbbb-4ccc-8ddd-000000000002",
    version: 1,
    manifestPath: "g/b/manifest.json",
    manifestSha256: "b".repeat(64),
    bytesTotal: 800_000,
    name: { en: "Aspen" },
    bbox: [-112, 40, -111, 41],
  });
  const missing = missingGrovesFromIndex([a, b], [
    {
      scope: "grove",
      id: a.id,
      version: 1,
      manifest_json: "{}",
      installed_at: "",
    },
  ]);
  expect(missing.map((g) => g.name)).toEqual(["Aspen"]);
});

test("formatBytes", () => {
  expect(formatBytes(500)).toBe("500 B");
  expect(formatBytes(12_000)).toBe("12 KB");
  expect(formatBytes(1_500_000)).toBe("1.5 MB");
});
