import { keyColor } from "@intell/shared";
import { MUTED } from "./geometry";

/**
 * Home-grove key colour for cards / ties / ♪.
 * Missing or unparseable keys use neutral muted #8FA4B0 (never Home Grove E-minor).
 */
export function resolveKeyColor(musicKey: string | null | undefined): string {
  if (musicKey == null || musicKey.trim() === "") return MUTED;
  return keyColor(musicKey) ?? MUTED;
}
