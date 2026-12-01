import { useCallback, useEffect, useRef, useState } from "react";
import { Alert, AppState, Pressable, StyleSheet, Text, View } from "react-native";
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
import { LocationExplainer } from "../onboarding/LocationExplainer";
import {
  installableGrovesFromIndex,
  needsGroveInstall,
  type InstallableGrove,
} from "../onboarding/emptyState";
import { requestLocationPermission } from "../onboarding/requestLocationPermission";
import { listCompletions, listPacks, listUnlocks } from "../db/repos";
import {
  dataLayer,
  fetchPackIndex,
  installGrove,
  supabaseConfig,
} from "../runtime/dataLayer";
import { useExploringRuntime } from "../session/ExploringProvider";
import { useSessionStore } from "../session/SessionStore";
import { pointInGrove } from "./groves";
import { HomeMap, animateHomeCamera, fallbackCamera, DEFAULT_MAP_ZOOM } from "./HomeMap";
import { modelsFromPacks, storyTimeWindow, type HomeModel } from "./homeModel";
import { PlayingOverlay } from "./PlayingOverlay";
import { TeaserSheet } from "./TeaserSheet";
import { AfterglowBanner } from "./AfterglowBanner";
import { useMapTheme } from "../theme/useMapTheme";
import { brandFont } from "../ui/fonts";
import { useReduceMotion } from "../ui/reduceMotion";
import { strings } from "../ui/strings";
import { tokens, type MapThemeName } from "../ui/tokens";

