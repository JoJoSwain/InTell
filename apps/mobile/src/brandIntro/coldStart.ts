/**
 * Cold-start gate for the Replaceplace brand intro (M5e).
 * One play per JS process; warm resume never replays.
 * Flag is set when the intro first mounts (skip / remount safe).
 */

let playedThisProcess = false;

/** True until the intro has mounted once in this process. */
export function shouldPlayBrandIntroThisProcess(): boolean {
  return !playedThisProcess;
}

/** Call when BrandIntro mounts — before animations finish. */
export function markBrandIntroPlayedThisProcess(): void {
  playedThisProcess = true;
}

/** Tests only. */
export function resetBrandIntroColdStartForTests(): void {
  playedThisProcess = false;
}
