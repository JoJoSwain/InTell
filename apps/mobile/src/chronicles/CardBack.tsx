import type { ReactNode } from "react";
import { StyleSheet, Text, View } from "react-native";
import { brandFont } from "../ui/fonts";
import { BEIGE, DEEP_BLUE } from "./geometry";

type Props = {
  width: number;
  height: number;
  radius: number;
  outline: number;
  offsetLine: number;
  offsetInset: number;
  /** Gold outline after ending (ADR 0011 §5). */
  gold?: boolean;
  /** Full-size back also shows CHRONICLES. */
  fullSize?: boolean;
  children?: ReactNode;
};

/**
 * Card back: Deep blue, white inner line at 75%, ring motif;
 * "InTell" when width ≥ 100; full-size adds "CHRONICLES".
 */
export function CardBack(props: Props) {
  const outlineColor = props.gold ? "#B98A2E" : BEIGE;
  const showWordmark = props.width >= 100;
  const ringSize = props.width * 0.42;
  return (
    <View
      style={[
        styles.root,
        {
          width: props.width,
          height: props.height,
          borderRadius: props.radius,
          borderWidth: props.outline,
          borderColor: outlineColor,
          backgroundColor: DEEP_BLUE,
        },
      ]}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      <View
        pointerEvents="none"
        style={[
          styles.offset,
          {
            top: props.offsetInset,
            left: props.offsetInset,
            right: props.offsetInset,
            bottom: props.offsetInset,
            borderRadius: Math.max(1.5, props.radius - props.offsetInset),
            borderWidth: props.offsetLine,
            borderColor: "rgba(255,255,255,0.75)",
          },
        ]}
      />
      <View
        pointerEvents="none"
        style={[
          styles.ring,
          {
            width: ringSize,
            height: ringSize,
            borderRadius: ringSize / 2,
            borderColor: "rgba(255,255,255,0.35)",
          },
        ]}
      />
      {showWordmark ? (
        <View style={styles.wordmark}>
          <Text style={styles.intell} maxFontSizeMultiplier={1.3}>
            InTell
          </Text>
          {props.fullSize ? (
            <Text style={styles.chronicles} maxFontSizeMultiplier={1.3}>
              CHRONICLES
            </Text>
          ) : null}
        </View>
      ) : null}
      {props.children}
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    overflow: "hidden",
    alignItems: "center",
    justifyContent: "center",
  },
  offset: {
    position: "absolute",
  },
  ring: {
    position: "absolute",
    borderWidth: 1.5,
  },
  wordmark: {
    alignItems: "center",
    gap: 4,
  },
  intell: {
    fontFamily: brandFont,
    fontSize: 18,
    color: BEIGE,
    letterSpacing: 1,
  },
  chronicles: {
    fontFamily: brandFont,
    fontSize: 11,
    color: "rgba(247,240,229,0.85)",
    letterSpacing: 2.2,
  },
});
