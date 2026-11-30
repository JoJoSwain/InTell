import { useEffect, useState } from "react";
import {
  Animated,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useRouter } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { dataLayer } from "../src/runtime/dataLayer";
import {
  brandIntroDurationMs,
  setWelcomeDone,
} from "../src/onboarding/firstRun";
import { brandFont } from "../src/ui/fonts";
import { useReduceMotion } from "../src/ui/reduceMotion";
import { strings } from "../src/ui/strings";
import { tokens } from "../src/ui/tokens";

type Phase = "brand" | "card1" | "card2";

/**
 * First-launch welcome (M5d). Interim until worksheet 6.3.
 * Card copy approved in chat (Jordan, 2026-11-29).
 */
export default function WelcomeScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const reduceMotion = useReduceMotion();
  const [phase, setPhase] = useState<Phase>("brand");
  const [opacity] = useState(() => new Animated.Value(0));
  const palette = tokens.day;

  useEffect(() => {
    if (phase !== "brand") return;
    opacity.setValue(0);
    const duration = brandIntroDurationMs(reduceMotion);
    const anim = Animated.sequence([
      Animated.timing(opacity, {
        toValue: 1,
        duration: Math.min(400, duration / 2),
        useNativeDriver: true,
      }),
      Animated.delay(Math.max(0, duration - 800)),
      Animated.timing(opacity, {
        toValue: 0,
        duration: Math.min(400, duration / 2),
        useNativeDriver: true,
      }),
    ]);
    anim.start(({ finished }) => {
      if (finished) setPhase("card1");
    });
    return () => anim.stop();
  }, [opacity, phase, reduceMotion]);

  async function finish(): Promise<void> {
    try {
      const { db } = await dataLayer();
      await setWelcomeDone(db);
    } catch {
      // Still leave welcome so the listener isn't stuck.
    }
    router.replace("/");
  }

  if (phase === "brand") {
    return (
      <View
        style={[
          styles.root,
          { backgroundColor: palette.bg, paddingTop: insets.top + 24 },
        ]}
      >
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={strings.welcomeSkip}
          onPress={() => setPhase("card1")}
          style={StyleSheet.absoluteFill}
        />
        <Animated.Text
          maxFontSizeMultiplier={2}
          style={[styles.brand, { color: palette.text, opacity }]}
        >
          {strings.welcomeBrand}
        </Animated.Text>
        <Text style={[styles.skipHint, { color: palette.textMuted }]}>
          {strings.welcomeSkip}
        </Text>
      </View>
    );
  }

  const card =
    phase === "card1" ? strings.welcomeCard1 : strings.welcomeCard2;

  return (
    <View
      style={[
        styles.root,
        {
          backgroundColor: palette.bg,
          paddingTop: insets.top + 48,
          paddingBottom: insets.bottom + 24,
        },
      ]}
    >
      <Text
        maxFontSizeMultiplier={2}
        style={[styles.card, { color: palette.text }]}
        accessibilityRole="header"
      >
        {card}
      </Text>
      <View style={styles.footer}>
        <Text style={[styles.progress, { color: palette.textMuted }]}>
          {phase === "card1" ? "1 / 2" : "2 / 2"}
        </Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={
            phase === "card1" ? strings.welcomeContinue : strings.welcomeDone
          }
          onPress={() => {
            if (phase === "card1") {
              setPhase("card2");
              return;
            }
            void finish();
          }}
          style={[styles.cta, { backgroundColor: palette.primary }]}
        >
          <Text style={[styles.ctaText, { color: palette.onPrimary }]}>
            {phase === "card1" ? strings.welcomeContinue : strings.welcomeDone}
          </Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    paddingHorizontal: 28,
    justifyContent: "center",
  },
  brand: {
    fontFamily: brandFont,
    fontSize: 36,
    textAlign: "center",
  },
  skipHint: {
    position: "absolute",
    bottom: 48,
    alignSelf: "center",
    fontSize: 14,
  },
  card: {
    fontFamily: brandFont,
    fontSize: 26,
    lineHeight: 36,
    textAlign: "center",
  },
  footer: {
    position: "absolute",
    left: 28,
    right: 28,
    bottom: 48,
    gap: 16,
    alignItems: "center",
  },
  progress: { fontSize: 14 },
  cta: {
    height: 52,
    borderRadius: 26,
    paddingHorizontal: 28,
    alignItems: "center",
    justifyContent: "center",
    alignSelf: "stretch",
  },
  ctaText: { fontFamily: brandFont, fontSize: 18 },
});
