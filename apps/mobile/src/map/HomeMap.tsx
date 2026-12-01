import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Platform, StyleSheet } from "react-native";
import MapView, {
  Circle,
  Marker,
  Overlay,
  Polygon,
  Polyline,
  PROVIDER_GOOGLE,
  type Region,
} from "react-native-maps";
import { closeRing, type MapPoint } from "./groves";
import type { HomeCrossLink, HomeGrove, HomeLink, HomeMarker } from "./homeModel";
import {
  MAX_PULSING_ON_SCREEN,
  PULSE_FRAMES,
  markerImageName,
  outlineOpacity,
} from "./markerArt";
import { markerImages } from "./markerImages";
import {
  BEACON_MAX_FRAMES,
  beaconFrameIndex,
  beaconImageName,
  poolBreathOpacity,
  type BeaconKind,
} from "./beaconArt";
import { beaconImages, poolFeatherImage, rippleImages } from "./beaconImages";
import { isOnScreen } from "./markers";
import { usePulseFrame } from "./usePulseFrame";
import { dashPattern, linkCoordinates, metersPerPoint, zoomFromLatitudeDelta } from "./web";
import dayStyle from "./styles/day.json";
import nightStyle from "./styles/night.json";
import legacyDayStyle from "./styles/legacyDay.json";
import legacyNightStyle from "./styles/legacyNight.json";
import { tokens, type MapThemeName } from "../ui/tokens";
import {
  dropPctFromIntervals,
  MAP_SPIKE,
  RIPPLE_RADIUS_M,
  type SpikeState,
} from "./spike/spikeConfig";

type CameraTarget = { latitude: number; longitude: number; latitudeDelta: number; longitudeDelta: number };

type Props = {
  theme: MapThemeName;
  groves: HomeGrove[];
  markers: HomeMarker[];
  links: HomeLink[];
  crossLinks: HomeCrossLink[];
  showUser: boolean;
  reduceMotion: boolean;
  initialTarget: CameraTarget;
  /** Embark route overview (decoded polyline). */
  routeCoordinates?: { latitude: number; longitude: number }[];
  onReady: (map: MapView) => void;
  onSelectMarker: (id: string) => void;
  onPressMap: () => void;
  onUserMoved: (away: boolean) => void;
  onUserLocation: (point: { latitude: number; longitude: number }) => void;
  user: { latitude: number; longitude: number } | null;
  /** M5f spike toggles — only consulted when MAP_SPIKE. */
  spike?: SpikeState;
  onSpikeTiming?: (timing: {
    avgMs: number;
    maxMs: number;
    dropPct: number;
    pulsing: number;
  }) => void;
};

const WORLD: CameraTarget = { latitude: 20, longitude: 0, latitudeDelta: 80, longitudeDelta: 80 };

type DrawnLink = {
  id: string;
  coordinates: MapPoint[];
  color: string;
  weight: number;
  dash: [number, number];
};

