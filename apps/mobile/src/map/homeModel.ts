import {
  GrovePackDevice,
  RegionPackDevice,
  currentTimeWindow,
  effectiveRevealedIds,
  groveShape,
  isUnlocked,
  markerState,
  pickL10n,
  pickVersion,
  type CompletionRow,
  type ExternalPrerequisite,
  type FragmentInput,
  type GeoJsonMultiPolygon,
  type PulseKind,
  type TimeWindow,
} from "@intell/shared";
import type { PackRow } from "../db/repos";
import { piecesFromBoundary, ringCentroid, type GrovePiece, type MapPoint } from "./groves";
import { accessibilityLabel, markerLocked, markerPulse } from "./markers";
import { strings } from "../ui/strings";
import type { WebTier } from "./web";

type GrovePackData = import("@intell/shared").GrovePackDevice;

export type HomeGrove = {
  id: string;
  name: string;
  premise: string;
  /** Pack boundary — session enter / chip / edge (whole grove, ADR 0010). */
  boundary: GeoJsonMultiPolygon;
  /** Drawn pool pieces from revealed fragments only (ADR 0010). */
  pieces: GrovePiece[];
  centroid: MapPoint | null;
  shapeFragments: { id: string; tier: WebTier; lat: number; lng: number }[];
};

export type HomeMarker = {
  id: string;
  groveId: string;
  tier: WebTier;
  coordinate: MapPoint;
  pulse: PulseKind;
  locked: boolean;
  card: string;
  label: string;
};

export type HomeModel = {
  groves: HomeGrove[];
  markers: HomeMarker[];
  sunReference: { lat: number; lng: number } | null;
  timeZone: string | null;
  /** Sticky-effective revealed set size (WALK-HOME-FIXES-3 crumb). */
  revealedCount: number;
};

export function storyTimeWindow(
  at: Date,
  sunReference: { lat: number; lng: number } | null,
  timeZone: string | null,
): TimeWindow {
  if (!sunReference || !timeZone) return "day";
  return currentTimeWindow(at, sunReference, timeZone);
}

export function modelsFromPacks(
  packs: readonly PackRow[],
  completions: readonly {
    fragment_id: string;
    revision_no: number;
    time_window: string;
    on_site: number;
  }[],
  unlocks: readonly { fragment_id: string }[],
  reveals: readonly { fragment_id: string }[],
  timeWindow: TimeWindow,
): HomeModel {
  const done: CompletionRow[] = completions
    .filter((row) => row.time_window === "day" || row.time_window === "night")
    .map((row) => ({
      fragmentId: row.fragment_id,
      revisionNo: row.revision_no,
      timeWindow: row.time_window as TimeWindow,
      onSite: row.on_site === 1,
    }));
  const unlocked = unlocks.map((row) => ({ fragmentId: row.fragment_id }));
  const storedReveals = reveals.map((row) => ({ fragmentId: row.fragment_id }));

  const groves: HomeGrove[] = [];
  const markers: HomeMarker[] = [];
  let sunReference: HomeModel["sunReference"] = null;
  let timeZone: string | null = null;

  // Collect all installed grove fragments for cross-grove reveal (ADR 0010).
  const allInputs: FragmentInput[] = [];
  const allExternal: ExternalPrerequisite[] = [];
  const parsedGroves: {
    pack: GrovePackData;
    inputs: FragmentInput[];
  }[] = [];

  for (const row of packs) {
    if (row.scope === "region") {
      const region = RegionPackDevice.safeParse(JSON.parse(row.manifest_json));
      if (!region.success) continue;
      sunReference ??= region.data.sunReference;
      timeZone ??= region.data.timezone;
      continue;
    }
    if (row.scope !== "grove") continue;
    const parsed = GrovePackDevice.safeParse(JSON.parse(row.manifest_json));
    if (!parsed.success) continue;
    const pack = parsed.data;
    const inputs = pack.fragments.map((fragment) =>
      toInput(pack.groveId, fragment, pack.revisions),
    );
    allInputs.push(...inputs);
    allExternal.push(...pack.externalPrerequisites);
    parsedGroves.push({ pack, inputs });
  }

  const revealed = effectiveRevealedIds({
    fragments: allInputs,
    external: allExternal,
    completions: done,
    unlocks: unlocked,
    storedReveals,
  });

  for (const { pack, inputs } of parsedGroves) {
    const revealedShape = pack.fragments
      .filter((fragment) => !fragment.retired && revealed.has(fragment.id))
      .map((fragment) => ({
        id: fragment.id,
        tier: fragment.tier,
        lat: fragment.lat,
        lng: fragment.lng,
      }));
    const drawnBoundary = groveShape(revealedShape) ?? pack.grove.boundary;
    const pieces = piecesFromBoundary(drawnBoundary);
    groves.push({
      id: pack.groveId,
      name: pickL10n(pack.grove.name, "en") ?? "",
      premise: pickL10n(pack.grove.premise, "en") ?? "",
      boundary: pack.grove.boundary,
      pieces,
      centroid: ringCentroid(pieces[0]?.outer ?? []),
      shapeFragments: revealedShape,
    });

    for (const fragment of pack.fragments) {
      if (!revealed.has(fragment.id)) continue;
      const input = inputs.find((item) => item.id === fragment.id);
      if (!input) continue;
      const state = markerState({
        fragment: input,
        fragments: allInputs,
        external: allExternal,
        completions: done,
        unlocks: unlocked,
        timeWindow,
        lang: "en",
      });
      if (state.hidden) continue;
      const revision = currentRevision(fragment.id, pack.revisions);
      const pulse = markerPulse(state);
      const locked = markerLocked(state);
      const prereqsMet = isUnlocked(
        input,
        allInputs,
        allExternal,
        done,
        unlocked,
      ).unlocked;
      const card = cardText(
        fragment,
        input,
        revision?.changeTeaser,
        pulse,
        timeWindow,
        prereqsMet,
      );
      markers.push({
        id: fragment.id,
        groveId: pack.groveId,
        tier: fragment.tier,
        coordinate: { latitude: fragment.lat, longitude: fragment.lng },
        pulse,
        locked,
        card,
        label: accessibilityLabel(fragment.tier, pulse, locked, card),
      });
    }

    // ADR 0007 / §6: story-web lines and crossGroveLinks are not drawn; unlocks still use requires.
  }

  return {
    groves,
    markers,
    sunReference,
    timeZone,
    revealedCount: revealed.size,
  };
}

