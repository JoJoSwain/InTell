import { useEffect, useRef, useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { Redirect, useLocalSearchParams } from "expo-router";
import {
  DEFAULT_LOOK_LAB,
  LOOK_LAB_DEEP_LINK,
  lookLabEnabled,
  parseLookLabParams,
  type LookLabBase,
  type LookLabChip,
  type LookLabLogo,
  type LookLabNav,
  type LookLabSpheres,
  type LookLabState,
} from "../../src/ui/lookLab";
import { saveLookLab, useLookLab } from "../../src/ui/useLookLab";
import { brandFont } from "../../src/ui/fonts";
import { strings } from "../../src/ui/strings";
import { tokens } from "../../src/ui/tokens";

/** MAP-LOOK-LAB — never a user setting; never enabled in store builds. */
export default function LookLabScreen() {
  if (!lookLabEnabled()) return <Redirect href="/" />;
  return <LookLabBody />;
}

function LookLabBody() {
  const params = useLocalSearchParams<{
    base?: string | string[];
    spheres?: string | string[];
    nav?: string | string[];
    chip?: string | string[];
    logo?: string | string[];
  }>();
  const current = useLookLab();
  const [draft, setDraft] = useState<LookLabState | null>(null);
  const deepLinkRan = useRef(false);
  const display = draft ?? current;
  const palette = tokens.day;

  useEffect(() => {
    if (deepLinkRan.current) return;
    const hasParam =
      params.base !== undefined ||
      params.spheres !== undefined ||
      params.nav !== undefined ||
      params.chip !== undefined ||
      params.logo !== undefined;
    if (!hasParam) return;
    deepLinkRan.current = true;
    const next = parseLookLabParams(params);
    // Defer so setState is not synchronous inside the effect body (lint).
    const handle = setTimeout(() => {
      setDraft(next);
      void saveLookLab(next);
    }, 0);
    return () => clearTimeout(handle);
  }, [params]);

  return (
    <ScrollView contentContainerStyle={[styles.root, { backgroundColor: palette.bg }]}>
      <Text maxFontSizeMultiplier={2} style={[styles.title, { color: palette.text }]}>
        {strings.devLook}
      </Text>
      <Text maxFontSizeMultiplier={2} style={[styles.body, { color: palette.textMuted }]}>
        Dev-only map look. Defaults stay today&apos;s look for listeners. Deep link:{" "}
        {LOOK_LAB_DEEP_LINK}
      </Text>

      <ToggleGroup
        label="Day base"
        value={display.base}
        options={[
          { value: "default" as LookLabBase, label: "Today" },
          { value: "beige" as LookLabBase, label: "Beige" },
        ]}
        onChange={(base) => setDraft({ ...display, base })}
      />
      <ToggleGroup
        label="Story spheres"
        value={display.spheres}
        options={[
          { value: "default" as LookLabSpheres, label: "Beacon" },
          { value: "bold" as LookLabSpheres, label: "Bold low" },
        ]}
        onChange={(spheres) => setDraft({ ...display, spheres })}
      />
      <ToggleGroup
        label="Bottom nav"
        value={display.nav}
        options={[
          { value: "default" as LookLabNav, label: "Pills" },
          { value: "icons" as LookLabNav, label: "Icon circles" },
        ]}
        onChange={(nav) => setDraft({ ...display, nav })}
      />
      <ToggleGroup
        label="Grove chip"
        value={display.chip}
        options={[
          { value: "on" as LookLabChip, label: "Show" },
          { value: "off" as LookLabChip, label: "Hide" },
        ]}
        onChange={(chip) => setDraft({ ...display, chip })}
      />
      <ToggleGroup
        label="Logo"
        value={display.logo}
        options={[
          { value: "intell" as LookLabLogo, label: "InTell / dev" },
          { value: "replaceplace" as LookLabLogo, label: "Replaceplace" },
        ]}
        onChange={(logo) => setDraft({ ...display, logo })}
      />

      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Apply look lab"
        style={[styles.apply, { backgroundColor: palette.primary }]}
        onPress={() => void saveLookLab(display)}
      >
        <Text style={[styles.applyText, { color: palette.onPrimary }]}>Apply</Text>
      </Pressable>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Reset look lab"
        style={styles.reset}
        onPress={() => {
          setDraft(DEFAULT_LOOK_LAB);
          void saveLookLab(DEFAULT_LOOK_LAB);
        }}
      >
        <Text style={{ color: palette.primary, fontFamily: brandFont }}>Reset to today</Text>
      </Pressable>
    </ScrollView>
  );
}

function ToggleGroup<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: { value: T; label: string }[];
  onChange: (next: T) => void;
}) {
  return (
    <View style={styles.group}>
      <Text maxFontSizeMultiplier={2} style={[styles.groupLabel, { color: tokens.day.text }]}>
        {label}
      </Text>
      {options.map((option) => (
        <Pressable
          key={option.value}
          accessibilityRole="button"
          accessibilityState={{ selected: value === option.value }}
          accessibilityLabel={`${label}: ${option.label}`}
          onPress={() => onChange(option.value)}
        >
          <Text maxFontSizeMultiplier={2} style={{ color: tokens.day.text, fontFamily: brandFont }}>
            {value === option.value ? "● " : "○ "}
            {option.label}
          </Text>
        </Pressable>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { padding: 24, gap: 16 },
  title: { fontFamily: brandFont, fontSize: 22 },
  body: { fontSize: 14, lineHeight: 20 },
  group: { gap: 8 },
  groupLabel: { fontFamily: brandFont, fontSize: 17 },
  apply: {
    marginTop: 8,
    height: 48,
    borderRadius: 24,
    alignItems: "center",
    justifyContent: "center",
  },
  applyText: { fontFamily: brandFont, fontSize: 17 },
  reset: { alignItems: "center", paddingVertical: 8 },
});
