import { Pressable, StyleSheet, Text, View } from "react-native";
import type { EmbarkMode } from "@intell/shared";
import { brandFont } from "../ui/fonts";
import { strings } from "../ui/strings";
import { tokens, type MapThemeName } from "../ui/tokens";
import { formatEmbarkDistance, formatEmbarkDuration } from "./formatEmbarkDistance";

type Props = {
  theme: MapThemeName;
  mode: EmbarkMode;
  distanceM: number;
  durationS: number;
  onRefresh: () => void;
  onExpand: () => void;
  onDismiss: () => void;
};

export function EmbarkRouteBar(props: Props) {
  const palette = tokens[props.theme];
  const mode =
    props.mode === "walk"
      ? strings.embarkOnFoot
      : props.mode === "bike"
        ? strings.embarkByBike
        : strings.embarkByTransit;

  return (
    <View
      style={[
        styles.bar,
        {
          backgroundColor: palette.surface,
          borderColor: palette.border,
        },
      ]}
    >
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${mode}, ${formatEmbarkDistance(props.distanceM)}, ${formatEmbarkDuration(props.durationS)}. ${strings.embarkShowDetails}`}
        onPress={props.onExpand}
        style={styles.summary}
      >
        <Text
          maxFontSizeMultiplier={2}
          numberOfLines={1}
          style={[styles.text, { color: palette.text }]}
        >
          {mode} · {formatEmbarkDistance(props.distanceM)} ·{" "}
          {formatEmbarkDuration(props.durationS)}
        </Text>
      </Pressable>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={strings.embarkRefresh}
        onPress={props.onRefresh}
        style={styles.action}
      >
        <Text maxFontSizeMultiplier={2} style={[styles.actionText, { color: palette.primary }]}>
          {strings.embarkRefresh}
        </Text>
      </Pressable>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={strings.embarkDismiss}
        onPress={props.onDismiss}
        style={styles.action}
      >
        <Text style={{ color: palette.textMuted, fontSize: 16 }}>✕</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: "row",
    alignItems: "center",
    borderRadius: 24,
    borderWidth: 1,
    paddingVertical: 10,
    paddingHorizontal: 14,
    gap: 8,
    minHeight: 48,
  },
  summary: { flex: 1 },
  text: { fontFamily: brandFont, fontSize: 15 },
  action: { paddingHorizontal: 6, paddingVertical: 4 },
  actionText: { fontFamily: brandFont, fontSize: 15 },
});