const EMPTY: HomeModel = {
  groves: [],
  markers: [],
  sunReference: null,
  timeZone: null,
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
  const [model, setModel] = useState<HomeModel>(EMPTY);
  const theme = useMapTheme({
    hasRegion: model.timeZone !== null && model.sunReference !== null,
    sunReference: model.sunReference,
    timeZone: model.timeZone,
  });
  const [permission, setPermission] = useState<"unknown" | "prompt" | "granted" | "denied">("unknown");
  const [user, setUser] = useState<{ latitude: number; longitude: number } | null>(null);
  const [away, setAway] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [sheetGroveId, setSheetGroveId] = useState<string | null>(null);
  const [mapReady, setMapReady] = useState(false);
  const [focused, setFocused] = useState(true);
  const [packs, setPacks] = useState<Awaited<ReturnType<typeof listPacks>>>([]);
  const [cardExpanded, setCardExpanded] = useState(true);
  const [indexGroves, setIndexGroves] = useState<InstallableGrove[]>([]);
  const [indexLoading, setIndexLoading] = useState(false);
  const [installingId, setInstallingId] = useState<string | null>(null);
  const [installError, setInstallError] = useState<string | null>(null);
  const mapRef = useRef<MapView | null>(null);
  const placed = useRef(false);
  const empty = needsGroveInstall(packs);
  const embarkPhase = useEmbarkStore((s) => s.phase);
  const embarkPicking = useEmbarkStore((s) => s.picking);
  const embarkRoute = useEmbarkStore((s) => s.route);
  const embarkError = useEmbarkStore((s) => s.error);
  const embarkBar = useEmbarkStore((s) => s.bar);

  const load = useCallback(() => {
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
          window,
        );
        if (alive) {
          setPacks(packs);
          setModel(next);
        }
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, []);

  useEffect(() => load(), [load]);
  useFocusEffect(
    useCallback(() => {
      setFocused(true);
      const cancel = load();
      return () => {
        setFocused(false);
        cancel();
      };
    }, [load]),
  );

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
      if (state !== "active") return;
    });
    return () => {
      alive = false;
      subscription?.remove();
      appSub.remove();
    };
  }, [focused, permission]);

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
    void fetchPackIndex()
      .then((index) => {
        setIndexGroves(installableGrovesFromIndex(index));
      })
      .catch(() => {
        setIndexGroves([]);
        setInstallError(strings.emptyStateNoIndex);
      })
      .finally(() => setIndexLoading(false));
  }, []);

  useEffect(() => {
    if (!empty) return;
    let alive = true;
    void (async () => {
      if (!alive) return;
      loadIndexGroves();
    })();
    return () => {
      alive = false;
    };
  }, [empty, loadIndexGroves]);

  const onInstallGrove = useCallback(
    async (groveId: string) => {
      setInstallingId(groveId);
      setInstallError(null);
      try {
        await installGrove(groveId);
        load();
      } catch {
        setInstallError(strings.emptyStateInstallFailed);
      } finally {
        setInstallingId(null);
      }
    },
    [load],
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
        onUserLocation={onUserLocation}
      />
      {__DEV__ ? (
        <Text
          style={[
            styles.devMark,
            {
              top: insets.top + TOP_CHROME_OFFSET + 4,
              color: theme === "night" ? "#FFFFFF" : "#295E7C",
            },
          ]}
          accessibilityElementsHidden
        >
          {strings.devWordmark}
        </Text>
      ) : (
        <View style={[styles.devMark, { top: insets.top + TOP_CHROME_OFFSET + 4 }]} />
      )}
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={strings.settingsButton}
        onPress={() => router.push("/settings")}
        style={[styles.settings, { top: insets.top + TOP_CHROME_OFFSET }, chrome(theme)]}
      >
        <View style={[styles.settingsLine, { backgroundColor: "#1B2A33" }]} />
        <View style={[styles.settingsLine, { backgroundColor: "#1B2A33" }]} />
        <View style={[styles.settingsLine, { backgroundColor: "#1B2A33" }]} />
      </Pressable>
      {inside ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={inside.name}
          onPress={() => {
            setSheetGroveId(inside.id);
            setSelectedId(null);
          }}
          style={[styles.chipWrap, { top: insets.top + TOP_CHROME_OFFSET + 58 }]}
        >
          <View style={[styles.chip, chrome(theme)]}>
            <Text maxFontSizeMultiplier={2} numberOfLines={1} style={[styles.chipText, { color: "#1B2A33" }]}>
              {inside.name}
            </Text>
            <Text style={{ color: "#1B2A33" }}>⌄</Text>
          </View>
        </Pressable>
      ) : null}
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
      {selected ? (
        <View style={[styles.card, chrome(theme), { bottom: insets.bottom + 150 }]}>
          <Text maxFontSizeMultiplier={2} style={[styles.body, { color: palette.text }]}>
            {selected.card}
          </Text>
        </View>
      ) : null}
      {sheet ? (
        <View style={[styles.card, chrome(theme), { bottom: insets.bottom + 150 }]}>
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
      {away && user ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={strings.recenter}
          onPress={() => {
            if (mapRef.current) animateHomeCamera(mapRef.current, user, DEFAULT_MAP_ZOOM);
          }}
          style={[styles.recenter, chrome(theme), { bottom: insets.bottom + 112 }]}
        >
          <Text style={{ color: "#1B2A33" }}>◎</Text>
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
          style={[styles.flyGrove, chrome(theme), { top: insets.top + TOP_CHROME_OFFSET + 58 }]}
        >
          <Text maxFontSizeMultiplier={2} style={[styles.pillText, { color: "#1B2A33", fontSize: 14 }]}>
            Grove
          </Text>
        </Pressable>
      ) : null}
      <View style={[styles.row, { bottom: insets.bottom + 34 }]}>
        <Pill href="/chronicle" label={strings.chronicle} theme={theme} />
        <Pill
          label={strings.embark}
          theme={theme}
          embark
          onPress={() => void openEmbarkNearest()}
        />
        <Pill href="/journal" label={strings.journal} theme={theme} />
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
        embark ? { backgroundColor: embarkBg } : chrome(theme),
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

/** §2.2: day and night chips/pills are white with soft shadow; night Embark is separate. */
function chrome(theme: MapThemeName) {
  return {
    backgroundColor: "#FFFFFF",
    borderWidth: 0,
    shadowColor: "#163447",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.18,
    shadowRadius: 6,
    elevation: 3,
  };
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
