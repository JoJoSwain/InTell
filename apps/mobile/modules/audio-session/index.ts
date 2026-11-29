import { requireOptionalNativeModule } from "expo";
import { Platform } from "react-native";
import { resolveAudioSessionNative } from "./nativeResolve";
import type { NativeAudioSession } from "./types";

export type {
  SessionMeta,
  PlaybackState,
  FocusKind,
  FocusChangeEvent,
  RemoteCommand,
  RemoteEvent,
  RouteKind,
  RouteEvent,
  NativeAudioSession,
} from "./types";

export {
  createUnsupportedAudioSession,
  resolveAudioSessionNative,
} from "./nativeResolve";

/**
 * Android-only native module. Loaded with requireOptionalNativeModule so a
 * missing binary (iOS, unit tests, web) never throws at import (MOB-3).
 */
const Native: NativeAudioSession = resolveAudioSessionNative({
  platform: Platform.OS,
  loadAndroid: () =>
    requireOptionalNativeModule<NativeAudioSession>("AudioSession"),
});

export default Native;
