import { StyleSheet, View } from "react-native";
import Animated, {
  SensorType,
  useAnimatedSensor,
  useAnimatedStyle,
} from "react-native-reanimated";

type Props = {
  active: boolean;
  reduceMotion: boolean;
  borderRadius: number;
};

/**
 * Iridescent band on the full card only. Reanimated sensor; clamped travel;
 * still at centre with Reduce Motion; paused when not visible (long interval).
 */
export function Sheen(props: Props) {
  const sensor = useAnimatedSensor(SensorType.ROTATION, {
    interval: props.active && !props.reduceMotion ? 48 : 100_000,
  });

  const band = useAnimatedStyle(() => {
    if (!props.active || props.reduceMotion) {
      return { left: "22%", top: "10%" };
    }
    const pitch = sensor.sensor.value.pitch ?? 0;
    const roll = sensor.sensor.value.roll ?? 0;
    // Light clamp so the band glides within the card rather than jittering off-frame.
    const nx = Math.min(0.92, Math.max(0.08, 0.5 + roll * 0.45));
    const ny = Math.min(0.88, Math.max(0.08, 0.5 + pitch * 0.35));
    return {
      left: `${nx * 100 - 28}%`,
      top: `${ny * 100 - 40}%`,
    };
  });

  return (
    <View pointerEvents="none" style={[styles.wrap, { borderRadius: props.borderRadius }]}>
      <Animated.View style={[styles.band, band]} />
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    ...StyleSheet.absoluteFill,
    overflow: "hidden",
  },
  band: {
    position: "absolute",
    width: "56%",
    height: "80%",
    borderRadius: 80,
    backgroundColor: "rgba(180, 220, 255, 0.22)",
    opacity: 0.55,
    transform: [{ rotate: "-28deg" }],
  },
});
