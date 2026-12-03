import { StyleSheet, Text, View } from "react-native";
import { brandFont } from "../ui/fonts";
import { DEEP_BLUE } from "./geometry";

export type TypeLineVariant = "fauxBold" | "companionMock" | "noBold";

type Props = {
  role: string;
  groveName: string;
  fontSize: number;
  lineHeight?: number;
  variant: TypeLineVariant;
  /** Dev preview label under the line. */
  showVariantLabel?: boolean;
};

/**
 * Type line: uppercase, tracking. Questrial is single-weight — three variants
 * for Jordan to pick (ADR 0011 §3).
 */
export function TypeLine(props: Props) {
  const role = props.role.toUpperCase();
  const grove = props.groveName.toUpperCase();
  const size = props.fontSize;
  const lineHeight = props.lineHeight ?? size * (18 / 13);

  if (props.variant === "noBold") {
    return (
      <View>
        <View style={styles.row}>
          <Text
            style={[
              styles.base,
              {
                fontSize: size * (14 / 13),
                lineHeight: lineHeight * (18 / 17),
                letterSpacing: size * 0.14,
              },
            ]}
            numberOfLines={1}
            maxFontSizeMultiplier={1.4}
          >
            {role}
          </Text>
          <Text
            style={[
              styles.base,
              {
                fontSize: size * (14 / 13),
                lineHeight: lineHeight * (18 / 17),
                letterSpacing: size * 0.14,
                flexShrink: 1,
                textAlign: "right",
              },
            ]}
            numberOfLines={1}
            maxFontSizeMultiplier={1.4}
          >
            {grove}
          </Text>
        </View>
        {props.showVariantLabel ? (
          <Text style={styles.label}>C) no bold — Questrial 14/18 · 0.14em</Text>
        ) : null}
      </View>
    );
  }

  if (props.variant === "companionMock") {
    return (
      <View>
        <View style={styles.row}>
          <Text
            style={[
              styles.base,
              styles.systemBold,
              { fontSize: size, lineHeight, letterSpacing: size * 0.1 },
            ]}
            numberOfLines={1}
            maxFontSizeMultiplier={1.4}
          >
            {role}
          </Text>
          <Text
            style={[
              styles.base,
              styles.systemBold,
              {
                fontSize: size,
                lineHeight,
                letterSpacing: size * 0.1,
                flexShrink: 1,
                textAlign: "right",
              },
            ]}
            numberOfLines={1}
            maxFontSizeMultiplier={1.4}
          >
            {grove}
          </Text>
        </View>
        {props.showVariantLabel ? (
          <Text style={styles.label}>
            {"B) companion weight (mock: system bold, final font pending Jordan's OK)"}
          </Text>
        ) : null}
      </View>
    );
  }

  // A) faux-bold Questrial (default) — stacked shadows thicken the stroke.
  const fauxStyle = [
    styles.base,
    {
      fontSize: size,
      lineHeight,
      letterSpacing: size * 0.1,
      textShadowColor: DEEP_BLUE,
      textShadowOffset: { width: 0.35, height: 0 },
      textShadowRadius: 0.15,
    },
  ];
  return (
    <View>
      <View style={styles.row}>
        <View style={styles.fauxStack}>
          <Text style={[fauxStyle, styles.fauxUnder]} numberOfLines={1} maxFontSizeMultiplier={1.4}>
            {role}
          </Text>
          <Text style={fauxStyle} numberOfLines={1} maxFontSizeMultiplier={1.4}>
            {role}
          </Text>
        </View>
        <View style={[styles.fauxStack, { flexShrink: 1, alignItems: "flex-end" }]}>
          <Text
            style={[fauxStyle, styles.fauxUnder, { textAlign: "right" }]}
            numberOfLines={1}
            maxFontSizeMultiplier={1.4}
          >
            {grove}
          </Text>
          <Text style={[fauxStyle, { textAlign: "right" }]} numberOfLines={1} maxFontSizeMultiplier={1.4}>
            {grove}
          </Text>
        </View>
      </View>
      {props.showVariantLabel ? (
        <Text style={styles.label}>A) faux-bold Questrial (default)</Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "baseline",
    gap: 8,
  },
  base: {
    fontFamily: brandFont,
    color: DEEP_BLUE,
  },
  systemBold: {
    fontFamily: undefined,
    fontWeight: "700",
  },
  fauxStack: {
    position: "relative",
  },
  fauxUnder: {
    position: "absolute",
    left: 0.4,
    top: 0,
  },
  label: {
    marginTop: 4,
    fontSize: 10,
    lineHeight: 13,
    color: "#55636B",
  },
});
