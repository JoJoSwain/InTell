import { useCallback, useEffect, useRef, useState } from "react";
import {
  Alert,
  Animated,
  AppState,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useFocusEffect, useRouter } from "expo-router";
import * as Location from "expo-location";
import { StatusBar } from "expo-status-bar";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import type MapView from "react-native-maps";
import { distanceMeters, type EmbarkMode } from "@intell/shared";
import { EmbarkCard } from "../embark/EmbarkCard";
import { EmbarkRouteBar } from "../embark/EmbarkRouteBar";
import {
  findIndexOpening,
  findNearestIndexOpening,
  journeyPassageFor,
  openingRadiusM,
} from "../embark/packHelpers";
import { useEmbarkStore } from "../embark/embarkStore";
import { EmptyGroveState } from "../onboarding/EmptyGroveState";
import { MissingGroveOffer } from "../onboarding/MissingGroveOffer";
import { LocationExplainer } from "../onboarding/LocationExplainer";
import {
  installableGrovesFromIndex,
  missingGrovesFromIndex,
  needsGroveInstall,
  type InstallableGrove,
} from "../onboarding/emptyState";
import { requestLocationPermission } from "../onboarding/requestLocationPermission";
import { listCompletions, listPacks, listReveals, listUnlocks } from "../db/repos";
import {
  dataLayer,
  fetchPackIndex,
  installGrove,
  supabaseConfig,
} from "../runtime/dataLayer";
import { pushAudioBreadcrumb } from "../audio/session/audioBreadcrumbs";
import { useExploringRuntime } from "../session/ExploringProvider";
import {
  useSessionStore,
  type ProgressReason,
} from "../session/SessionStore";
import { pointInGrove } from "./groves";
import { cameraPitchOnly } from "./beaconArt";
import {
  ingestHeading,
  initialAccuracyHold,
  initialCompassSmooth,
  initialCompassUi,
  onRecenterTap,
  onUserMapGesture,
  pickRawHeading,
  shouldShowRecenter,
  tickCompassSmooth,
  type CompassUiState,
  type HeadingSample,
} from "./compassHeading";
import { CompassNeedle } from "./CompassNeedle";
import { HomeMap, animateHomeCamera, fallbackCamera, DEFAULT_MAP_ZOOM } from "./HomeMap";
import { modelsFromPacks, storyTimeWindow, type HomeModel } from "./homeModel";
import { subscribeHeading } from "./HeadingService";
import { PlayingOverlay } from "./PlayingOverlay";
import { TeaserSheet } from "./TeaserSheet";
import { AfterglowBanner } from "./AfterglowBanner";
import { useMapTheme } from "../theme/useMapTheme";
import { brandFont } from "../ui/fonts";
import { useLookLab } from "../ui/useLookLab";
import { useReduceMotion } from "../ui/reduceMotion";
import { strings } from "../ui/strings";
import { tokens, type MapThemeName } from "../ui/tokens";
import {
  BottomNav,
  GroveChipGate,
  LookLabLogo,
  chromeStyle,
  shouldRenderDevWordmark,
} from "./LookLabChrome";

const EMPTY: HomeModel = {
  groves: [],
  markers: [],
  sunReference: null,
  timeZone: null,
  revealedCount: 0,
};

/** §2.2 top row sits ~56–58 pt below the status bar. */
const TOP_CHROME_OFFSET = 12;

