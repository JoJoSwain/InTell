/**
 * §3.3 horizon haze — stacked Views (no expo-linear-gradient).
 * Day: #EEF4F6 → clear by 230 pt. Night: #143547. pointerEvents none.
 */
import { StyleSheet, View } from "react-native";
import type { MapThemeName } from "../ui/tokens";

export const HAZE_HEIGHT_PT = 230;

const STOPS = [
  { at: 0, alpha: 1 },
  { at: 0.45, alpha: 0.85 },
  { at: 1, alpha: 0 },
] as const;

function hexRgb(hex: string): { r: number; g: number; b: number } {
  const v = hex.replace("#", "");
  return {
    r: Number.parseInt(v.slice(0, 2), 16),
    g: Number.parseInt(v.slice(2, 4), 16),
    b: Number.parseInt(v.slice(4, 6), 16),
  };
}

export function HorizonHaze({ theme }: { theme: MapThemeName }) {
  const hex = theme === "night" ? "#143547" : "#EEF4F6";
  const { r, g, b } = hexRgb(hex);
  return (
    <View
      pointerEvents="none"
      style={styles.wrap}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      {STOPS.slice(0, -1).map((stop, i) => {
        const next = STOPS[i + 1]!;
        const top = stop.at * HAZE_HEIGHT_PT;
        const height = (next.at - stop.at) * HAZE_HEIGHT_PT;
        const alpha = (stop.alpha + next.alpha) / 2;
        return (
          <View
            key={stop.at}
            style={{
              position: "absolute",
              left: 0,
              right: 0,
              top,
              height,
              backgroundColor: `rgba(${r},${g},${b},${alpha})`,
            }}
          />
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    height: HAZE_HEIGHT_PT,
    zIndex: 5,
  },
});
