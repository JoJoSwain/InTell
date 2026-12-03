import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { StyleSheet } from "react-native";
import MapView, { Circle, Marker, Polygon, Polyline, PROVIDER_GOOGLE, type Region } from "react-native-maps";
import { GROVE_BUFFER_M } from "@intell/shared";
import type { HomeGrove, HomeMarker } from "./homeModel";
import { MAX_PULSING_ON_SCREEN, PULSE_FRAMES } from "./markerArt";
import {
  DEFAULT_MAP_PITCH,
  beaconFrameIndex,
  beaconImageName,
  cameraPitchOnly,
  poolBreathOpacity,
  type BeaconKind,
} from "./beaconArt";
import { beaconImages } from "./beaconImages";
import {
  boldSphereFrameIndex,
  boldSphereImageName,
} from "./boldSphereArt";
import { boldSphereImages } from "./boldSphereImages";
import { isOnScreen } from "./markers";
import { usePulseFrame } from "./usePulseFrame";
import { zoomFromLatitudeDelta } from "./web";
import dayStyle from "./styles/day.json";
import dayBeigeStyle from "./styles/day-beige.json";
import nightStyle from "./styles/night.json";
import { tokens, type MapThemeName } from "../ui/tokens";
import type { LookLabState } from "../ui/lookLab";
import { DEFAULT_LOOK_LAB, isBoldSpheres, selectDayStyleKey } from "../ui/lookLab";

type CameraTarget = { latitude: number; longitude: number; latitudeDelta: number; longitudeDelta: number };

type Props = {
  theme: MapThemeName;
  groves: HomeGrove[];
  markers: HomeMarker[];
  showUser: boolean;
  reduceMotion: boolean;
  /** MAP-LOOK-LAB: day base + sphere set. Defaults = today's look. */
  lookLab?: LookLabState;
  initialTarget: CameraTarget;
  routeCoordinates?: { latitude: number; longitude: number }[];
  onReady: (map: MapView) => void;
  onSelectMarker: (id: string) => void;
  onPressMap: () => void;
  onUserMoved: (away: boolean) => void;
  /** Finger pan / gesture only — never for programmatic camera moves. */
  onUserGesture?: () => void;
  onUserLocation: (point: { latitude: number; longitude: number }) => void;
  user: { latitude: number; longitude: number } | null;
};

const WORLD: CameraTarget = { latitude: 20, longitude: 0, latitudeDelta: 80, longitudeDelta: 80 };
/** Default listener zoom so a Root grove circle is ~100–140 pt (§3.1). */
export const DEFAULT_MAP_ZOOM = 17;

function dayMapStyle(lookLab: LookLabState | undefined) {
  return selectDayStyleKey(lookLab ?? DEFAULT_LOOK_LAB) === "day-beige"
    ? dayBeigeStyle
    : dayStyle;
}

