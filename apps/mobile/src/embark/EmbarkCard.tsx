import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";
import type { EmbarkMode } from "@intell/shared";
import { brandFont } from "../ui/fonts";
import { strings } from "../ui/strings";
import { tokens, type MapThemeName } from "../ui/tokens";
import { formatEmbarkDistance, formatEmbarkDuration } from "./formatEmbarkDistance";
import type { EmbarkErrorKey } from "./embarkClient";
import type { EmbarkRouteView } from "./embarkStore";

const MODES: { mode: EmbarkMode; label: string }[] = [
  { mode: "walk", label: strings.embarkOnFoot },
  { mode: "bike", label: strings.embarkByBike },
  { mode: "transit", label: strings.embarkByTransit },
];

type Props = {
  theme: MapThemeName;
  groveName: string;
  straightDistanceM: number | null;
  pending: boolean;
  error: EmbarkErrorKey | null;
  route: EmbarkRouteView | null;
  locationDenied: boolean;
  locationUnknown: boolean;
  onPickMode: (mode: EmbarkMode) => void;
  onDismiss: () => void;
};

export function EmbarkCard(props: Props) {
  const palette = tokens[props.theme];
  const distanceLabel =
    props.straightDistanceM != null
      ? formatEmbarkDistance(props.straightDistanceM)
      : null;

  return (
    <View
      style={[
        styles.card,
        {
          backgroundColor: palette.surface,
          borderColor: palette.border,
        },
      ]}
      accessibilityViewIsModal
    >
      <View style={styles.header}>
        <Text
          maxFontSizeMultiplier={2}
          style={[styles.title, { color: palette.text }]}
          accessibilityRole="header"
        >
          {props.groveName}
        </Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={strings.embarkDismiss}
          onPress={props.onDismiss}
          hitSlop={8}
        >
          <Text style={{ color: palette.textMuted, fontSize: 16 }}>✕</Text>
        </Pressable>
      </View>
      {distanceLabel ? (
        <Text maxFontSizeMultiplier={2} style={[styles.meta, { color: palette.textMuted }]}>
          {distanceLabel}
        </Text>
      ) : null}

      {props.locationDenied ? (
        <Text maxFontSizeMultiplier={2} style={[styles.body, { color: palette.text }]}>
          {strings.embarkNeedLocation}
        </Text>
      ) : props.locationUnknown ? (
        <Text maxFontSizeMultiplier={2} style={[styles.body, { color: palette.text }]}>
          {strings.embarkAllowLocation}
        </Text>
      ) : props.pending ? (
        <View style={styles.pendingRow}>
          <ActivityIndicator color={palette.primary} />
          <Text maxFontSizeMultiplier={2} style={[styles.body, { color: palette.textMuted }]}>
            {strings.embarkFindingRoute}
          </Text>
        </View>
      ) : props.error ? (
        <Text maxFontSizeMultiplier={2} style={[styles.body, { color: palette.text }]}>
          {errorMessage(props.error)}
        </Text>
      ) : props.route ? (
        <RouteDetails route={props.route} theme={props.theme} />
      ) : (
        <View style={styles.modes}>
          {MODES.map((row) => (
            <Pressable
              key={row.mode}
              accessibilityRole="button"
              accessibilityLabel={row.label}
              onPress={() => props.onPickMode(row.mode)}
              style={[
                styles.modeBtn,
                { borderColor: palette.border, backgroundColor: palette.chip },
              ]}
            >
              <Text
                maxFontSizeMultiplier={2}
                style={[styles.modeText, { color: palette.text }]}
              >
                {row.label}
              </Text>
            </Pressable>
          ))}
        </View>
      )}
    </View>
  );
}

function RouteDetails({
  route,
  theme,
}: {
  route: EmbarkRouteView;
  theme: MapThemeName;
}) {
  const palette = tokens[theme];
  const showBeta = route.mode === "walk" || route.mode === "bike";
  return (
    <View style={{ gap: 8 }}>
      <Text maxFontSizeMultiplier={2} style={[styles.meta, { color: palette.text }]}>
        {modeLabel(route.mode)} · {formatEmbarkDistance(route.distanceM)} ·{" "}
        {formatEmbarkDuration(route.durationS)}
      </Text>
      {route.journeyPassage ? (
        <Text maxFontSizeMultiplier={2} style={[styles.body, { color: palette.text }]}>
          {route.journeyPassage}
        </Text>
      ) : null}
      {route.steps && route.steps.length > 0 ? (
        <View style={{ gap: 4 }}>
          {route.steps.map((step, i) => (
            <Text
              key={`${step.kind}-${i}`}
              maxFontSizeMultiplier={2}
              style={[styles.step, { color: palette.textMuted }]}
            >
              {step.kind === "walk"
                ? `${strings.embarkStepWalk} · ${formatEmbarkDistance(step.distanceM)}`
                : `${step.line.nameShort ?? step.line.name ?? strings.embarkStepTransit} · ${formatEmbarkDistance(step.distanceM)}`}
            </Text>
          ))}
        </View>
      ) : null}
      {route.warnings.map((w) => (
        <Text
          key={w}
          maxFontSizeMultiplier={2}
          style={[styles.note, { color: palette.textMuted }]}
        >
          {w}
        </Text>
      ))}
      {showBeta ? (
        <Text maxFontSizeMultiplier={2} style={[styles.note, { color: palette.textMuted }]}>
          {strings.embarkBetaNote}
        </Text>
      ) : null}
    </View>
  );
}

function modeLabel(mode: EmbarkMode): string {
  if (mode === "walk") return strings.embarkOnFoot;
  if (mode === "bike") return strings.embarkByBike;
  return strings.embarkByTransit;
}

function errorMessage(key: EmbarkErrorKey): string {
  switch (key) {
    case "rateLimited":
      return strings.embarkErrorRateLimited;
    case "tooFar":
      return strings.embarkErrorTooFar;
    case "noRoute":
    case "noOpening":
      return strings.embarkErrorNoRoute;
    case "unregistered":
      return strings.embarkErrorUnavailable;
    case "driveRejected":
      return strings.embarkErrorNoRoute;
    case "network":
      return strings.embarkErrorNetwork;
    case "invalid":
    case "unavailable":
      return strings.embarkErrorUnavailable;
  }
}

const styles = StyleSheet.create({
  card: {
    borderRadius: 16,
    borderWidth: 1,
    padding: 16,
    gap: 10,
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
  },
  title: { fontFamily: brandFont, fontSize: 20, flex: 1 },
  meta: { fontFamily: brandFont, fontSize: 16 },
  body: { fontSize: 16, lineHeight: 22 },
  note: { fontSize: 13, lineHeight: 18 },
  step: { fontSize: 14, lineHeight: 20 },
  modes: { gap: 8 },
  modeBtn: {
    height: 48,
    borderRadius: 24,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 16,
  },
  modeText: { fontFamily: brandFont, fontSize: 17 },
  pendingRow: { flexDirection: "row", alignItems: "center", gap: 12 },
});
