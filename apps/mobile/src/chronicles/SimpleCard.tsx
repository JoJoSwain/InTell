import { useEffect } from "react";
import {
  Image,
  Pressable,
  StyleSheet,
  Text,
  View,
  type StyleProp,
  type ViewStyle,
} from "react-native";
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSequence,
  withTiming,
  cancelAnimation,
} from "react-native-reanimated";
import { BEIGE, DEEP_BLUE, GOLD, BRICK, INK, simpleCardMetrics } from "./geometry";
import { CardBack } from "./CardBack";
import type { SimpleCardState } from "./state";

export type SimpleCardProps = {
  width: number;
  state: SimpleCardState;
  gold?: boolean;
  name?: string;
  portraitUri?: string | null;
  groveKeyColor?: string | null;
  reduceMotion?: boolean;
  onPress?: () => void;
  style?: StyleProp<ViewStyle>;
  testID?: string;
};

/**
 * Simple Chronicles card (ADR 0011 §8). Exported for Lane B bubble (slice 2).
 */
export function SimpleCard(props: SimpleCardProps) {
  const m = simpleCardMetrics(props.width);
  const outlineColor = props.gold ? GOLD : DEEP_BLUE;
  const pulse = useSharedValue(1);
  const wiggle = useSharedValue(0);

  useEffect(() => {
    cancelAnimation(pulse);
    cancelAnimation(wiggle);
    if (props.state === "new" && !props.reduceMotion) {
      pulse.value = withRepeat(
        withSequence(
          withTiming(1.12, { duration: 500, easing: Easing.inOut(Easing.quad) }),
          withTiming(1, { duration: 500, easing: Easing.inOut(Easing.quad) }),
        ),
        -1,
        false,
      );
    } else {
      pulse.value = 1;
    }
    if (props.state === "notMetBubble" && !props.reduceMotion) {
      wiggle.value = withRepeat(
        withSequence(
          withTiming(1.2, { duration: 90 }),
          withTiming(-1.2, { duration: 90 }),
          withTiming(0, { duration: 90 }),
          withTiming(0, { duration: 630 }),
        ),
        -1,
        false,
      );
    } else {
      wiggle.value = 0;
    }
  }, [props.state, props.reduceMotion, pulse, wiggle]);

  const pulseStyle = useAnimatedStyle(() => ({
    transform: [{ scale: pulse.value }],
    opacity: 0.55 + (pulse.value - 1) * 2,
  }));

  const wiggleStyle = useAnimatedStyle(() => ({
    transform: [{ rotate: `${wiggle.value}deg` }],
  }));

  const tappable =
    props.state === "met" || props.state === "new" || props.state === "notMetBubble";
  const showName =
    props.state === "met" ||
    props.state === "new" ||
    props.state === "notMetBubble";

  const a11y =
    props.state === "met"
      ? props.name ?? "Character card"
      : props.state === "new"
        ? "New card, double-tap to turn over"
        : props.state === "notMetBubble"
          ? "Not met yet"
          : undefined;

  const front = (
    <View
      style={[
        styles.card,
        {
          width: m.width,
          height: m.height,
          borderRadius: m.radius,
          borderWidth: m.outline,
          borderColor: outlineColor,
          backgroundColor: BEIGE,
        },
      ]}
    >
      <View
        pointerEvents="none"
        style={[
          styles.offset,
          {
            top: m.offsetInset,
            left: m.offsetInset,
            right: m.offsetInset,
            bottom: m.offsetInset,
            borderRadius: Math.max(1.5, m.radius - m.offsetInset),
            borderWidth: m.offsetLine,
            borderColor: outlineColor,
          },
        ]}
      />
      <View
        style={[
          styles.art,
          {
            top: m.artInset,
            left: m.artInset,
            right: m.artInset,
            bottom: m.artInset + m.groveDot * 0.35,
            borderRadius: m.artRadius,
            borderColor: outlineColor,
          },
        ]}
      >
        {props.portraitUri ? (
          <Image
            source={{ uri: props.portraitUri }}
            style={StyleSheet.absoluteFill}
            accessibilityIgnoresInvertColors
          />
        ) : (
          <View style={[StyleSheet.absoluteFill, styles.artPlaceholder]} />
        )}
      </View>
      <View
        style={[
          styles.groveDot,
          {
            width: m.groveDot,
            height: m.groveDot,
            borderRadius: m.groveDot / 2,
            backgroundColor: props.groveKeyColor ?? DEEP_BLUE,
            borderColor: BEIGE,
            borderWidth: Math.max(2, m.groveDot * 0.08),
            right: m.offsetInset * 0.4,
            bottom: m.offsetInset * 0.4,
          },
        ]}
      />
    </View>
  );

  const back = (
    <CardBack
      width={m.width}
      height={m.height}
      radius={m.radius}
      outline={m.outline}
      offsetLine={m.offsetLine}
      offsetInset={m.offsetInset}
      gold={props.gold}
    >
      {props.state === "new" ? (
        <Animated.View
          style={[
            styles.newRing,
            {
              width: m.width * 0.5,
              height: m.width * 0.5,
              borderRadius: m.width * 0.25,
              borderColor: BRICK,
            },
            pulseStyle,
          ]}
        />
      ) : null}
      {props.state === "notMetBubble" ? (
        <View style={styles.silhouette}>
          <View
            style={[
              styles.silhouetteHead,
              {
                width: m.width * 0.28,
                height: m.width * 0.28,
                borderRadius: m.width * 0.14,
              },
            ]}
          />
          <View
            style={[
              styles.silhouetteBody,
              {
                width: m.width * 0.42,
                height: m.width * 0.28,
                borderTopLeftRadius: m.width * 0.21,
                borderTopRightRadius: m.width * 0.21,
              },
            ]}
          />
          <Text style={[styles.question, { fontSize: m.width * 0.22 }]}>?</Text>
        </View>
      ) : null}
    </CardBack>
  );

  const cardBody =
    props.state === "met" ? (
      front
    ) : (
      <Animated.View style={props.state === "notMetBubble" ? wiggleStyle : undefined}>
        {back}
      </Animated.View>
    );

  const nameLabel =
    props.state === "notMetBubble"
      ? "Not yet met"
      : props.state === "new"
        ? props.name
        : props.name;

  return (
    <View style={[styles.wrap, props.style]} testID={props.testID}>
      {tappable && props.onPress ? (
        <Pressable
          onPress={props.onPress}
          accessibilityRole="button"
          accessibilityLabel={a11y}
        >
          {cardBody}
        </Pressable>
      ) : (
        <View accessible={false}>{cardBody}</View>
      )}
      {showName ? (
        <Text
          style={styles.name}
          numberOfLines={1}
          maxFontSizeMultiplier={1.5}
          accessibilityElementsHidden={props.state === "notMetGrid"}
        >
          {nameLabel}
        </Text>
      ) : (
        <View style={styles.nameSpacer} />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { alignItems: "center" },
  card: {
    overflow: "hidden",
    shadowColor: "#142838",
    shadowOpacity: 0.22,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 6 },
    elevation: 4,
  },
  offset: { position: "absolute" },
  art: {
    position: "absolute",
    overflow: "hidden",
    borderWidth: 1,
    backgroundColor: "#E8DFD0",
  },
  artPlaceholder: { backgroundColor: "#D9CFBE" },
  groveDot: { position: "absolute" },
  newRing: {
    position: "absolute",
    borderWidth: 3,
  },
  silhouette: {
    alignItems: "center",
    justifyContent: "center",
    gap: 2,
  },
  silhouetteHead: { backgroundColor: "rgba(247,240,229,0.35)" },
  silhouetteBody: { backgroundColor: "rgba(247,240,229,0.35)", marginTop: -2 },
  question: {
    position: "absolute",
    color: BEIGE,
    fontWeight: "600",
  },
  name: {
    marginTop: 6,
    fontSize: 13,
    lineHeight: 16,
    fontWeight: "500",
    color: INK,
    textAlign: "center",
    maxWidth: "100%",
  },
  nameSpacer: { height: 22 },
});
