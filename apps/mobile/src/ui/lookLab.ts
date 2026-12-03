/**
 * MAP-LOOK-LAB — dev-only map look switches.
 * Defaults = today's shipped look. Never a user Settings preference.
 */

export const LOOK_LAB_KEY = "lookLab.v1";

export type LookLabBase = "default" | "beige";
export type LookLabSpheres = "default" | "bold";
export type LookLabNav = "default" | "icons";
export type LookLabChip = "on" | "off";
export type LookLabLogo = "intell" | "replaceplace";

export type LookLabState = {
  base: LookLabBase;
  spheres: LookLabSpheres;
  nav: LookLabNav;
  chip: LookLabChip;
  logo: LookLabLogo;
};

export const DEFAULT_LOOK_LAB: LookLabState = {
  base: "default",
  spheres: "default",
  nav: "default",
  chip: "on",
  logo: "intell",
};

function one(value: string | string[] | undefined): string | undefined {
  if (Array.isArray(value)) return value[0];
  return value;
}

function pickBase(raw: string | undefined): LookLabBase {
  return raw === "beige" ? "beige" : "default";
}

function pickSpheres(raw: string | undefined): LookLabSpheres {
  return raw === "bold" ? "bold" : "default";
}

function pickNav(raw: string | undefined): LookLabNav {
  return raw === "icons" ? "icons" : "default";
}

function pickChip(raw: string | undefined): LookLabChip {
  return raw === "off" ? "off" : "on";
}

function pickLogo(raw: string | undefined): LookLabLogo {
  return raw === "replaceplace" ? "replaceplace" : "intell";
}

/** Deep-link / query params → lab state. Unknowns fall back to defaults. */
export function parseLookLabParams(params: {
  base?: string | string[];
  spheres?: string | string[];
  nav?: string | string[];
  chip?: string | string[];
  logo?: string | string[];
}): LookLabState {
  return {
    base: pickBase(one(params.base)),
    spheres: pickSpheres(one(params.spheres)),
    nav: pickNav(one(params.nav)),
    chip: pickChip(one(params.chip)),
    logo: pickLogo(one(params.logo)),
  };
}

/** kv JSON → lab state. Invalid / missing → defaults. */
export function parseLookLabKv(raw: string | null): LookLabState {
  if (raw === null || raw === "") return { ...DEFAULT_LOOK_LAB };
  try {
    const parsed = JSON.parse(raw) as Partial<LookLabState>;
    if (!parsed || typeof parsed !== "object") return { ...DEFAULT_LOOK_LAB };
    return {
      base: pickBase(typeof parsed.base === "string" ? parsed.base : undefined),
      spheres: pickSpheres(typeof parsed.spheres === "string" ? parsed.spheres : undefined),
      nav: pickNav(typeof parsed.nav === "string" ? parsed.nav : undefined),
      chip: pickChip(typeof parsed.chip === "string" ? parsed.chip : undefined),
      logo: pickLogo(typeof parsed.logo === "string" ? parsed.logo : undefined),
    };
  } catch {
    return { ...DEFAULT_LOOK_LAB };
  }
}

export function serializeLookLab(state: LookLabState): string {
  return JSON.stringify(state);
}

/**
 * Single gate for MAP-LOOK-LAB.
 * On for Metro `__DEV__`, or when Lane B bakes `EXPO_PUBLIC_LOOK_LAB=1` into a local walk APK.
 * Never set that env var in store builds.
 */
export function lookLabEnabled(
  opts: { isDev?: boolean; flag?: string | undefined } = {},
): boolean {
  const isDev = opts.isDev ?? (typeof __DEV__ !== "undefined" && __DEV__);
  const flag = opts.flag ?? process.env.EXPO_PUBLIC_LOOK_LAB;
  return Boolean(isDev) || flag === "1";
}

/** When the lab is off, always force today's look. */
export function resolveLookLab(
  state: LookLabState,
  enabled: boolean = lookLabEnabled(),
): LookLabState {
  if (!enabled) return { ...DEFAULT_LOOK_LAB };
  return state;
}

export function selectDayStyleKey(lab: LookLabState): "day" | "day-beige" {
  return lab.base === "beige" ? "day-beige" : "day";
}

export function showGroveChip(lab: LookLabState, inside: boolean): boolean {
  return lab.chip === "on" && inside;
}

export function isReplaceplaceLogo(lab: LookLabState): boolean {
  return lab.logo === "replaceplace";
}

export function isIconNav(lab: LookLabState): boolean {
  return lab.nav === "icons";
}

export function isBoldSpheres(lab: LookLabState): boolean {
  return lab.spheres === "bold";
}

/** Exact deep link documented in the PR / lab screen. */
export const LOOK_LAB_DEEP_LINK =
  "intell://dev/look?base=beige&spheres=bold&nav=icons&chip=off&logo=replaceplace";
