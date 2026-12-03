import type { ReactNode } from "react";
import { Image, Pressable, StyleSheet, View } from "react-native";
import { useRouter } from "expo-router";
import type { LookLabState } from "../ui/lookLab";
import {
  isIconNav,
  isReplaceplaceLogo,
  lookLabEnabled,
  showGroveChip,
} from "../ui/lookLab";
import { strings } from "../ui/strings";
import { tokens, type MapThemeName } from "../ui/tokens";

const replaceplaceLogo = require("../../assets/brand/replaceplace-logo.png");

/** Shared white chrome (matches Settings / chips). */
export function chromeStyle(_theme: MapThemeName) {
  return {
    backgroundColor: "#FFFFFF",
    borderWidth: 0,
    shadowColor: "#163447",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.18,
    shadowRadius: 6,
    elevation: 3,
  };
}

export function LookLabLogo({
  lab,
  theme,
  top,
}: {
  lab: LookLabState;
  theme: MapThemeName;
  top: number;
}) {
  if (lookLabEnabled() && isReplaceplaceLogo(lab)) {
    return (
      <Image
        source={replaceplaceLogo}
        accessibilityLabel={strings.welcomeBrand}
        style={[styles.logo, { top }]}
        resizeMode="contain"
        testID="look-lab-logo-replaceplace"
      />
    );
  }
  if (__DEV__) {
    return null; // HomeScreen draws the typed "dev" mark when lab logo is intell.
  }
  return <View style={[styles.logoSpacer, { top }]} testID="look-lab-logo-default" />;
}

export function shouldRenderDevWordmark(lab: LookLabState): boolean {
  // Typed "dev" mark stays Metro-only; walk APKs never show it.
  return __DEV__ && lookLabEnabled() && !isReplaceplaceLogo(lab);
}

export function GroveChipGate({
  lab,
  inside,
  children,
}: {
  lab: LookLabState;
  inside: boolean;
  children: ReactNode;
}) {
  if (!showGroveChip(lab, inside)) return null;
  return <>{children}</>;
}

function ChroniclesIcon({ color }: { color: string }) {
  return (
    <View style={styles.iconBox} testID="look-lab-icon-chronicles">
      <View style={[styles.cardBack, { borderColor: color }]} />
      <View style={[styles.cardFront, { borderColor: color }]} />
    </View>
  );
}

function EmbarkIcon({ color }: { color: string }) {
  return (
    <View style={styles.iconBox} testID="look-lab-icon-embark">
      <View style={[styles.navArrow, { borderBottomColor: color }]} />
    </View>
  );
}

function JournalIcon({ color }: { color: string }) {
  return (
    <View style={styles.iconBox} testID="look-lab-icon-journal">
      <View style={[styles.penBody, { backgroundColor: color }]} />
      <View style={[styles.penTip, { borderTopColor: color }]} />
    </View>
  );
}

export function IconCircleNav({
  theme,
  onEmbark,
}: {
  theme: MapThemeName;
  onEmbark: () => void;
}) {
  const router = useRouter();
  const ink = "#1B2A33";
  const embarkBg = theme === "night" ? tokens.lab.embarkNightFill : tokens.day.primary;
  const embarkGlyph = theme === "night" ? tokens.lab.embarkNightGlyph : tokens.day.onPrimary;

  return (
    <View style={styles.iconRow} testID="look-lab-nav-icons">
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={strings.chronicle}
        onPress={() => router.push("/chronicle")}
        style={[styles.iconCircle, chromeStyle(theme)]}
        testID="look-lab-nav-chronicle"
      >
        <ChroniclesIcon color={ink} />
      </Pressable>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={strings.embark}
        onPress={onEmbark}
        style={[styles.iconCircle, { backgroundColor: embarkBg }, styles.embarkShadow]}
        testID="look-lab-nav-embark"
      >
        <EmbarkIcon color={embarkGlyph} />
      </Pressable>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={strings.journal}
        onPress={() => router.push("/journal")}
        style={[styles.iconCircle, chromeStyle(theme)]}
        testID="look-lab-nav-journal"
      >
        <JournalIcon color={ink} />
      </Pressable>
    </View>
  );
}

export function BottomNav({
  lab,
  theme,
  onEmbark,
  pills,
}: {
  lab: LookLabState;
  theme: MapThemeName;
  onEmbark: () => void;
  pills: ReactNode;
}) {
  if (isIconNav(lab)) {
    return <IconCircleNav theme={theme} onEmbark={onEmbark} />;
  }
  return <>{pills}</>;
}

const styles = StyleSheet.create({
  logo: {
    position: "absolute",
    left: 16,
    height: 28,
    width: 112,
  },
  logoSpacer: { position: "absolute", left: 16, height: 28, width: 112 },
  iconRow: {
    flex: 1,
    flexDirection: "row",
    justifyContent: "center",
    alignItems: "center",
    gap: 20,
  },
  iconCircle: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: "center",
    justifyContent: "center",
  },
  embarkShadow: {
    shadowColor: "#163447",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.18,
    shadowRadius: 6,
    elevation: 3,
  },
  iconBox: {
    width: 22,
    height: 22,
    alignItems: "center",
    justifyContent: "center",
  },
  cardBack: {
    position: "absolute",
    width: 14,
    height: 16,
    borderRadius: 2,
    borderWidth: 1.5,
    top: 1,
    left: 2,
    transform: [{ rotate: "-8deg" }],
  },
  cardFront: {
    position: "absolute",
    width: 14,
    height: 16,
    borderRadius: 2,
    borderWidth: 1.5,
    top: 3,
    left: 6,
  },
  navArrow: {
    width: 0,
    height: 0,
    borderLeftWidth: 7,
    borderRightWidth: 7,
    borderBottomWidth: 14,
    borderLeftColor: "transparent",
    borderRightColor: "transparent",
    transform: [{ rotate: "28deg" }],
  },
  penBody: {
    width: 2.5,
    height: 14,
    borderRadius: 1,
    transform: [{ rotate: "-35deg" }],
  },
  penTip: {
    position: "absolute",
    bottom: 2,
    right: 4,
    width: 0,
    height: 0,
    borderLeftWidth: 3,
    borderRightWidth: 3,
    borderTopWidth: 4,
    borderLeftColor: "transparent",
    borderRightColor: "transparent",
    transform: [{ rotate: "-35deg" }],
  },
});
