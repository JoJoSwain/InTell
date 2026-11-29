/**
 * First-run flags (M5d). Welcome runs once per install.
 */
import type { SqlDriver } from "../db/driver";
import { getKv, setKv } from "../db/repos";

export const WELCOME_DONE_KEY = "onboarding.welcome_done";

/** Brand intro duration (PRODUCT_SPEC §3.1). */
export const BRAND_INTRO_MS = 2_500;
export const BRAND_INTRO_REDUCED_MS = 600;

export async function isWelcomeDone(db: SqlDriver): Promise<boolean> {
  return (await getKv(db, WELCOME_DONE_KEY)) === "1";
}

export async function setWelcomeDone(db: SqlDriver): Promise<void> {
  await setKv(db, WELCOME_DONE_KEY, "1");
}

/** True when the listener still needs the two welcome cards. */
export function shouldShowWelcome(welcomeDoneRaw: string | null): boolean {
  return welcomeDoneRaw !== "1";
}

export function brandIntroDurationMs(reduceMotion: boolean): number {
  return reduceMotion ? BRAND_INTRO_REDUCED_MS : BRAND_INTRO_MS;
}
