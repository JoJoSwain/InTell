import { Pressable, StyleSheet, Text, View } from "react-native";
import { brandFont } from "../ui/fonts";
import { strings } from "../ui/strings";
import { tokens, type MapThemeName } from "../ui/tokens";
import { requestLocationPermission } from "./requestLocationPermission";

type Props = {
  theme: MapThemeName;
  /** When true, copy explains a retry after a deny (still the same asker). */
  retry?: boolean;
  onResult: (result: "granted" | "denied") => void;
};

/**
 * Sole UI that asks for foreground location (M5d / R2b).
 * Used on first run and whenever permission is still undetermined / retryable.
 */
export function LocationExplainer(props: Props) {
  const palette = tokens[props.theme];
  return (
    <View
      style={[
        styles.card,
        {
          backgroundColor: palette.surface,
          borderColor: palette.border,
        },
      ]}
    >
      <Text maxFontSizeMultiplier={2} style={[styles.body, { color: palette.text }]}>
        {props.retry ? strings.locationRetry : strings.locationExplainer}
      </Text>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={
          props.retry ? strings.locationRetryAction : strings.locationContinue
        }
        onPress={() => {
          void requestLocationPermission().then(props.onResult);
        }}
      >
        <Text maxFontSizeMultiplier={2} style={[styles.action, { color: palette.primary }]}>
          {props.retry ? strings.locationRetryAction : strings.locationContinue}
        </Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    borderRadius: 16,
    borderWidth: 1,
    padding: 16,
    gap: 12,
  },
  body: { fontSize: 16, lineHeight: 22 },
  action: { fontFamily: brandFont, fontSize: 18 },
});
