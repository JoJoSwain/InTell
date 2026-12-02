/**
 * Shared heading watch with refcount (SOUND-V2 Part 3).
 * Compass mode and exploring share one expo-location subscription.
 */
import * as Location from "expo-location";
import { AppState, type AppStateStatus } from "react-native";
import {
  headingDegreesFromSample,
  type HeadingSample,
} from "./compassHeading";
import { startHeadingWatch } from "./startHeadingWatch";

type Listener = (headingDeg: number) => void;

let refcount = 0;
let stopWatch: (() => void) | null = null;
let appActive = true;
const listeners = new Set<Listener>();
let appSub: { remove: () => void } | null = null;

function ensureAppGate(): void {
  if (appSub) return;
  appSub = AppState.addEventListener("change", (state: AppStateStatus) => {
    appActive = state === "active";
    if (!appActive) stopSharedWatch();
    else if (refcount > 0) startSharedWatch();
  });
}

function startSharedWatch(): void {
  if (stopWatch || !appActive) return;
  if (typeof Location.watchHeadingAsync !== "function") return;
  stopWatch = startHeadingWatch({
    watch: (onSample) => Location.watchHeadingAsync(onSample),
    onSample: (sample: HeadingSample) => {
      const deg = headingDegreesFromSample(sample);
      if (deg == null) return;
      for (const cb of listeners) cb(deg);
    },
  });
}

function stopSharedWatch(): void {
  stopWatch?.();
  stopWatch = null;
}

/** Subscribe to compass heading (degrees, never logged here). */
export function subscribeHeading(listener: Listener): () => void {
  ensureAppGate();
  listeners.add(listener);
  refcount += 1;
  if (appActive) startSharedWatch();
  return () => {
    listeners.delete(listener);
    refcount = Math.max(0, refcount - 1);
    if (refcount === 0) stopSharedWatch();
  };
}

/** Test helper — reset singleton state between suites. */
export function resetHeadingServiceForTests(): void {
  listeners.clear();
  refcount = 0;
  stopSharedWatch();
  appSub?.remove();
  appSub = null;
  appActive = true;
}