export function HomeMap(props: Props) {
  const {
    theme: themeName,
    lookLab,
    groves,
    markers,
    showUser,
    reduceMotion,
    initialTarget,
    onReady,
    onSelectMarker,
    onPressMap,
    onUserMoved,
    onUserGesture,
    onUserLocation,
    user,
    routeCoordinates = [],
  } = props;
  const mapRef = useRef<MapView>(null);
  const [region, setRegion] = useState<Region>(initialTarget);
  const markerPressed = useRef(false);
  const spiked = useRef(false);
  const lastUserEmit = useRef(0);
  const theme = tokens[themeName];
  const zoomRef = useRef(DEFAULT_MAP_ZOOM);

  const selectMarker = useCallback(
    (id: string) => {
      markerPressed.current = true;
      onSelectMarker(id);
    },
    [onSelectMarker],
  );

  const pulsingOnScreen = useMemo(
    () =>
      markers.filter(
        (marker) =>
          !marker.locked &&
          marker.pulse !== "none" &&
          isOnScreen(marker.coordinate, region),
      ).length,
    [markers, region],
  );
  const pulsesCapped = !reduceMotion && pulsingOnScreen > MAX_PULSING_ON_SCREEN;

  useEffect(() => {
    if (!__DEV__ || reduceMotion) return;
    spiked.current = false;
    const samples: number[] = [];
    let last = Date.now();
    const id = setInterval(() => {
      if (spiked.current) return;
      const now = Date.now();
      samples.push(now - last);
      last = now;
      if (samples.length < 40) return;
      spiked.current = true;
      const average = samples.reduce((sum, value) => sum + value, 0) / samples.length;
      const worst = Math.max(...samples);
      const expected = 1000 / PULSE_FRAMES;
      console.info(
        `marker-spike device=Pixel_11 frames=${PULSE_FRAMES} tickAvgMs=${average.toFixed(1)} tickMaxMs=${worst.toFixed(1)} expectedMs=${expected.toFixed(1)} pulsingOnScreen=${pulsingOnScreen} capped=${String(pulsesCapped)}`,
      );
      clearInterval(id);
    }, 1000 / PULSE_FRAMES);
    return () => clearInterval(id);
  }, [pulsingOnScreen, pulsesCapped, reduceMotion]);

  const poolBase = themeName === "night" ? "#5C97B8" : "#F7F0E5";

  return (
    <MapView
      ref={mapRef}
      key="home-map"
      provider={PROVIDER_GOOGLE}
      style={StyleSheet.absoluteFill}
      customMapStyle={themeName === "night" ? nightStyle : dayMapStyle(lookLab)}
      initialRegion={initialTarget ?? WORLD}
      showsUserLocation={showUser}
      showsMyLocationButton={false}
      showsBuildings
      toolbarEnabled={false}
      showsCompass={false}
      zoomControlEnabled={false}
      rotateEnabled={false}
      pitchEnabled={false}
      onMapReady={() => {
        if (!mapRef.current) return;
        const zoom = zoomFromLatitudeDelta(initialTarget.latitudeDelta);
        zoomRef.current = Number.isFinite(zoom) ? zoom : DEFAULT_MAP_ZOOM;
        mapRef.current.setCamera(
          cameraPitchOnly({
            latitude: initialTarget.latitude,
            longitude: initialTarget.longitude,
            zoom: zoomRef.current,
            pitch: DEFAULT_MAP_PITCH,
          }),
        );
        onReady(mapRef.current);
      }}
      onUserLocationChange={(event) => {
        const coordinate = event.nativeEvent.coordinate;
        if (!coordinate) return;
        const now = Date.now();
        if (now - lastUserEmit.current < 500) return;
        lastUserEmit.current = now;
        onUserLocation({
          latitude: coordinate.latitude,
          longitude: coordinate.longitude,
        });
      }}
      onPanDrag={() => {
        onUserGesture?.();
      }}
      onRegionChangeComplete={(next, details) => {
        setRegion(next);
        zoomRef.current = zoomFromLatitudeDelta(next.latitudeDelta);
        if (details?.isGesture === true) {
          onUserGesture?.();
        }
        if (!user) {
          onUserMoved(false);
          return;
        }
        const away =
          Math.abs(next.latitude - user.latitude) > next.latitudeDelta / 8 ||
          Math.abs(next.longitude - user.longitude) > next.longitudeDelta / 8;
        onUserMoved(away);
      }}
      onPress={() => {
        if (markerPressed.current) {
          markerPressed.current = false;
          return;
        }
        onPressMap();
      }}
    >
      <PoolLayer groves={groves} themeName={themeName} reduceMotion={reduceMotion} poolBase={poolBase} />
      <RippleLayer
        markers={markers}
        region={region}
        reduceMotion={reduceMotion}
        pulsesCapped={pulsesCapped}
        themeName={themeName}
      />
      {routeCoordinates.length > 1 ? (
        <Polyline
          coordinates={routeCoordinates}
          strokeColor={theme.primary}
          strokeWidth={4}
          lineCap="round"
          lineJoin="round"
          zIndex={4}
        />
      ) : null}
      {markers.map((marker) => (
        <BeaconPin
          key={marker.id}
          marker={marker}
          theme={themeName}
          region={region}
          reduceMotion={reduceMotion}
          pulsesCapped={pulsesCapped}
          boldSpheres={isBoldSpheres(lookLab ?? DEFAULT_LOOK_LAB)}
          onSelect={selectMarker}
        />
      ))}
    </MapView>
  );
}

const PoolLayer = memo(function PoolLayer({
  groves,
  themeName,
  reduceMotion,
  poolBase,
}: {
  groves: HomeGrove[];
  themeName: MapThemeName;
  reduceMotion: boolean;
  poolBase: string;
}) {
  const frame = usePulseFrame(!reduceMotion && groves.length > 0);
  const breath = poolBreathOpacity(frame, PULSE_FRAMES, reduceMotion);
  return (
    <>
      {groves.flatMap((grove) =>
        grove.pieces.map((piece, index) => (
          <Polygon
            key={`${grove.id}-pool-${themeName}-${index}`}
            coordinates={piece.outer}
            holes={piece.holes}
            fillColor={withAlpha(poolBase, breath)}
            strokeWidth={0}
            strokeColor={withAlpha(poolBase, breath)}
            tappable={false}
            zIndex={0}
          />
        )),
      )}
    </>
  );
});

