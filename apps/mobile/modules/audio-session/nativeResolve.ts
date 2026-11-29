import type { EventSubscription } from "expo";
import type { NativeAudioSession } from "./types";

/**
 * iOS / missing-native stub. MediaSession is Android-only today; JS session
 * flow still runs (requestFocus succeeds) without a crash at import.
 */
export function createUnsupportedAudioSession(): NativeAudioSession {
  const noopSub = (): EventSubscription => ({ remove() {} });
  return {
    async start() {},
    async update() {},
    async stop() {},
    async requestFocus() {
      return true;
    },
    async abandonFocus() {},
    async logContextState(state: string) {
      console.warn(`[audio-session] not supported: context ${state}`);
    },
    async logBreadcrumb(message: string) {
      console.warn(`[audio-session] not supported: ${message}`);
    },
    addListener: ((_event: string, _listener: unknown) =>
      noopSub()) as NativeAudioSession["addListener"],
  };
}

/**
 * Resolve the platform session. Android loads the Expo module when present;
 * iOS (and Android without the native binary) get the no-op stub.
 */
export function resolveAudioSessionNative(opts: {
  platform: string;
  loadAndroid: () => NativeAudioSession | null;
}): NativeAudioSession {
  if (opts.platform !== "android") {
    return createUnsupportedAudioSession();
  }
  return opts.loadAndroid() ?? createUnsupportedAudioSession();
}