export function HomeMap(props: Props) {
  const {
    theme: themeName,
    groves,
    markers,
    links,
    crossLinks,
    showUser,
    reduceMotion,
    initialTarget,
    onReady,
    onSelectMarker,
    onPressMap,
    onUserMoved,
    onUserLocation,
    user,
    routeCoordinates = [],
    spike,
    onSpikeTiming,
  } = props;
  const mapRef = useRef<MapView>(null);
  const [region, setRegion] = useState<Region>(initialTarget);
  const markerPressed = useRef(false);
  const spiked = useRef(false);
  const lastUserEmit = useRef(0);
  const theme = tokens[themeName];
  const spikeOn = MAP_SPIKE && !!spike;
  const pitch = spikeOn ? spike.pitch : 0;
  const showBuildings = spikeOn ? spike.showBuildings : false;
  const brandStyle = !spikeOn || spike.brandStyle;
  const hideStoryWeb = spikeOn ? spike.hideStoryWeb : false;
  const useBeacons = spikeOn ? spike.useBeacons : false;
  const rippleMode = spikeOn ? spike.rippleMode : "off";
  const poolMode = spikeOn ? spike.poolMode : "off";
  const beaconFrames = spikeOn ? spike.beaconFrames : BEACON_MAX_FRAMES;

  const selectMarker = useCallback(
    (id: string) => {
      markerPressed.current = true;
      onSelectMarker(id);
    },
    [onSelectMarker],
  );

  const zoom = zoomFromLatitudeDelta(region.latitudeDelta);
  const meters = metersPerPoint(region.latitude, zoom);
  const platform = Platform.OS === "ios" ? "ios" : "android";
  const outlineDash = useMemo(() => dashPattern([8, 5], meters, platform), [meters, platform]);
  const webDash = useMemo(() => dashPattern([4, 3], meters, platform), [meters, platform]);

  const mapStyle = useMemo(() => {
    if (!brandStyle) {
      return themeName === "night" ? legacyNightStyle : legacyDayStyle;
    }
    return themeName === "night" ? nightStyle : dayStyle;
  }, [brandStyle, themeName]);

  const outlineRings = useMemo(
    () =>
      groves.flatMap((grove) =>
        grove.pieces.flatMap((piece, index) =>
          [piece.outer, ...piece.holes].map((ring, ringIndex) => ({
            key: `${grove.id}-line-${index}-${ringIndex}`,
            coordinates: closeRing(ring),
          })),
        ),
      ),
    [groves],
  );

  const drawnLinks = useMemo(() => {
    if (hideStoryWeb) return [] as DrawnLink[];
    const rows: DrawnLink[] = [];
    for (const link of links) {
      const trimmed = linkCoordinates(link.a, link.b, link.tierA, link.tierB, meters);
      if (!trimmed) continue;
      rows.push({
        id: link.id,
        coordinates: [
          { latitude: trimmed[0].lat, longitude: trimmed[0].lng },
          { latitude: trimmed[1].lat, longitude: trimmed[1].lng },
        ],
        color: withAlpha(theme.web, link.strength),
        weight: link.weight,
        dash: webDash,
      });
    }
    for (const link of crossLinks) {
      rows.push({
        id: link.id,
        coordinates: [
          { latitude: link.from.lat, longitude: link.from.lng },
          { latitude: link.tip.lat, longitude: link.tip.lng },
        ],
        color: withAlpha(theme.web, link.strength),
        weight: 1.5,
        dash: webDash,
      });
    }
    return rows;
  }, [crossLinks, hideStoryWeb, links, meters, theme.web, webDash]);

  const chevrons = useMemo(() => {
    if (hideStoryWeb) return [];
    return crossLinks.map((link) => ({
      id: `${link.id}-chevron`,
      coordinates: chevronPoints(link.from, link.tip, 8 * meters),
      color: withAlpha(theme.web, link.strength),
    }));
  }, [crossLinks, hideStoryWeb, meters, theme.web]);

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

  // Dev one-shot log (unchanged) + spike rolling HUD timing.
  useEffect(() => {
    if (reduceMotion) return;
    if (!__DEV__ && !spikeOn) return;
    spiked.current = false;
    const samples: number[] = [];
    let last = Date.now();
    const id = setInterval(() => {
      const now = Date.now();
      samples.push(now - last);
      last = now;
      if (spikeOn && onSpikeTiming && samples.length >= 12) {
        const window = samples.slice(-48);
        const stats = dropPctFromIntervals(window);
        onSpikeTiming({ ...stats, pulsing: pulsingOnScreen });
      }
      if (!__DEV__ || spiked.current) return;
      if (samples.length < 40) return;
      spiked.current = true;
      const average = samples.reduce((sum, value) => sum + value, 0) / samples.length;
      const worst = Math.max(...samples);
      const expected = 1000 / PULSE_FRAMES;
      console.info(
        `marker-spike device=Pixel_11 frames=${PULSE_FRAMES} tickAvgMs=${average.toFixed(1)} tickMaxMs=${worst.toFixed(1)} expectedMs=${expected.toFixed(1)} pulsingOnScreen=${pulsingOnScreen} capped=${String(pulsesCapped)}`,
      );
    }, 1000 / PULSE_FRAMES);
    return () => clearInterval(id);
  }, [onSpikeTiming, pulsingOnScreen, pulsesCapped, reduceMotion, spikeOn]);

  useEffect(() => {
    if (!spikeOn || !mapRef.current) return;
    mapRef.current.animateCamera(
      {
        center: {
          latitude: region.latitude,
          longitude: region.longitude,
        },
        pitch,
        heading: 0,
        zoom: Math.max(15, zoomFromLatitudeDelta(region.latitudeDelta)),
      },
      { duration: 250 },
    );
    // Pitch-only updates; avoid chasing every pan.
    // eslint-disable-next-line react-hooks/exhaustive-deps -- intentional pitch trigger
  }, [pitch, spikeOn]);

  const poolBase = themeName === "night" ? "#5C97B8" : "#F7F0E5";
  const showOutline = !spikeOn || poolMode === "off";
  const showPool = spikeOn && poolMode !== "off";

  return (
    <MapView
      ref={mapRef}
      key="home-map"
      provider={PROVIDER_GOOGLE}
      style={StyleSheet.absoluteFill}
      customMapStyle={mapStyle}
      initialRegion={initialTarget ?? WORLD}
      showsUserLocation={showUser}
      showsMyLocationButton={false}
      showsBuildings={showBuildings}
      toolbarEnabled={false}
      showsCompass={false}
      zoomControlEnabled={false}
      rotateEnabled={false}
      pitchEnabled={false}
      onMapReady={() => {
        if (mapRef.current) {
          onReady(mapRef.current);
          if (spikeOn) {
            mapRef.current.setCamera({
              center: {
                latitude: initialTarget.latitude,
                longitude: initialTarget.longitude,
              },
              pitch,
              heading: 0,
              zoom: 17,
            });
          }
        }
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
      onRegionChangeComplete={(next) => {
        setRegion(next);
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
      {showPool ? (
        <PoolLayer
          groves={groves}
          themeName={themeName}
          mode={poolMode}
          reduceMotion={reduceMotion}
          poolBase={poolBase}
        />
      ) : (
        groves.flatMap((grove) =>
          grove.pieces.map((piece, index) => (
            <Polygon
              key={`${grove.id}-fill-${themeName}-${index}`}
              coordinates={piece.outer}
              holes={piece.holes}
              fillColor={theme.groveFill}
              strokeWidth={0}
              strokeColor={theme.groveFill}
              tappable={false}
            />
          )),
        )
      )}
      {drawnLinks.map((link) => (
        <Polyline
          key={link.id}
          coordinates={link.coordinates}
          strokeColor={link.color}
          strokeWidth={link.weight}
          lineDashPattern={link.dash}
          lineCap="butt"
          zIndex={1}
        />
      ))}
      {chevrons.map((chevron) => (
        <Polyline
          key={chevron.id}
          coordinates={chevron.coordinates}
          strokeColor={chevron.color}
          strokeWidth={1.5}
          lineCap="butt"
          lineJoin="miter"
          zIndex={1}
        />
      ))}
      {showOutline ? (
        <OutlineLayer
          rings={outlineRings}
          color={theme.outline}
          dash={outlineDash}
          reduceMotion={reduceMotion}
        />
      ) : null}
      {rippleMode !== "off" ? (
        <RippleLayer
          markers={markers}
          region={region}
          mode={rippleMode}
          reduceMotion={reduceMotion}
          pulsesCapped={pulsesCapped}
          themeName={themeName}
        />
      ) : null}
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
      {markers.map((marker) =>
        useBeacons ? (
          <BeaconPin
            key={marker.id}
            marker={marker}
            theme={themeName}
            region={region}
            reduceMotion={reduceMotion}
            pulsesCapped={pulsesCapped}
            beaconFrames={beaconFrames}
            onSelect={selectMarker}
          />
        ) : (
          <Pin
            key={marker.id}
            marker={marker}
            theme={themeName}
            region={region}
            reduceMotion={reduceMotion}
            pulsesCapped={pulsesCapped}
            onSelect={selectMarker}
          />
        ),
      )}
    </MapView>
  );
}

const OutlineLayer = memo(function OutlineLayer({
  rings,
  color,
  dash,
  reduceMotion,
}: {
  rings: { key: string; coordinates: MapPoint[] }[];
  color: string;
  dash: [number, number];
  reduceMotion: boolean;
}) {
  const frame = usePulseFrame(rings.length > 0 && !reduceMotion);
  const opacity = outlineOpacity(frame, reduceMotion);
  const stroke = withAlpha(color, opacity);
  return (
    <>
      {rings.map((ring) => (
        <Polyline
          key={ring.key}
          coordinates={ring.coordinates}
          strokeColor={stroke}
          strokeWidth={2.25}
          lineDashPattern={dash}
          lineCap="butt"
          lineJoin="miter"
          zIndex={2}
        />
      ))}
    </>
  );
});

const PoolLayer = memo(function PoolLayer({
  groves,
  themeName,
  mode,
  reduceMotion,
  poolBase,
}: {
  groves: HomeGrove[];
  themeName: MapThemeName;
  mode: SpikeState["poolMode"];
  reduceMotion: boolean;
  poolBase: string;
}) {
  const frame = usePulseFrame(!reduceMotion && mode !== "off");
  const breath = poolBreathOpacity(frame, PULSE_FRAMES, reduceMotion);
  const fill = withAlpha(poolBase, breath);

  if (mode === "overlay") {
    return (
      <>
        {groves.map((grove) => {
          const c = grove.centroid;
          if (!c) return null;
          const pad = 0.004;
          return (
            <Overlay
              key={`${grove.id}-pool-overlay`}
              image={poolFeatherImage}
              bounds={[
                [c.latitude + pad, c.longitude - pad],
                [c.latitude - pad, c.longitude + pad],
              ]}
              opacity={breath}
              tappable={false}
            />
          );
        })}
      </>
    );
  }

  return (
    <>
      {groves.flatMap((grove) =>
        grove.pieces.flatMap((piece, index) => {
          const layers =
            mode === "stacked"
              ? [
                  { scale: 1.04, alpha: breath * 0.25 },
                  { scale: 1.02, alpha: breath * 0.4 },
                  { scale: 1, alpha: breath },
                ]
              : [{ scale: 1, alpha: breath }];
          return layers.map((layer, layerIndex) => (
            <Polygon
              key={`${grove.id}-pool-${themeName}-${index}-${layerIndex}`}
              coordinates={scaleRing(piece.outer, layer.scale)}
              holes={piece.holes.map((h) => scaleRing(h, layer.scale))}
              fillColor={withAlpha(poolBase, layer.alpha)}
              strokeWidth={0}
              strokeColor={fill}
              tappable={false}
              zIndex={0}
            />
          ));
        }),
      )}
    </>
  );
});

const RippleLayer = memo(function RippleLayer({
  markers,
  region,
  mode,
  reduceMotion,
  pulsesCapped,
  themeName,
}: {
  markers: HomeMarker[];
  region: Region;
  mode: "circle" | "overlay";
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
          const radius = RIPPLE_RADIUS_M[m.tier];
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

  if (mode === "overlay") {
    const img = rippleImages[frame % 8];
    if (!img) return null;
    return (
      <>
        {onScreen.map((m) => {
          const radiusM = RIPPLE_RADIUS_M[m.tier] * growth;
          const dLat = radiusM / 111_320;
          const dLng = radiusM / (111_320 * Math.cos((m.coordinate.latitude * Math.PI) / 180));
          return (
            <Overlay
              key={`${m.id}-rip-ov`}
              image={img}
              bounds={[
                [m.coordinate.latitude + dLat, m.coordinate.longitude - dLng],
                [m.coordinate.latitude - dLat, m.coordinate.longitude + dLng],
              ]}
              opacity={alpha}
              tappable={false}
            />
          );
        })}
      </>
    );
  }

  return (
    <>
      {onScreen.map((m) => {
        const radius = RIPPLE_RADIUS_M[m.tier] * growth;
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
    </>
  );
});

const Pin = memo(function Pin({
  marker,
  theme,
  region,
  reduceMotion,
  pulsesCapped,
  onSelect,
}: {
  marker: HomeMarker;
  theme: MapThemeName;
  region: Region;
  reduceMotion: boolean;
  pulsesCapped: boolean;
  onSelect: (id: string) => void;
}) {
  const onScreen = isOnScreen(marker.coordinate, region);
  const pulsing =
    onScreen && !reduceMotion && !pulsesCapped && !marker.locked && marker.pulse !== "none";
  const frame = usePulseFrame(pulsing);
  const name = markerImageName(marker.tier, theme, marker.pulse, frame, {
    reduceMotion,
    locked: marker.locked,
    pulsesCapped: pulsesCapped && marker.pulse !== "none" && !marker.locked,
  });
  const image = markerImages[name];
  if (!image) return null;
  return (
    <Marker
      coordinate={marker.coordinate}
      anchor={{ x: 0.5, y: 0.5 }}
      image={image}
      opacity={1}
      tracksViewChanges={false}
      onPress={() => onSelect(marker.id)}
      accessibilityLabel={marker.label}
      zIndex={3}
    />
  );
});

const BeaconPin = memo(function BeaconPin({
  marker,
  theme,
  region,
  reduceMotion,
  pulsesCapped,
  beaconFrames,
  onSelect,
}: {
  marker: HomeMarker;
  theme: MapThemeName;
  region: Region;
  reduceMotion: boolean;
  pulsesCapped: boolean;
  beaconFrames: number;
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
    onScreen &&
    !reduceMotion &&
    !pulsesCapped &&
    (kind === "pulse" || kind === "changed");
  const pulseFrame = usePulseFrame(pulsing);
  const frame = beaconFrameIndex(pulseFrame, PULSE_FRAMES, beaconFrames);
  // Remap onto the 12-frame asset set when using fewer frames.
  const assetFrame =
    beaconFrames >= BEACON_MAX_FRAMES
      ? frame
      : Math.round((frame / Math.max(1, beaconFrames - 1)) * (BEACON_MAX_FRAMES - 1));
  const name = beaconImageName(marker.tier, theme, kind, assetFrame, {
    reduceMotion,
    pulsesCapped: pulsesCapped && (kind === "pulse" || kind === "changed"),
    beaconFrames: BEACON_MAX_FRAMES,
  });
  const image = beaconImages[name];
  if (!image) return null;
  return (
    <Marker
      coordinate={marker.coordinate}
      anchor={{ x: 0.5, y: 0.92 }}
      image={image}
      opacity={1}
      tracksViewChanges={false}
      onPress={() => onSelect(marker.id)}
      accessibilityLabel={marker.label}
      zIndex={3}
    />
  );
});

function scaleRing(ring: MapPoint[], scale: number): MapPoint[] {
  if (ring.length === 0 || scale === 1) return ring;
  let lat = 0;
  let lng = 0;
  for (const p of ring) {
    lat += p.latitude;
    lng += p.longitude;
  }
  lat /= ring.length;
  lng /= ring.length;
  return ring.map((p) => ({
    latitude: lat + (p.latitude - lat) * scale,
    longitude: lng + (p.longitude - lng) * scale,
  }));
}

function chevronPoints(
  from: { lat: number; lng: number },
  tip: { lat: number; lng: number },
  widthM: number,
): MapPoint[] {
  const dx = tip.lng - from.lng;
  const dy = tip.lat - from.lat;
  const length = Math.hypot(dx, dy) || 1;
  const ux = dx / length;
  const uy = dy / length;
  const metersLat = 111_320;
  const metersLng = 111_320 * Math.cos((tip.lat * Math.PI) / 180);
  const backLat = tip.lat - (uy * widthM) / metersLat;
  const backLng = tip.lng - (ux * widthM) / metersLng;
  const px = -uy;
  const py = ux;
  const half = widthM / 2;
  return [
    {
      latitude: backLat + (py * half) / metersLat,
      longitude: backLng + (px * half) / metersLng,
    },
    { latitude: tip.lat, longitude: tip.lng },
    {
      latitude: backLat - (py * half) / metersLat,
      longitude: backLng - (px * half) / metersLng,
    },
  ];
}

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