const RippleLayer = memo(function RippleLayer({
  markers,
  region,
  reduceMotion,
  pulsesCapped,
  themeName,
}: {
  markers: HomeMarker[];
  region: Region;
  reduceMotion: boolean;
  pulsesCapped: boolean;
  themeName: MapThemeName;
}) {
  const frame = usePulseFrame(!reduceMotion);
  const onScreen = markers.filter(
    (m) =>
      !m.locked &&
      m.pulse !== "none" &&
      isOnScreen(m.coordinate, region) &&
      !(pulsesCapped && !reduceMotion),
  );

  if (reduceMotion) {
    return (
      <>
        {onScreen.map((m) => {
          const radius = GROVE_BUFFER_M[m.tier];
          const stroke =
            m.pulse === "changed"
              ? themeName === "night"
                ? "rgba(143,174,145,0.35)"
                : "rgba(77,101,78,0.35)"
              : "rgba(255,255,255,0.35)";
          return (
            <Circle
              key={`${m.id}-still`}
              center={m.coordinate}
              radius={radius}
              strokeColor={stroke}
              strokeWidth={1.5}
              fillColor="transparent"
              zIndex={2}
            />
          );
        })}
      </>
    );
  }

  const t = frame / Math.max(1, PULSE_FRAMES - 1);
  const growth = 0.15 + 0.85 * t;
  const alpha = 0.95 * (1 - t);

  return (
    <>
      {onScreen.map((m) => {
        const radius = GROVE_BUFFER_M[m.tier] * growth;
        const stroke =
          m.pulse === "changed"
            ? withAlpha(themeName === "night" ? "#8FAE91" : "#4D654E", alpha)
            : `rgba(255,255,255,${alpha})`;
        const fill = `rgba(255,255,255,${0.22 * (1 - t)})`;
        return (
          <Circle
            key={`${m.id}-rip`}
            center={m.coordinate}
            radius={radius}
            strokeColor={stroke}
            strokeWidth={1.5}
            fillColor={fill}
            zIndex={2}
          />
        );
      })}
      {themeName === "day"
        ? onScreen.map((m) => {
            const radius = GROVE_BUFFER_M[m.tier] * growth + 0.8;
            return (
              <Circle
                key={`${m.id}-rip-edge`}
                center={m.coordinate}
                radius={radius}
                strokeColor={`rgba(41,94,124,${0.7 * alpha})`}
                strokeWidth={0.8}
                fillColor="transparent"
                zIndex={1}
              />
            );
          })
        : null}
    </>
  );
});

const BeaconPin = memo(function BeaconPin({
  marker,
  theme,
  region,
  reduceMotion,
  pulsesCapped,
  boldSpheres,
  onSelect,
}: {
  marker: HomeMarker;
  theme: MapThemeName;
  region: Region;
  reduceMotion: boolean;
  pulsesCapped: boolean;
  boldSpheres: boolean;
  onSelect: (id: string) => void;
}) {
  const onScreen = isOnScreen(marker.coordinate, region);
  const kind: BeaconKind = marker.locked
    ? "locked"
    : marker.pulse === "none"
      ? "completed"
      : marker.pulse === "changed"
        ? "changed"
        : "pulse";
  const pulsing =
    onScreen && !reduceMotion && !pulsesCapped && (kind === "pulse" || kind === "changed");
  const pulseFrame = usePulseFrame(pulsing);
  const freeze = {
    reduceMotion,
    pulsesCapped: pulsesCapped && (kind === "pulse" || kind === "changed"),
  };
  const name = boldSpheres
    ? boldSphereImageName(
        marker.tier,
        theme,
        kind,
        boldSphereFrameIndex(pulseFrame, PULSE_FRAMES),
        freeze,
      )
    : beaconImageName(marker.tier, theme, kind, beaconFrameIndex(pulseFrame, PULSE_FRAMES), freeze);
  const image = boldSpheres ? boldSphereImages[name] : beaconImages[name];
  if (!image) return null;
  return (
    <Marker
      coordinate={marker.coordinate}
      anchor={boldSpheres ? { x: 0.5, y: 0.88 } : { x: 0.5, y: 0.92 }}
      image={image}
      opacity={1}
      tracksViewChanges={false}
      onPress={() => onSelect(marker.id)}
      accessibilityLabel={marker.label}
      zIndex={3}
    />
  );
});

function withAlpha(color: string, alpha: number): string {
  if (color.startsWith("rgba")) {
    return color.replace(/rgba\(([^)]+),\s*[\d.]+\)/, `rgba($1, ${alpha})`);
  }
  if (color.startsWith("rgb(")) {
    return color.replace("rgb(", "rgba(").replace(")", `, ${alpha})`);
  }
  const value = color.replace("#", "");
  const r = Number.parseInt(value.slice(0, 2), 16);
  const g = Number.parseInt(value.slice(2, 4), 16);
  const b = Number.parseInt(value.slice(4, 6), 16);
  return `rgba(${r},${g},${b},${alpha})`;
}

export const fallbackCamera = WORLD;

/** Recenter / fly: restore default pitch; caller supplies center and zoom. */
export function animateHomeCamera(
  map: MapView,
  center: { latitude: number; longitude: number },
  zoom = DEFAULT_MAP_ZOOM,
  heading = 0,
  durationMs = 250,
): void {
  map.animateCamera(
    cameraPitchOnly({
      latitude: center.latitude,
      longitude: center.longitude,
      zoom,
      pitch: DEFAULT_MAP_PITCH,
      heading,
    }),
    { duration: durationMs },
  );
}
