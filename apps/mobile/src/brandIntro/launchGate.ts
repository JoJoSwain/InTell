/**
 * Launch phase after native splash (M5e).
 * Brand intro is process-lifetime; welcome is install-lifetime.
 */

export type LaunchGate = "brand" | "welcome" | "home";

export function resolveLaunchGate(opts: {
  brandPlayedThisProcess: boolean;
  welcomeDone: boolean;
}): LaunchGate {
  if (!opts.brandPlayedThisProcess) return "brand";
  return opts.welcomeDone ? "home" : "welcome";
}

/** Destination after the brand intro finishes or is skipped. */
export function afterBrandIntro(welcomeDone: boolean): "welcome" | "home" {
  return welcomeDone ? "home" : "welcome";
}
