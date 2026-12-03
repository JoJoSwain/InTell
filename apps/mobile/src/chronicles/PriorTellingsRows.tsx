import { Pressable, StyleSheet, Text, View } from "react-native";
import { brandFont } from "../ui/fonts";
import { strings } from "../ui/strings";
import { DEEP_BLUE, MUTED } from "./geometry";
import type { PriorTellingGroup, PriorTellingRow } from "./priorTellings";

type Props = {
  groups: readonly PriorTellingGroup[];
  /** Minimum 44 pt hit target. */
  rowHeight: number;
  markSize: number;
  audioBlocked: boolean;
  onPlay: (row: PriorTellingRow) => void;
};

function WindowMark(props: {
  timeWindow: "day" | "night";
  size: number;
}) {
  const glyph = props.timeWindow === "day" ? "☀" : "☾";
  return (
    <View
      style={[
        styles.mark,
        {
          width: props.size,
          height: props.size,
          borderRadius: props.size / 2,
          borderColor: DEEP_BLUE,
          backgroundColor: DEEP_BLUE,
        },
      ]}
      accessible={false}
      importantForAccessibility="no"
    >
      <Text
        style={[styles.markGlyph, { color: "#FFFFFF", fontSize: props.size * 0.55 }]}
        accessible={false}
      >
        {glyph}
      </Text>
    </View>
  );
}

function fetchHint(state: PriorTellingRow["fetchState"]): string | undefined {
  if (state === "downloading") return strings.priorTellingsDownloading;
  if (state === "offline") return strings.priorTellingsOffline;
  return undefined;
}

function a11yLabel(row: PriorTellingRow, blocked: boolean): string {
  const window =
    row.timeWindow === "day"
      ? strings.priorTellingsDay
      : strings.priorTellingsNight;
  let label = `${row.title}, ${window}`;
  if (row.fetchState === "downloading") {
    label = `${label}. ${strings.priorTellingsDownloading}`;
  } else if (row.fetchState === "offline" || row.fetchState === "missing") {
    label = `${label}. ${strings.priorTellingsOfflineHint}`;
  }
  void blocked;
  return label;
}

export function PriorTellingsRows(props: Props) {
  const total = props.groups.reduce((n, g) => n + g.rows.length, 0);
  if (total === 0) return null;
  const height = Math.max(44, props.rowHeight);

  return (
    <View style={styles.section}>
      <Text style={styles.heading} maxFontSizeMultiplier={1.5}>
        {strings.priorTellings}
      </Text>
      {props.groups.map((group, gi) => (
        <View
          key={group.heading ?? `unheaded-${gi}`}
          style={styles.group}
        >
          {group.heading ? (
            <Text style={styles.groupHeading} maxFontSizeMultiplier={1.5}>
              {group.heading}
            </Text>
          ) : null}
          <View style={styles.list}>
            {group.rows.map((row) => {
              const blocked = props.audioBlocked;
              const hint = blocked
                ? strings.priorTellingsAvailableAfter
                : fetchHint(row.fetchState);
              const key = `${row.fragmentId}:${row.contingencyRevisionNo}:${row.timeWindow}`;
              return (
                <Pressable
                  key={key}
                  disabled={blocked}
                  onPress={() => {
                    if (blocked) return;
                    props.onPlay(row);
                  }}
                  accessibilityRole="button"
                  accessibilityLabel={a11yLabel(row, blocked)}
                  accessibilityHint={hint}
                  accessibilityState={{ disabled: blocked }}
                  style={[
                    styles.row,
                    {
                      minHeight: height,
                      opacity: blocked ? 0.4 : 1,
                    },
                  ]}
                >
                  <WindowMark timeWindow={row.timeWindow} size={props.markSize} />
                  <Text
                    style={styles.label}
                    numberOfLines={1}
                    maxFontSizeMultiplier={1.5}
                  >
                    {row.title}
                  </Text>
                  {row.fetchState === "downloading" ||
                  row.fetchState === "offline" ||
                  row.fetchState === "missing" ? (
                    <Text
                      style={styles.fetch}
                      accessible={false}
                      maxFontSizeMultiplier={1.3}
                    >
                      {row.fetchState === "downloading"
                        ? strings.priorTellingsDownloading
                        : strings.priorTellingsOffline}
                    </Text>
                  ) : null}
                </Pressable>
              );
            })}
          </View>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  section: { gap: 6, marginTop: 4 },
  heading: {
    fontFamily: brandFont,
    fontSize: 13,
    color: MUTED,
  },
  group: { gap: 2 },
  groupHeading: {
    fontFamily: brandFont,
    fontSize: 13,
    color: MUTED,
    marginTop: 4,
  },
  list: { gap: 2 },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingVertical: 6,
  },
  mark: {
    borderWidth: 1.5,
    alignItems: "center",
    justifyContent: "center",
  },
  markGlyph: { textAlign: "center" },
  label: {
    flex: 1,
    fontFamily: brandFont,
    fontSize: 15,
    color: DEEP_BLUE,
  },
  fetch: {
    fontFamily: brandFont,
    fontSize: 11,
    color: MUTED,
  },
});
