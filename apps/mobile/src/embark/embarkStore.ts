/**
 * Embark UI state (M5c). Origin is never stored — only passed into requestEmbark.
 */
import { create } from "zustand";
import type { EmbarkMode, EmbarkResponse, EmbarkStep } from "@intell/shared";
import { decodePolyline, type PolylinePoint } from "./decodePolyline";
import {
  requestEmbark,
  type EmbarkClientDeps,
  type EmbarkErrorKey,
} from "./embarkClient";

export type EmbarkPhase = "idle" | "picking" | "pending" | "routed" | "error";

export type EmbarkRouteView = {
  mode: EmbarkMode;
  distanceM: number;
  durationS: number;
  coordinates: PolylinePoint[];
  steps: EmbarkStep[] | undefined;
  warnings: string[];
  journeyPassage: string | null;
};

export type EmbarkPicking = {
  groveId: string;
  groveName: string;
  /** Straight-line metres to opening when known. */
  straightDistanceM: number | null;
  opening: { lat: number; lng: number; radiusM: number };
};

type EmbarkState = {
  phase: EmbarkPhase;
  picking: EmbarkPicking | null;
  route: EmbarkRouteView | null;
  error: EmbarkErrorKey | null;
  /** Slim bar after a successful route. */
  bar: boolean;
  openPicking: (picking: EmbarkPicking) => void;
  dismiss: () => void;
  clearRoute: () => void;
  pickMode: (
    mode: EmbarkMode,
    args: {
      deviceId: string;
      origin: { lat: number; lng: number };
      lang: string;
      journeyPassage: string | null;
      client: EmbarkClientDeps;
    },
  ) => Promise<void>;
  refresh: (args: {
    deviceId: string;
    origin: { lat: number; lng: number };
    lang: string;
    journeyPassage: string | null;
    client: EmbarkClientDeps;
  }) => Promise<void>;
};

function toRouteView(
  response: EmbarkResponse,
  journeyPassage: string | null,
): EmbarkRouteView {
  return {
    mode: response.mode,
    distanceM: response.distanceM,
    durationS: response.durationS,
    coordinates: decodePolyline(response.polyline),
    steps: response.steps,
    warnings: response.warnings,
    journeyPassage,
  };
}

const initial = {
  phase: "idle" as EmbarkPhase,
  picking: null,
  route: null,
  error: null,
  bar: false,
};

export const useEmbarkStore = create<EmbarkState>((set, get) => ({
  ...initial,

  openPicking(picking) {
    set({
      phase: "picking",
      picking,
      route: null,
      error: null,
      bar: false,
    });
  },

  dismiss() {
    set({ ...initial });
  },

  clearRoute() {
    const { picking } = get();
    if (picking) {
      set({
        phase: "picking",
        route: null,
        error: null,
        bar: false,
      });
      return;
    }
    set({ ...initial });
  },

  async pickMode(mode, args) {
    const { picking } = get();
    if (!picking) return;
    set({ phase: "pending", error: null, bar: false });
    const result = await requestEmbark(
      {
        deviceId: args.deviceId,
        groveId: picking.groveId,
        mode,
        origin: args.origin,
        lang: args.lang,
      },
      args.client,
    );
    if (!result.ok) {
      set({ phase: "error", error: result.error, route: null, bar: false });
      return;
    }
    set({
      phase: "routed",
      route: toRouteView(result.response, args.journeyPassage),
      error: null,
      bar: true,
    });
  },

  async refresh(args) {
    const { picking, route } = get();
    if (!picking || !route) return;
    const mode = route.mode;
    set({ phase: "pending", error: null });
    const result = await requestEmbark(
      {
        deviceId: args.deviceId,
        groveId: picking.groveId,
        mode,
        origin: args.origin,
        lang: args.lang,
      },
      args.client,
    );
    if (!result.ok) {
      set({ phase: "error", error: result.error });
      return;
    }
    set({
      phase: "routed",
      route: toRouteView(result.response, args.journeyPassage),
      error: null,
      bar: true,
    });
  },
}));

/** Test helper — reset between cases. */
export function resetEmbarkStoreForTests(): void {
  useEmbarkStore.setState({ ...initial });
}
