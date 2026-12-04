import { StyleSheet, Text, View } from "react-native";
import { brandFont } from "../ui/fonts";
import { surface } from "../ui/tokens";
import { DEEP_BLUE, MUTED } from "./geometry";
import type { TiesChipState } from "./state";

type Props = {
  chips: readonly TiesChipState[];
  chipHeight: number;
  dotSize: number;
};

export function TiesChips(props: Props) {
  if (props.chips.length === 0) return null;
  return (
    <View style={styles.wrap} accessibilityRole="summary" accessibilityLabel="Crosses paths with">
      <Text style={styles.heading} maxFontSizeMultiplier={1.4}>
        Crosses paths with
      </Text>
      <View style={styles.row}>
        {props.chips.map((chip) => (
          <View
            key={chip.characterId}
            style={[styles.chip, { height: props.chipHeight }]}
            accessibilityLabel={
              chip.met ? chip.name : `${chip.name}, not yet met`
            }
          >
            <View
              style={[
                styles.dot,
                {
                  width: props.dotSize,
                  height: props.dotSize,
                  borderRadius: props.dotSize / 2,
                  backgroundColor: chip.met
                    ? (chip.keyColor ?? MUTED)
                    : "transparent",
                  borderColor: chip.met ? "transparent" : MUTED,
                  borderStyle: chip.met ? "solid" : "dashed",
                  borderWidth: chip.met ? 0 : 1.25,
                },
              ]}
            >
              <Text
                style={[
                  styles.initial,
                  {
                    color: chip.met ? surface : MUTED,
                    fontSize: props.dotSize * 0.45,
                  },
                ]}
              >
                {chip.initial}
              </Text>
            </View>
            {chip.met ? (
              <Text style={styles.name} numberOfLines={1} maxFontSizeMultiplier={1.4}>
                {chip.name}
              </Text>
            ) : (
              <Text style={[styles.name, { color: MUTED }]} numberOfLines={1}>
                ?
              </Text>
            )}
          </View>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 4 },
  heading: {
    fontFamily: brandFont,
    fontSize: 11,
    color: MUTED,
    letterSpacing: 0.4,
  },
  row: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  chip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    maxWidth: "100%",
  },
  dot: {
    alignItems: "center",
    justifyContent: "center",
  },
  initial: {
    fontFamily: brandFont,
    fontWeight: "600",
  },
  name: {
    fontFamily: brandFont,
    fontSize: 13,
    color: DEEP_BLUE,
    maxWidth: 120,
  },
});
