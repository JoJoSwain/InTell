/**
 * On-screen spike controls + timing HUD for M5f Part 0.
 * Spike-only — never merge to Part A.
 */
import { Pressable, StyleSheet, Text, View } from "react-native";
import {
  MAP_SPIKE,
  SPIKE_PITCHES,
  type SpikeBeaconFrames,
  type SpikePoolMode,
  type SpikeRippleMode,
  type SpikeState,
  type SpikeThemeOverride,
} from "./spikeConfig";

type Props = {
  state: SpikeState;
  onChange: (next: SpikeState) => void;
  timing: { avgMs: number; maxMs: number; dropPct: number; pulsing: number } | null;
  bottomInset: number;
};

function Chip({
  label,
  active,
  onPress,
}: {
  label: string;
  active: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={[styles.chip, active && styles.chipOn]}
    >
      <Text style={[styles.chipText, active && styles.chipTextOn]}>{label}</Text>
    </Pressable>
  );
}

export function SpikeHud({ state, onChange, timing, bottomInset }: Props) {
  if (!MAP_SPIKE) return null;
  return (
    <View
      style={[styles.wrap, { bottom: bottomInset + 100 }]}
      pointerEvents="box-none"
    >
      {timing ? (
        <Text style={styles.timing} accessibilityLabel="Spike timing">
          {`JS avg ${timing.avgMs.toFixed(0)}ms max ${timing.maxMs.toFixed(0)}ms drop~${timing.dropPct.toFixed(0)}% pulse=${timing.pulsing}`}
        </Text>
      ) : (
        <Text style={styles.timing}>spike HUD — sampling…</Text>
      )}
      <Text style={styles.hint}>
        Primary: gfxinfo org.replaceplace.intell after pan @300 (Jordan OK)
      </Text>
      <View style={styles.row}>
        {SPIKE_PITCHES.map((p) => (
          <Chip
            key={p}
            label={`${p}°`}
            active={state.pitch === p}
            onPress={() => onChange({ ...state, pitch: p })}
          />
        ))}
      </View>
      <View style={styles.row}>
        {(["auto", "day", "night"] as SpikeThemeOverride[]).map((t) => (
          <Chip
            key={t}
            label={`thm ${t}`}
            active={state.themeOverride === t}
            onPress={() => onChange({ ...state, themeOverride: t })}
          />
        ))}
      </View>
      <View style={styles.row}>
        <Chip
          label="3D bld"
          active={state.showBuildings}
          onPress={() =>
            onChange({ ...state, showBuildings: !state.showBuildings })
          }
        />
        <Chip
          label="brand style"
          active={state.brandStyle}
          onPress={() => onChange({ ...state, brandStyle: !state.brandStyle })}
        />
        <Chip
          label="hide web"
          active={state.hideStoryWeb}
          onPress={() =>
            onChange({ ...state, hideStoryWeb: !state.hideStoryWeb })
          }
        />
        <Chip
          label="beacons"
          active={state.useBeacons}
          onPress={() => onChange({ ...state, useBeacons: !state.useBeacons })}
        />
      </View>
      <View style={styles.row}>
        {([4, 6, 8, 12] as SpikeBeaconFrames[]).map((n) => (
          <Chip
            key={n}
            label={`${n}f`}
            active={state.beaconFrames === n}
            onPress={() => onChange({ ...state, beaconFrames: n })}
          />
        ))}
      </View>
      <View style={styles.row}>
        {(["circle", "overlay", "off"] as SpikeRippleMode[]).map((m) => (
          <Chip
            key={m}
            label={`rip ${m}`}
            active={state.rippleMode === m}
            onPress={() => onChange({ ...state, rippleMode: m })}
          />
        ))}
      </View>
      <View style={styles.row}>
        {(["hard", "stacked", "overlay", "off"] as SpikePoolMode[]).map((m) => (
          <Chip
            key={m}
            label={`pool ${m}`}
            active={state.poolMode === m}
            onPress={() => onChange({ ...state, poolMode: m })}
          />
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    position: "absolute",
    left: 8,
    right: 8,
    zIndex: 20,
    gap: 4,
  },
  timing: {
    fontSize: 11,
    color: "#FFF",
    backgroundColor: "rgba(0,0,0,0.55)",
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
    overflow: "hidden",
    alignSelf: "flex-start",
  },
  hint: {
    fontSize: 10,
    color: "#FFE8A3",
    backgroundColor: "rgba(0,0,0,0.45)",
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
    overflow: "hidden",
    alignSelf: "flex-start",
  },
  row: { flexDirection: "row", flexWrap: "wrap", gap: 4 },
  chip: {
    backgroundColor: "rgba(255,255,255,0.85)",
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 12,
  },
  chipOn: { backgroundColor: "#295E7C" },
  chipText: { fontSize: 11, color: "#163447" },
  chipTextOn: { color: "#FFF" },
});