export function HomeScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const reduceMotion = useReduceMotion();
  const runtime = useExploringRuntime();
  const overlay = useSessionStore((s) => s.overlay);
  const teaser = useSessionStore((s) => s.teaser);
  const unlockBanner = useSessionStore((s) => s.unlockBanner);
  const exploring = useSessionStore((s) => s.session.phase === "exploring");
  const suppressStartInGroveIds = useSessionStore(
    (s) => s.session.suppressStartInGroveIds,
  );
  const progressVersion = useSessionStore((s) => s.progressVersion);
  const progressReason = useSessionStore((s) => s.progressReason);
  const [model, setModel] = useState<HomeModel>(EMPTY);
  const theme = useMapTheme({
    hasRegion: model.timeZone !== null && model.sunReference !== null,
    sunReference: model.sunReference,
    timeZone: model.timeZone,
  });
  const lookLab = useLookLab();
  const [permission, setPermission] = useState<"unknown" | "prompt" | "granted" | "denied">("unknown");
  const [user, setUser] = useState<{ latitude: number; longitude: number } | null>(null);
  const [away, setAway] = useState(false);
  const [compassUi, setCompassUi] = useState<CompassUiState>(() => initialCompassUi());
  const [appActive, setAppActive] = useState(
    () => AppState.currentState === "active",
  );
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [sheetGroveId, setSheetGroveId] = useState<string | null>(null);
  const [mapReady, setMapReady] = useState(false);
  const [focused, setFocused] = useState(true);
  const [packs, setPacks] = useState<Awaited<ReturnType<typeof listPacks>>>([]);
  const [cardExpanded, setCardExpanded] = useState(true);
  const [indexGroves, setIndexGroves] = useState<InstallableGrove[]>([]);
  const [missingGroves, setMissingGroves] = useState<InstallableGrove[]>([]);
  const [indexLoading, setIndexLoading] = useState(false);
  const [installingId, setInstallingId] = useState<string | null>(null);
  const [installError, setInstallError] = useState<string | null>(null);
  const mapRef = useRef<MapView | null>(null);
  const userRef = useRef(user);
  const compassUiRef = useRef(compassUi);
  const mapHeadingRef = useRef(0);
  const [needleRotation] = useState(() => new Animated.Value(0));
  const smoothRef = useRef(initialCompassSmooth(0));
  const accuracyHoldRef = useRef(initialAccuracyHold());
  const reduceMotionRef = useRef(reduceMotion);
  const placed = useRef(false);
  const loadGenRef = useRef(0);
  const skipFirstProgressRef = useRef(true);
  const lastStoryWindowRef = useRef<"day" | "night" | null>(null);

  const setDisplayedHeading = useCallback((heading: number) => {
    mapHeadingRef.current = heading;
    needleRotation.setValue(-heading);
  }, [needleRotation]);

  useEffect(() => {
    userRef.current = user;
  }, [user]);
  useEffect(() => {
    compassUiRef.current = compassUi;
  }, [compassUi]);
  useEffect(() => {
    reduceMotionRef.current = reduceMotion;
  }, [reduceMotion]);
  const empty = needsGroveInstall(packs);
  const embarkPhase = useEmbarkStore((s) => s.phase);
  const embarkPicking = useEmbarkStore((s) => s.picking);
  const embarkRoute = useEmbarkStore((s) => s.route);
  const embarkError = useEmbarkStore((s) => s.error);
  const embarkBar = useEmbarkStore((s) => s.bar);

  const load = useCallback((reason: ProgressReason = "resume") => {
    const gen = ++loadGenRef.current;
    const t0 = Date.now();
    let alive = true;
    void dataLayer()
      .then(async ({ db }) => {
        const packs = await listPacks(db);
        let sunReference: HomeModel["sunReference"] = null;
        let timeZone: string | null = null;
        for (const row of packs) {
          if (row.scope !== "region") continue;
          try {
            const manifest = JSON.parse(row.manifest_json) as {
              sunReference?: { lat: number; lng: number };
              timezone?: string;
            };
            sunReference ??= manifest.sunReference ?? null;
            timeZone ??= manifest.timezone ?? null;
          } catch {
            continue;
          }
        }
        const window = storyTimeWindow(new Date(), sunReference, timeZone);
        const next = modelsFromPacks(
          packs,
          await listCompletions(db),
          await listUnlocks(db),
          await listReveals(db),
          window,
        );
        if (!alive || gen !== loadGenRef.current) return;
        setPacks(packs);
        setModel(next);
        lastStoryWindowRef.current = window;
        pushAudioBreadcrumb(
          `map reload reason=${reason} revealed=${next.revealedCount} markers=${next.markers.length} ms=${Date.now() - t0}`,
        );
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, []);

  useEffect(() => load("resume"), [load]);
  useFocusEffect(
    useCallback(() => {
      setFocused(true);
      const cancel = load("resume");
      return () => {
        setFocused(false);
        cancel();
      };
    }, [load]),
  );

  // progressVersion: skip first run so mount/focus remain the cold path.
  useEffect(() => {
    if (skipFirstProgressRef.current) {
      skipFirstProgressRef.current = false;
      return;
    }
    const cancel = load(progressReason ?? "completion");
    return cancel;
  }, [progressVersion, progressReason, load]);

  // Day/Night via existing useMapTheme 15s tick — no second timer.
  useEffect(() => {
    const next = storyTimeWindow(
      new Date(),
      model.sunReference,
      model.timeZone,
    );
    if (lastStoryWindowRef.current == null) {
      lastStoryWindowRef.current = next;
      return;
    }
    if (lastStoryWindowRef.current !== next) {
      lastStoryWindowRef.current = next;
      useSessionStore.getState().bumpProgressVersion("window");
    }
  }, [theme, model.sunReference, model.timeZone]);

  useEffect(() => {
    void Location.getForegroundPermissionsAsync().then((result) => {
      if (result.granted) setPermission("granted");
      else if (!result.canAskAgain) setPermission("denied");
      else setPermission("prompt");
    });
  }, []);

  useEffect(() => {
    if (!mapReady || placed.current || permission === "unknown" || permission === "prompt") return;
    if (permission !== "granted" && model.groves.length === 0 && model.sunReference === null) return;
    const map = mapRef.current;
    if (!map) return;
    placed.current = true;
    void (async () => {
      if (permission === "granted") {
        const position = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
        const next = { latitude: position.coords.latitude, longitude: position.coords.longitude };
        setUser(next);
        animateHomeCamera(map, next, DEFAULT_MAP_ZOOM);
        return;
      }
      const grove = model.groves.find((item) => item.centroid);
      if (grove?.centroid) {
        animateHomeCamera(map, grove.centroid, 15.5);
        return;
      }
      if (model.sunReference) {
        animateHomeCamera(
          map,
          { latitude: model.sunReference.lat, longitude: model.sunReference.lng },
          12,
        );
      }
    })();
  }, [mapReady, model, permission]);

  useEffect(() => {
    if (permission !== "granted" || !focused) return;
    let subscription: Location.LocationSubscription | null = null;
    let alive = true;
    void Location.watchPositionAsync(
      {
        accuracy: Location.Accuracy.Balanced,
        distanceInterval: 5,
        timeInterval: 1000,
      },
      (position) => {
        if (!alive || AppState.currentState !== "active") return;
        setUser({
          latitude: position.coords.latitude,
          longitude: position.coords.longitude,
        });
      },
    ).then((value) => {
      subscription = value;
    });
    const appSub = AppState.addEventListener("change", (state) => {
      setAppActive(state === "active");
    });
    return () => {
      alive = false;
      subscription?.remove();
      appSub.remove();
    };
  }, [focused, permission]);

  // Resume refresh lives in HomeScreen (Jordan may not be exploring).
  useEffect(() => {
    const sub = AppState.addEventListener("change", (state) => {
      if (state === "active") {
        useSessionStore.getState().bumpProgressVersion("resume");
      }
    });
    return () => sub.remove();
  }, []);

  /** One camera call: follow center + heading + pitch 45 + current zoom. */
  const applyFollowCamera = useCallback(
    (
      heading: number,
      center?: { latitude: number; longitude: number } | null,
    ) => {
      const map = mapRef.current;
      const loc = center ?? userRef.current;
      if (!map || !loc) return;
      void map.getCamera().then((cam) => {
        map.setCamera(
          cameraPitchOnly({
            latitude: loc.latitude,
            longitude: loc.longitude,
            zoom: cam.zoom ?? DEFAULT_MAP_ZOOM,
            heading,
          }),
        );
      });
    },
    [],
  );

  const exitCompassToNorthUp = useCallback(
    (keepPannedCenter: boolean) => {
      setCompassUi({ armed: false, compassMode: false });
      setDisplayedHeading(0);
      smoothRef.current = initialCompassSmooth(0);
      accuracyHoldRef.current = initialAccuracyHold();
      const map = mapRef.current;
      if (!map) return;
      void map.getCamera().then((cam) => {
        const loc = userRef.current;
        const center =
          keepPannedCenter && cam.center
            ? cam.center
            : loc
              ? { latitude: loc.latitude, longitude: loc.longitude }
              : cam.center;
        if (!center) return;
        map.setCamera(
          cameraPitchOnly({
            latitude: center.latitude,
            longitude: center.longitude,
            zoom: cam.zoom ?? DEFAULT_MAP_ZOOM,
            heading: 0,
          }),
        );
      });
    },
    [setDisplayedHeading],
  );

  const handleUserGesture = useCallback(() => {
    const result = onUserMapGesture(compassUiRef.current, true);
    setCompassUi(result.ui);
    if (result.exitedCompass) {
      setDisplayedHeading(0);
      smoothRef.current = initialCompassSmooth(0);
      accuracyHoldRef.current = initialAccuracyHold();
      const map = mapRef.current;
      if (!map) return;
      void map.getCamera().then((cam) => {
        if (!cam.center) return;
        map.setCamera(
          cameraPitchOnly({
            latitude: cam.center.latitude,
            longitude: cam.center.longitude,
            zoom: cam.zoom ?? DEFAULT_MAP_ZOOM,
            heading: 0,
          }),
        );
      });
    }
  }, [setDisplayedHeading]);

  const handleRecenterPress = useCallback(() => {
    const map = mapRef.current;
    const loc = userRef.current;
    const result = onRecenterTap(away, compassUiRef.current);
    setCompassUi(result.ui);
    if (result.action === "northUp") {
      setDisplayedHeading(0);
      smoothRef.current = initialCompassSmooth(0);
      accuracyHoldRef.current = initialAccuracyHold();
      if (map && loc) {
        animateHomeCamera(map, loc, DEFAULT_MAP_ZOOM, 0, reduceMotion ? 0 : 250);
      }
      setAway(false);
      return;
    }
    if (result.action === "enterCompass") {
      smoothRef.current = initialCompassSmooth(0);
      accuracyHoldRef.current = initialAccuracyHold();
      setDisplayedHeading(0);
      if (loc) applyFollowCamera(0, loc);
      return;
    }
    exitCompassToNorthUp(false);
  }, [
    away,
    applyFollowCamera,
    exitCompassToNorthUp,
    reduceMotion,
    setDisplayedHeading,
  ]);

  // Heading subscription — only while compass mode is on, focused, and active.
  useEffect(() => {
    if (!compassUi.compassMode || !focused || !appActive) return;
    return subscribeHeading((trueHeading) => {
      const at = Date.now();
      const sample: HeadingSample = { trueHeading, magHeading: -1, accuracy: 1 };
      const picked = pickRawHeading(sample, accuracyHoldRef.current, at);
      accuracyHoldRef.current = picked.hold;
      if (picked.heading == null) return;
      const next = ingestHeading(
        smoothRef.current,
        picked.heading,
        at,
        reduceMotionRef.current,
      );
      smoothRef.current = next;
      if (reduceMotionRef.current) {
        setDisplayedHeading(next.displayed);
        applyFollowCamera(next.displayed);
      }
    });
  }, [
    compassUi.compassMode,
    focused,
    appActive,
    applyFollowCamera,
    setDisplayedHeading,
  ]);

  // Ease ticker (normal motion only).
  useEffect(() => {
    if (!compassUi.compassMode || reduceMotion || !focused || !appActive) return;
    const id = setInterval(() => {
      const { state, apply } = tickCompassSmooth(smoothRef.current, Date.now());
      smoothRef.current = state;
      if (!apply) return;
      setDisplayedHeading(state.displayed);
      applyFollowCamera(state.displayed);
    }, 50);
    return () => clearInterval(id);
  }, [
    compassUi.compassMode,
    reduceMotion,
    focused,
    appActive,
    applyFollowCamera,
    setDisplayedHeading,
  ]);

  // Follow-me: when the listener moves in compass mode, one camera call with heading.
  useEffect(() => {
    if (!compassUi.compassMode || !user) return;
    applyFollowCamera(mapHeadingRef.current, user);
  }, [user, compassUi.compassMode, applyFollowCamera]);

  const onSelectMarker = useCallback((id: string) => {
    setSelectedId(id);
    setSheetGroveId(null);
  }, []);

  const onUserLocation = useCallback((point: { latitude: number; longitude: number }) => {
    setUser(point);
  }, []);

  const palette = tokens[theme];
  const selected = model.markers.find((marker) => marker.id === selectedId) ?? null;
  const sheet = model.groves.find((grove) => grove.id === sheetGroveId) ?? null;
  const inside =
    user === null
      ? null
      : (model.groves.find((grove) =>
          pointInGrove({ lat: user.latitude, lng: user.longitude }, grove.boundary),
        ) ?? null);

  const loadIndexGroves = useCallback(() => {
    setIndexLoading(true);
    setInstallError(null);
    void (async () => {
      try {
        const [{ db }, index] = await Promise.all([dataLayer(), fetchPackIndex()]);
        const localPacks = await listPacks(db);
        setIndexGroves(installableGrovesFromIndex(index));
        setMissingGroves(missingGrovesFromIndex(index, localPacks));
      } catch {
        setIndexGroves([]);
        setMissingGroves([]);
        setInstallError(strings.emptyStateNoIndex);
      } finally {
        setIndexLoading(false);
      }
    })();
  }, []);

  useEffect(() => {
    let alive = true;
    void (async () => {
      if (!alive) return;
      loadIndexGroves();
    })();
    return () => {
      alive = false;
    };
  }, [empty, packs, loadIndexGroves]);

  const onInstallGrove = useCallback(
    async (groveId: string) => {
      setInstallingId(groveId);
      setInstallError(null);
      try {
        await installGrove(groveId);
        // reloadPacks bumps reason=pack when manifests change → progress subscriber loads.
        if (runtime) {
          await runtime.reloadPacks();
        } else {
          useSessionStore.getState().bumpProgressVersion("pack");
        }
        loadIndexGroves();
      } catch {
        setInstallError(strings.emptyStateInstallFailed);
      } finally {
        setInstallingId(null);
      }
    },
    [loadIndexGroves, runtime],
  );

  const fitEmbarkCamera = useCallback(
    (opening: { lat: number; lng: number }, routeCoords?: { latitude: number; longitude: number }[]) => {
      const map = mapRef.current;
      if (!map) return;
      const points: { latitude: number; longitude: number }[] = [];
      if (user) points.push(user);
      points.push({ latitude: opening.lat, longitude: opening.lng });
      if (routeCoords && routeCoords.length > 1) points.push(...routeCoords);
      if (points.length < 2) {
        animateHomeCamera(map, { latitude: opening.lat, longitude: opening.lng }, 14);
        return;
      }
      map.fitToCoordinates(points, {
        edgePadding: { top: 80, right: 48, bottom: 220, left: 48 },
        animated: !reduceMotion,
      });
      // Restore 45° pitch without changing the fitted center/zoom (spike bug fix).
      const restore = () => {
        void map.getCamera().then((cam) => {
          if (cam.center == null) return;
          map.setCamera({
            center: cam.center,
            zoom: cam.zoom ?? DEFAULT_MAP_ZOOM,
            pitch: 45,
            heading: 0,
          });
        });
      };
      if (reduceMotion) restore();
      else setTimeout(restore, 320);
    },
    [reduceMotion, user],
  );

  const openEmbarkForGrove = useCallback(
    async (groveId: string, groveName: string) => {
      setSelectedId(null);
      setSheetGroveId(null);
      setCardExpanded(true);
      try {
        const index = await fetchPackIndex();
        const opening = findIndexOpening(index, groveId);
        if (!opening) {
          useEmbarkStore.getState().openPicking({
            groveId,
            groveName,
            straightDistanceM: null,
            opening: { lat: 0, lng: 0, radiusM: openingRadiusM(packs, groveId) },
          });
          // Still open card; mode pick will fail without a real opening from relay.
          return;
        }
        const origin = user
          ? { lat: user.latitude, lng: user.longitude }
          : null;
        useEmbarkStore.getState().openPicking({
          groveId: opening.groveId,
          groveName: opening.name || groveName,
          straightDistanceM: origin
            ? distanceMeters(origin, { lat: opening.lat, lng: opening.lng })
            : null,
          opening: {
            lat: opening.lat,
            lng: opening.lng,
            radiusM: openingRadiusM(packs, groveId),
          },
        });
        fitEmbarkCamera({ lat: opening.lat, lng: opening.lng });
      } catch {
        useEmbarkStore.getState().openPicking({
          groveId,
          groveName,
          straightDistanceM: null,
          opening: { lat: 0, lng: 0, radiusM: openingRadiusM(packs, groveId) },
        });
      }
    },
    [fitEmbarkCamera, packs, user],
  );

  const openEmbarkNearest = useCallback(async () => {
    setSelectedId(null);
    setSheetGroveId(null);
    setCardExpanded(true);
    if (permission === "prompt") {
      // Same sole asker path (R2b) — show explainer; don't open a second prompt.
      return;
    }
    if (permission !== "granted" || !user) {
      useEmbarkStore.getState().openPicking({
        groveId: "00000000-0000-4000-8000-000000000000",
        groveName: strings.embark,
        straightDistanceM: null,
        opening: { lat: 0, lng: 0, radiusM: 10.67 },
      });
      return;
    }
    try {
      const index = await fetchPackIndex();
      const nearest = findNearestIndexOpening(
        { lat: user.latitude, lng: user.longitude },
        index,
      );
      if (!nearest) {
        useEmbarkStore.getState().openPicking({
          groveId: "00000000-0000-4000-8000-000000000000",
          groveName: strings.embarkNoOpening,
          straightDistanceM: null,
          opening: { lat: 0, lng: 0, radiusM: 10.67 },
        });
        return;
      }
      useEmbarkStore.getState().openPicking({
        groveId: nearest.groveId,
        groveName: nearest.name,
        straightDistanceM: nearest.straightDistanceM,
        opening: {
          lat: nearest.lat,
          lng: nearest.lng,
          radiusM: openingRadiusM(packs, nearest.groveId),
        },
      });
      fitEmbarkCamera({ lat: nearest.lat, lng: nearest.lng });
    } catch {
      useEmbarkStore.getState().openPicking({
        groveId: "00000000-0000-4000-8000-000000000000",
        groveName: strings.embarkErrorUnavailable,
        straightDistanceM: null,
        opening: { lat: 0, lng: 0, radiusM: 10.67 },
      });
    }
  }, [fitEmbarkCamera, packs, permission, user]);

  const embarkClientDeps = useCallback(() => {
    const config = supabaseConfig();
    if (!config) return null;
    return {
      supabaseUrl: config.url,
      publishableKey: config.key,
      log: (line: string) => {
        console.info(line);
      },
    };
  }, []);

  const runEmbarkMode = useCallback(
    async (mode: EmbarkMode) => {
      if (permission !== "granted" || !user) return;
      const client = embarkClientDeps();
      if (!client) {
        useEmbarkStore.setState({ phase: "error", error: "unavailable" });
        return;
      }
      const layer = await dataLayer();
      const picking = useEmbarkStore.getState().picking;
      const passage = picking
        ? journeyPassageFor(packs, picking.groveId, mode)
        : null;
      await useEmbarkStore.getState().pickMode(mode, {
        deviceId: layer.deviceId,
        origin: { lat: user.latitude, lng: user.longitude },
        lang: "en",
        journeyPassage: passage,
        client,
      });
      const route = useEmbarkStore.getState().route;
      const opening = useEmbarkStore.getState().picking?.opening;
      if (route && opening) {
        setCardExpanded(false);
        fitEmbarkCamera(opening, route.coordinates);
      }
    },
    [embarkClientDeps, fitEmbarkCamera, packs, permission, user],
  );

  const runEmbarkRefresh = useCallback(async () => {
    if (permission !== "granted" || !user) return;
    const client = embarkClientDeps();
    if (!client) return;
    const layer = await dataLayer();
    const picking = useEmbarkStore.getState().picking;
    const route = useEmbarkStore.getState().route;
    if (!picking || !route) return;
    const passage = journeyPassageFor(packs, picking.groveId, route.mode);
    await useEmbarkStore.getState().refresh({
      deviceId: layer.deviceId,
      origin: { lat: user.latitude, lng: user.longitude },
      lang: "en",
      journeyPassage: passage,
      client,
    });
    const next = useEmbarkStore.getState().route;
    if (next) fitEmbarkCamera(picking.opening, next.coordinates);
  }, [embarkClientDeps, fitEmbarkCamera, packs, permission, user]);

  // Clear Embark when the listener reaches the opening root's radius.
  useEffect(() => {
    if (!user || !embarkPicking || !embarkRoute) return;
    const { opening } = embarkPicking;
    if (opening.lat === 0 && opening.lng === 0) return;
    const d = distanceMeters(
      { lat: user.latitude, lng: user.longitude },
      { lat: opening.lat, lng: opening.lng },
    );
    if (d <= opening.radiusM) {
      useEmbarkStore.getState().dismiss();
    }
  }, [user, embarkPicking, embarkRoute]);

  return (
    <View style={[styles.root, { backgroundColor: palette.bg }]}>
      <StatusBar style={theme === "night" ? "light" : "dark"} />
      <HomeMap
        theme={theme}
        lookLab={lookLab}
        groves={model.groves}
        markers={model.markers}
        showUser={permission === "granted"}
        reduceMotion={reduceMotion}
        initialTarget={fallbackCamera}
        user={user}
        routeCoordinates={embarkRoute?.coordinates ?? []}
        onReady={(map) => {
          mapRef.current = map;
          setMapReady(true);
        }}
        onSelectMarker={onSelectMarker}
        onPressMap={() => {
          setSelectedId(null);
          setSheetGroveId(null);
        }}
        onUserMoved={setAway}
        onUserGesture={handleUserGesture}
        onUserLocation={onUserLocation}
      />
      <LookLabLogo lab={lookLab} theme={theme} top={insets.top + TOP_CHROME_OFFSET + 4} />
      {shouldRenderDevWordmark(lookLab) ? (
        <Text
          style={[
            styles.devMark,
            {
              top: insets.top + TOP_CHROME_OFFSET + 4,
              color: theme === "night" ? "#FFFFFF" : "#295E7C",
            },
          ]}
          accessibilityElementsHidden
          testID="look-lab-logo-dev"
        >
          {strings.devWordmark}
        </Text>
      ) : null}
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={strings.settingsButton}
        onPress={() => router.push("/settings")}
        style={[styles.settings, { top: insets.top + TOP_CHROME_OFFSET }, chromeStyle(theme)]}
      >
        <View style={[styles.settingsLine, { backgroundColor: "#1B2A33" }]} />
        <View style={[styles.settingsLine, { backgroundColor: "#1B2A33" }]} />
        <View style={[styles.settingsLine, { backgroundColor: "#1B2A33" }]} />
      </Pressable>
      {compassUi.compassMode ? (
        <CompassNeedle
          top={insets.top + TOP_CHROME_OFFSET + 52}
          chromeStyle={chromeStyle(theme)}
          rotation={needleRotation}
          onPress={() => exitCompassToNorthUp(false)}
        />
      ) : null}
      <GroveChipGate lab={lookLab} inside={inside !== null}>
        {inside ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={inside.name}
            onPress={() => {
              setSheetGroveId(inside.id);
              setSelectedId(null);
            }}
            style={[styles.chipWrap, { top: insets.top + TOP_CHROME_OFFSET + 58 }]}
            testID="look-lab-grove-chip"
          >
            <View style={[styles.chip, chromeStyle(theme)]}>
              <Text maxFontSizeMultiplier={2} numberOfLines={1} style={[styles.chipText, { color: "#1B2A33" }]}>
                {inside.name}
              </Text>
              <Text style={{ color: "#1B2A33" }}>⌄</Text>
            </View>
          </Pressable>
        ) : null}
      </GroveChipGate>
      {permission === "prompt" ? (
        <View style={[styles.embarkPanel, { bottom: insets.bottom + 150 }]}>
          <LocationExplainer
            theme={theme}
            onResult={(result) => setPermission(result)}
          />
        </View>
      ) : null}
      {permission === "denied" && !empty ? (
        <View style={[styles.embarkPanel, { bottom: insets.bottom + 150 }]}>
          <LocationExplainer
            theme={theme}
            retry
            onResult={(result) => setPermission(result)}
          />
        </View>
      ) : null}
      {empty && permission !== "prompt" ? (
        <View style={[styles.embarkPanel, { bottom: insets.bottom + 150 }]}>
          <EmptyGroveState
            theme={theme}
            groves={indexGroves}
            loading={indexLoading}
            installingId={installingId}
            error={installError}
            locationDenied={permission === "denied"}
            onRetryLocation={() => {
              void requestLocationPermission().then(setPermission);
            }}
            onInstall={(id) => void onInstallGrove(id)}
            onRefresh={loadIndexGroves}
          />
        </View>
      ) : null}
      {!empty && missingGroves.length > 0 && permission !== "prompt" ? (
        <View style={[styles.embarkPanel, { bottom: insets.bottom + 150 }]}>
          <MissingGroveOffer
            theme={theme}
            groves={missingGroves}
            loading={indexLoading}
            installingId={installingId}
            error={installError}
            onInstall={(id) => void onInstallGrove(id)}
            onRefresh={loadIndexGroves}
          />
        </View>
      ) : null}
      {selected ? (
        <View style={[styles.card, chromeStyle(theme), { bottom: insets.bottom + 150 }]}>
          <Text maxFontSizeMultiplier={2} style={[styles.body, { color: palette.text }]}>
            {selected.card}
          </Text>
        </View>
      ) : null}
      {sheet ? (
        <View style={[styles.card, chromeStyle(theme), { bottom: insets.bottom + 150 }]}>
          <Text maxFontSizeMultiplier={2} style={[styles.brand, { color: palette.text }]}>
            {sheet.name}
          </Text>
          <Text maxFontSizeMultiplier={2} style={[styles.body, { color: palette.text }]}>
            {sheet.premise}
          </Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`${strings.embark} ${sheet.name}`}
            onPress={() => void openEmbarkForGrove(sheet.id, sheet.name)}
          >
            <Text maxFontSizeMultiplier={2} style={[styles.brand, { color: palette.primary, marginTop: 12 }]}>
              {strings.embark}
            </Text>
          </Pressable>
          {exploring ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={strings.stopExploring}
              onPress={() => {
                Alert.alert(
                  strings.stopExploringConfirmTitle,
                  strings.stopExploringConfirmBody,
                  [
                    {
                      text: strings.stopExploringKeep,
                      style: "cancel",
                    },
                    {
                      text: strings.stopExploringConfirmStop,
                      style: "destructive",
                      onPress: () => {
                        useEmbarkStore.getState().dismiss();
                        void runtime?.stopExploring();
                      },
                    },
                  ],
                );
              }}
            >
              <Text
                maxFontSizeMultiplier={2}
                style={[
                  styles.body,
                  { color: palette.textMuted, marginTop: 24 },
                ]}
              >
                {strings.stopExploring}
              </Text>
            </Pressable>
          ) : null}
          {!exploring &&
          inside != null &&
          inside.id === sheet.id &&
          suppressStartInGroveIds.includes(sheet.id) ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={strings.startExploringHere}
              onPress={() => {
                void runtime?.startExploringHere(sheet.id);
              }}
            >
              <Text
                maxFontSizeMultiplier={2}
                style={[styles.brand, { color: palette.primary, marginTop: 12 }]}
              >
                {strings.startExploringHere}
              </Text>
            </Pressable>
          ) : null}
        </View>
      ) : null}
      {embarkPhase !== "idle" && embarkPicking && cardExpanded ? (
        <View style={[styles.embarkPanel, { bottom: insets.bottom + 110 }]}>
          <EmbarkCard
            theme={theme}
            groveName={embarkPicking.groveName}
            straightDistanceM={embarkPicking.straightDistanceM}
            pending={embarkPhase === "pending"}
            error={embarkError}
            route={embarkRoute}
            locationDenied={permission === "denied"}
            locationUnknown={permission === "prompt" || permission === "unknown"}
            onPickMode={(mode) => void runEmbarkMode(mode)}
            onDismiss={() => useEmbarkStore.getState().dismiss()}
          />
        </View>
      ) : null}
      {embarkBar && embarkRoute && !cardExpanded ? (
        <View style={[styles.embarkPanel, { bottom: insets.bottom + 110 }]}>
          <EmbarkRouteBar
            theme={theme}
            mode={embarkRoute.mode}
            distanceM={embarkRoute.distanceM}
            durationS={embarkRoute.durationS}
            onRefresh={() => void runEmbarkRefresh()}
            onExpand={() => setCardExpanded(true)}
            onDismiss={() => useEmbarkStore.getState().dismiss()}
          />
        </View>
      ) : null}
      <AfterglowBanner showUnlockLine={unlockBanner} />
      {overlay ? (
        <PlayingOverlay
          title={overlay.title}
          tier={overlay.tier}
          progress={overlay.progress}
          paused={overlay.paused}
          busyHint={overlay.busyHint}
          leavingEarlyHint={overlay.leavingEarlyHint}
          onTogglePause={() => void runtime?.togglePause()}
          onBack10={() => runtime?.skipBack()}
        />
      ) : null}
      {teaser ? (
        <TeaserSheet
          teaserText={teaser.teaserText}
          changeTeaser={teaser.changeTeaser}
          otherTimeHint={teaser.otherTimeHint}
          onClose={() => useSessionStore.getState().setTeaser(null)}
        />
      ) : null}
      {user && shouldShowRecenter(away, compassUi) ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={
            compassUi.compassMode
              ? strings.exitCompass
              : compassUi.armed && !away
                ? strings.enterCompass
                : strings.recenter
          }
          onPress={handleRecenterPress}
          style={[styles.recenter, chromeStyle(theme), { bottom: insets.bottom + 112 }]}
        >
          <Text style={{ color: "#1B2A33" }}>
            {compassUi.compassMode ? "✦" : "◎"}
          </Text>
        </Pressable>
      ) : null}
      {__DEV__ && model.groves.some((grove) => grove.centroid) ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Fly to installed grove"
          onPress={() => {
            const stress = model.groves.find((grove) => grove.name.includes("Stress"));
            const target = (stress ?? model.groves[0])?.centroid;
            if (!target || !mapRef.current) return;
            animateHomeCamera(mapRef.current, target, stress ? 15.5 : DEFAULT_MAP_ZOOM);
          }}
          style={[styles.flyGrove, chromeStyle(theme), { top: insets.top + TOP_CHROME_OFFSET + 58 }]}
        >
          <Text maxFontSizeMultiplier={2} style={[styles.pillText, { color: "#1B2A33", fontSize: 14 }]}>
            Grove
          </Text>
        </Pressable>
      ) : null}
      <View style={[styles.row, { bottom: insets.bottom + 34 }]}>
        <BottomNav
          lab={lookLab}
          theme={theme}
          onEmbark={() => void openEmbarkNearest()}
          pills={
            <>
              <Pill href="/chronicle" label={strings.chronicle} theme={theme} />
              <Pill
                label={strings.embark}
                theme={theme}
                embark
                onPress={() => void openEmbarkNearest()}
              />
              <Pill href="/journal" label={strings.journal} theme={theme} />
            </>
          }
        />
      </View>
    </View>
  );
}