function toInput(
  groveId: string,
  fragment: GrovePackData["fragments"][number],
  revisions: GrovePackData["revisions"],
): FragmentInput {
  const revision = currentRevision(fragment.id, revisions);
  return {
    id: fragment.id,
    groveId,
    tier: fragment.tier,
    visibility: fragment.visibility,
    retired: fragment.retired,
    lat: fragment.lat,
    lng: fragment.lng,
    ...(fragment.radiusM === undefined ? {} : { radiusM: fragment.radiusM }),
    requires: fragment.requires,
    threadIds: fragment.threadIds,
    contingencyRevisionNo: revision?.contingencyRevisionNo ?? 1,
    versions: (revision?.versions ?? []).map((version) => ({
      lang: version.lang,
      timeWindow: version.timeWindow,
    })),
  };
}

function currentRevision(fragmentId: string, revisions: GrovePackData["revisions"]) {
  return revisions
    .filter((revision) => revision.fragmentId === fragmentId)
    .sort((a, b) => b.revisionNo - a.revisionNo)[0];
}

function cardText(
  fragment: GrovePackData["fragments"][number],
  input: FragmentInput,
  changeTeaser: GrovePackData["revisions"][number]["changeTeaser"] | undefined,
  pulse: PulseKind,
  timeWindow: TimeWindow,
  prereqsMet: boolean,
): string {
  const teaser = pickL10n(fragment.teaser, "en") ?? "";
  if (fragment.visibility === "physical") {
    return teaser ? `${teaser} ${strings.scanHere}` : strings.scanHere;
  }
  if (pulse === "changed" && changeTeaser) {
    return pickL10n(changeTeaser, "en") ?? teaser;
  }
  // R2b: unlocked but no version for this window → time message, not the
  // authored "Requires …" teaser (that is for unmet prerequisites only).
  const hasVersion =
    pickVersion(input.versions, timeWindow, "en") !== undefined;
  if (prereqsMet && !hasVersion) {
    const hasDay = pickVersion(input.versions, "day", "en") !== undefined;
    const hasNight = pickVersion(input.versions, "night", "en") !== undefined;
    if (timeWindow === "night" && hasDay && !hasNight) return strings.playsByDay;
    if (timeWindow === "day" && hasNight && !hasDay) return strings.playsAtNight;
    return timeWindow === "day" ? strings.playsAtNight : strings.playsByDay;
  }
  return teaser;
}
