import type { PackIndexEntry } from "@intell/shared";
import { pickL10n } from "@intell/shared";
import type { PackRow } from "../db/repos";

/** Brand-new listener: no grove pack installed yet (M5d). */
export function needsGroveInstall(packs: readonly PackRow[]): boolean {
  return !packs.some((row) => row.scope === "grove");
}

export type InstallableGrove = {
  id: string;
  name: string;
  bytesTotal: number;
};

/** Grove rows from the pack index for the empty-state Install list. */
export function installableGrovesFromIndex(
  index: readonly PackIndexEntry[],
  lang = "en",
): InstallableGrove[] {
  const out: InstallableGrove[] = [];
  for (const entry of index) {
    if (entry.scope !== "grove") continue;
    out.push({
      id: entry.id,
      name: pickL10n(entry.name, lang) ?? "Grove",
      bytesTotal: entry.bytesTotal,
    });
  }
  return out.sort((a, b) => a.name.localeCompare(b.name));
}