function Pill({
  href,
  label,
  theme,
  embark,
  onPress,
}: {
  href?: "/chronicle" | "/journal";
  label: string;
  theme: MapThemeName;
  embark?: boolean;
  onPress?: () => void;
}) {
  const router = useRouter();
  const palette = tokens[theme];
  const embarkBg = theme === "night" ? "#F7F0E5" : palette.primary;
  const embarkFg = theme === "night" ? "#295E7C" : palette.onPrimary;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={() => {
        if (onPress) {
          onPress();
          return;
        }
        if (href) router.push(href);
      }}
      style={[
        embark ? styles.embark : styles.pill,
        embark ? { backgroundColor: embarkBg } : chromeStyle(theme),
      ]}
    >
      <Text
        maxFontSizeMultiplier={2}
        numberOfLines={1}
        style={[
          embark ? styles.embarkText : styles.pillText,
          { color: embark ? embarkFg : "#1B2A33" },
        ]}
      >
        {label}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  devMark: { position: "absolute", left: 16, fontSize: 14 },
  settings: {
    position: "absolute",
    right: 16,
    width: 44,
    height: 44,
    borderRadius: 22,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: 4,
  },
  settingsLine: { width: 16, height: 2 },
  chipWrap: { position: "absolute", left: 72, right: 72, alignItems: "center" },
  chip: {
    height: 40,
    borderRadius: 20,
    paddingHorizontal: 16,
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  chipText: { fontFamily: brandFont, fontSize: 17, maxWidth: 220 },
  card: {
    position: "absolute",
    left: 16,
    right: 16,
    borderRadius: 16,
    padding: 16,
    gap: 8,
  },
  embarkPanel: {
    position: "absolute",
    left: 16,
    right: 16,
  },
  brand: { fontFamily: brandFont, fontSize: 20 },
  body: { fontSize: 16, lineHeight: 22 },
  recenter: {
    position: "absolute",
    right: 16,
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: "center",
    justifyContent: "center",
  },
  flyGrove: {
    position: "absolute",
    left: 16,
    height: 40,
    borderRadius: 20,
    paddingHorizontal: 14,
    alignItems: "center",
    justifyContent: "center",
  },
  row: {
    position: "absolute",
    left: 16,
    right: 16,
    flexDirection: "row",
    alignItems: "flex-end",
    gap: 8,
  },
  pill: { flex: 1, height: 48, borderRadius: 24, alignItems: "center", justifyContent: "center", paddingHorizontal: 12 },
  embark: {
    flex: 1.15,
    height: 60,
    borderRadius: 30,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 8,
    paddingHorizontal: 16,
  },
  pillText: { fontFamily: brandFont, fontSize: 16 },
  embarkText: { fontFamily: brandFont, fontSize: 19 },
});
