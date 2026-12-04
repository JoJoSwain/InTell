import { memo } from "react";
import { Animated, Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";
import { strings } from "../ui/strings";
import { ink } from "../ui/tokens";

type Props = {
  top: number;
  chromeStyle: StyleProp<ViewStyle>;
  /** Degrees; updated via setValue — does not re-render HomeScreen. */
  rotation: Animated.Value;
  onPress: () => void;
};

/**
 * Compass-mode needle. Rotation is driven by an Animated.Value so easing
 * (~20 Hz) does not re-render the home screen.
 */
export const CompassNeedle = memo(function CompassNeedle({
  top,
  chromeStyle,
  rotation,
  onPress,
}: Props) {
  const rotate = rotation.interpolate({
    inputRange: [-720, 720],
    outputRange: ["-720deg", "720deg"],
  });
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={strings.compassNeedle}
      onPress={onPress}
      style={[styles.hit, { top }]}
    >
      <View style={[styles.glyph, chromeStyle]}>
        <Animated.Text style={[styles.arrow, { transform: [{ rotate }] }]}>
          ▲
        </Animated.Text>
      </View>
    </Pressable>
  );
});

const styles = StyleSheet.create({
  hit: {
    position: "absolute",
    right: 16,
    width: 44,
    height: 44,
    alignItems: "center",
    justifyContent: "center",
  },
  glyph: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: "center",
    justifyContent: "center",
  },
  arrow: {
    color: ink,
    fontSize: 18,
  },
});
