import { Pressable, StyleSheet, Text, View } from "react-native";
import { Link } from "expo-router";
import { useEffect, useState } from "react";
import { getKv, setKv } from "../../src/db/repos";
import { dataLayer } from "../../src/runtime/dataLayer";
import { useExploringRuntime } from "../../src/session/ExploringProvider";
import {
  ACCESSIBLE_TRIGGER_KEY,
  CHIME_ON_KEY,
  HUSH_ON_KEY,
  LOCATION_AVAILABLE_KEY,
  MIXER_GAIN_DB_MAX,
  MIXER_GAIN_DB_MIN,
  MUSIC_GAIN_DB_KEY,
  SURROUNDINGS_GAIN_DB_KEY,
  parseBoolKv,
  parseGainDbKv,
} from "../../src/session/settingsKeys";
import { APPEARANCE_KEY, parseAppearance, type AppearancePreference } from "../../src/theme/appearance";
import { saveAppearance } from "../../src/theme/useMapTheme";
import { brandFont } from "../../src/ui/fonts";
import { lookLabEnabled } from "../../src/ui/lookLab";
import { strings } from "../../src/ui/strings";
import { tokens } from "../../src/ui/tokens";

const GAIN_STEP = 3;

export default function SettingsHome() {
  const runtime = useExploringRuntime();
  const [preference, setPreference] = useState<AppearancePreference>("story");
  const [accessible, setAccessible] = useState(false);
  const [locationOn, setLocationOn] = useState(true);
  const [hushOn, setHushOn] = useState(true);
  const [chimeOn, setChimeOn] = useState(false);
  const [musicDb, setMusicDb] = useState(0);
  const [surroundingsDb, setSurroundingsDb] = useState(0);
  const [showChime, setShowChime] = useState(false);
  const palette = tokens.day;

  useEffect(() => {
    let alive = true;
    void dataLayer()
      .then(async ({ db }) => {
        const appearance = parseAppearance(await getKv(db, APPEARANCE_KEY));
        const a = parseBoolKv(await getKv(db, ACCESSIBLE_TRIGGER_KEY), false);
        const loc = parseBoolKv(await getKv(db, LOCATION_AVAILABLE_KEY), true);
        const hush = parseBoolKv(await getKv(db, HUSH_ON_KEY), true);
        const chime = parseBoolKv(await getKv(db, CHIME_ON_KEY), false);
        const music = parseGainDbKv(await getKv(db, MUSIC_GAIN_DB_KEY), 0);
        const surroundings = parseGainDbKv(
          await getKv(db, SURROUNDINGS_GAIN_DB_KEY),
          0,
        );
        if (!alive) return;
        setPreference(appearance);
        setAccessible(a);
        setLocationOn(loc);
        setHushOn(hush);
        setChimeOn(chime);
        setMusicDb(music);
        setSurroundingsDb(surroundings);
        setShowChime(runtime?.hasChimeCueForSettings?.() ?? false);
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [runtime]);

  async function choose(next: AppearancePreference): Promise<void> {
    setPreference(next);
    await saveAppearance(next);
  }

  async function toggle(
    key: string,
    value: boolean,
    setLocal: (v: boolean) => void,
  ): Promise<void> {
    setLocal(value);
    const { db } = await dataLayer();
    await setKv(db, key, value ? "1" : "0");
    await runtime?.reloadSettings();
    if (key === ACCESSIBLE_TRIGGER_KEY || key === LOCATION_AVAILABLE_KEY) {
      await runtime?.dispatch({
        type: "settingsChanged",
        at: Date.now(),
        accessibleTrigger: key === ACCESSIBLE_TRIGGER_KEY ? value : accessible,
        locationAvailable: key === LOCATION_AVAILABLE_KEY ? value : locationOn,
      });
    }
  }

  async function setGain(
    key: string,
    next: number,
    setLocal: (v: number) => void,
  ): Promise<void> {
    const clamped = Math.min(
      MIXER_GAIN_DB_MAX,
      Math.max(MIXER_GAIN_DB_MIN, next),
    );
    setLocal(clamped);
    const { db } = await dataLayer();
    await setKv(db, key, String(clamped));
    await runtime?.reloadSettings();
  }

  return (
    <View style={[styles.root, { backgroundColor: palette.bg }]}>
      <Text maxFontSizeMultiplier={2} style={[styles.title, { color: palette.text }]}>
        {strings.settings}
      </Text>
      <Text maxFontSizeMultiplier={2} style={[styles.heading, { color: palette.text }]}>
        {strings.appearance}
      </Text>
      <Choice
        label={strings.matchStory}
        selected={preference === "story"}
        onPress={() => void choose("story")}
      />
      <Choice
        label={strings.followPhone}
        selected={preference === "phone"}
        onPress={() => void choose("phone")}
      />
      <Text maxFontSizeMultiplier={2} style={[styles.heading, { color: palette.text, marginTop: 24 }]}>
        Exploring
      </Text>
      <Choice
        label={strings.accessibleTrigger}
        selected={accessible}
        onPress={() => void toggle(ACCESSIBLE_TRIGGER_KEY, !accessible, setAccessible)}
      />
      <Choice
        label={strings.locationAvailable}
        selected={locationOn}
        onPress={() => void toggle(LOCATION_AVAILABLE_KEY, !locationOn, setLocationOn)}
      />

      <Text maxFontSizeMultiplier={2} style={[styles.heading, { color: palette.text, marginTop: 24 }]}>
        {strings.audioSection}
      </Text>
      <GainRow
        label={strings.musicLevel}
        valueDb={musicDb}
        onQuieter={() =>
          void setGain(MUSIC_GAIN_DB_KEY, musicDb - GAIN_STEP, setMusicDb)
        }
        onLouder={() =>
          void setGain(MUSIC_GAIN_DB_KEY, musicDb + GAIN_STEP, setMusicDb)
        }
      />
      <GainRow
        label={strings.surroundingsLevel}
        valueDb={surroundingsDb}
        onQuieter={() =>
          void setGain(
            SURROUNDINGS_GAIN_DB_KEY,
            surroundingsDb - GAIN_STEP,
            setSurroundingsDb,
          )
        }
        onLouder={() =>
          void setGain(
            SURROUNDINGS_GAIN_DB_KEY,
            surroundingsDb + GAIN_STEP,
            setSurroundingsDb,
          )
        }
      />
      <Choice
        label={strings.hushPref}
        selected={hushOn}
        onPress={() => void toggle(HUSH_ON_KEY, !hushOn, setHushOn)}
      />
      {showChime ? (
        <Choice
          label={strings.chimePref}
          selected={chimeOn}
          onPress={() => void toggle(CHIME_ON_KEY, !chimeOn, setChimeOn)}
        />
      ) : null}

      <Text maxFontSizeMultiplier={2} style={[styles.body, { color: palette.textMuted }]}>
        {strings.settingsLater}
      </Text>
      {__DEV__ ||
      lookLabEnabled() ||
      process.env.EXPO_PUBLIC_ALLOW_LOCAL_CLEARTEXT === "1" ||
      process.env.EXPO_PUBLIC_ALLOW_LOCAL_CLEARTEXT === "true" ? (
        <View style={styles.dev}>
          {__DEV__ ||
          process.env.EXPO_PUBLIC_ALLOW_LOCAL_CLEARTEXT === "1" ||
          process.env.EXPO_PUBLIC_ALLOW_LOCAL_CLEARTEXT === "true" ? (
            <Link href="/dev/data" accessibilityLabel={strings.devData}>
              {strings.devData}
            </Link>
          ) : null}
          {__DEV__ ? (
            <>
              <Link href="/dev/audio-spike" accessibilityLabel={strings.devAudio}>
                {strings.devAudio}
              </Link>
              <Link href="/dev/chronicles" accessibilityLabel={strings.devChronicles}>
                {strings.devChronicles}
              </Link>
            </>
          ) : null}
          {lookLabEnabled() ? (
            <Link href="/dev/look" accessibilityLabel={strings.devLook}>
              {strings.devLook}
            </Link>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

function Choice({ label, selected, onPress }: { label: string; selected: boolean; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" accessibilityState={{ selected }} accessibilityLabel={label} onPress={onPress}>
      <Text maxFontSizeMultiplier={2} style={{ color: tokens.day.text }}>
        {selected ? "● " : "○ "}
        {label}
      </Text>
    </Pressable>
  );
}

function GainRow({
  label,
  valueDb,
  onQuieter,
  onLouder,
}: {
  label: string;
  valueDb: number;
  onQuieter: () => void;
  onLouder: () => void;
}) {
  return (
    <View style={styles.gainRow}>
      <Text maxFontSizeMultiplier={2} style={{ color: tokens.day.text, flex: 1 }}>
        {label}: {valueDb} dB
      </Text>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${label} ${strings.gainQuieter}`}
        onPress={onQuieter}
        style={styles.gainBtn}
      >
        <Text maxFontSizeMultiplier={2} style={{ color: tokens.day.text }}>
          −
        </Text>
      </Pressable>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${label} ${strings.gainLouder}`}
        onPress={onLouder}
        style={styles.gainBtn}
      >
        <Text maxFontSizeMultiplier={2} style={{ color: tokens.day.text }}>
          +
        </Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, padding: 24, gap: 8 },
  title: { fontSize: 28, fontFamily: brandFont, marginBottom: 8 },
  heading: { fontSize: 18, marginTop: 8 },
  body: { marginTop: 16, fontSize: 15 },
  gainRow: { flexDirection: "row", alignItems: "center", gap: 12, marginVertical: 4 },
  gainBtn: { paddingHorizontal: 12, paddingVertical: 4 },
  dev: { marginTop: 24, gap: 8 },
});
