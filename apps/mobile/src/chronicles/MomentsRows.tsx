import { Pressable, StyleSheet, Text, View } from "react-native";
import { brandFont } from "../ui/fonts";
import { DEEP_BLUE, MUTED } from "./geometry";
import type { MomentRowState } from "./state";

type Props = {
  rows: readonly MomentRowState[];
  rowHeight: number;
  markSize: number;
  audioBlocked: boolean;
  onReplay: (row: MomentRowState, window: "day" | "night") => void;
};

function Mark(props: {
  kind: "day" | "night";
  state: "heard" | "unheard" | "unrevealed";
  size: number;
  afterDark: boolean;
}) {
  const filled = props.state === "heard";
  const color = filled ? DEEP_BLUE : MUTED;
  const glyph = props.kind === "day" ? "☀" : "☾";
  return (
    <View
      style={[
        styles.mark,
        {
          width: props.size,
          height: props.size,
          borderRadius: props.size / 2,
          borderColor: color,
          backgroundColor: filled ? color : "transparent",
        },
      ]}
      accessibilityLabel={
        props.kind === "night" && props.afterDark
          ? "after dark"
          : props.kind === "day"
            ? "Day"
            : "Night"
      }
    >
      {!filled ? (
        <Text style={[styles.markGlyph, { color, fontSize: props.size * 0.7 }]}>{glyph}</Text>
      ) : null}
    </View>
  );
}

export function MomentsRows(props: Props) {
  return (
    <View style={styles.list}>
      {props.rows.map((row) => {
        const blocked = props.audioBlocked;
        const a11y =
          !row.revealed
            ? "? Not revealed yet"
            : row.canReplay
              ? `Replay: ${row.title}`
              : `${row.title}, not heard yet`;
        const hint = blocked ? "Available after the story" : undefined;
        return (
          <Pressable
            key={`${row.slot}-${row.fragmentId}`}
            disabled={!row.canReplay || blocked}
            onPress={() => {
              if (!row.canReplay || blocked) return;
              const window =
                row.hasDayVersion && row.day === "heard"
                  ? "day"
                  : row.hasNightVersion && row.night === "heard"
                    ? "night"
                    : row.hasDayVersion
                      ? "day"
                      : "night";
              props.onReplay(row, window);
            }}
            accessibilityRole="button"
            accessibilityLabel={a11y}
            accessibilityHint={hint}
            accessibilityState={{ disabled: !row.canReplay || blocked }}
            style={[
              styles.row,
              {
                height: props.rowHeight,
                opacity: blocked && row.canReplay ? 0.4 : 1,
              },
            ]}
          >
            <View style={styles.marks}>
              {row.hasDayVersion ? (
                <Mark
                  kind="day"
                  state={row.day}
                  size={props.markSize}
                  afterDark={false}
                />
              ) : null}
              {row.hasNightVersion ? (
                <Mark
                  kind="night"
                  state={row.night}
                  size={props.markSize}
                  afterDark={row.afterDark}
                />
              ) : null}
            </View>
            <Text
              style={[styles.label, { opacity: row.revealed ? 1 : 0.85 }]}
              numberOfLines={1}
              maxFontSizeMultiplier={1.5}
            >
              {row.label}
              {row.afterDark && row.revealed ? " · after dark" : ""}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  list: { gap: 2 },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  marks: { flexDirection: "row", gap: 4 },
  mark: {
    borderWidth: 1.25,
    alignItems: "center",
    justifyContent: "center",
  },
  markGlyph: { fontFamily: brandFont, lineHeight: undefined },
  label: {
    flex: 1,
    fontFamily: brandFont,
    fontSize: 13,
    color: DEEP_BLUE,
  },
});
