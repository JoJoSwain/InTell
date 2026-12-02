import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";
import { brandFont } from "../ui/fonts";
import { strings } from "../ui/strings";
import { tokens, type MapThemeName } from "../ui/tokens";
import { formatBytes } from "./formatBytes";
import type { InstallableGrove } from "./emptyState";

type Props = {
  theme: MapThemeName;
  groves: InstallableGrove[];
  loading: boolean;
  installingId: string | null;
  error: string | null;
  onInstall: (groveId: string) => void;
  onRefresh: () => void;
};

/** Compact install list when the device already has at least one grove pack. */
export function MissingGroveOffer(props: Props) {
  const palette = tokens[props.theme];
  if (!props.loading && props.groves.length === 0 && !props.error) {
    return null;
  }
  return (
    <View
      style={[
        styles.card,
        {
          backgroundColor: palette.surface,
          borderColor: palette.border,
        },
      ]}
    >
      <Text
        maxFontSizeMultiplier={2}
        style={[styles.title, { color: palette.text }]}
        accessibilityRole="header"
      >
        {strings.missingGrovesTitle}
      </Text>
      <Text maxFontSizeMultiplier={2} style={[styles.body, { color: palette.textMuted }]}>
        {strings.missingGrovesBody}
      </Text>
      {props.loading ? (
        <View style={styles.row}>
          <ActivityIndicator color={palette.primary} />
          <Text style={{ color: palette.textMuted }}>{strings.emptyStateLoading}</Text>
        </View>
      ) : props.error ? (
        <View style={{ gap: 8 }}>
          <Text maxFontSizeMultiplier={2} style={[styles.body, { color: palette.text }]}>
            {props.error}
          </Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={strings.emptyStateRefresh}
            onPress={props.onRefresh}
          >
            <Text style={[styles.action, { color: palette.primary }]}>
              {strings.emptyStateRefresh}
            </Text>
          </Pressable>
        </View>
      ) : (
        <View style={{ gap: 8 }}>
          {props.groves.map((grove) => {
            const busy = props.installingId === grove.id;
            return (
              <View key={grove.id} style={styles.rowBetween}>
                <View style={{ flex: 1, paddingRight: 8 }}>
                  <Text
                    maxFontSizeMultiplier={2}
                    style={[styles.groveName, { color: palette.text }]}
                    numberOfLines={1}
                  >
                    {grove.name}
                  </Text>
                  <Text
                    maxFontSizeMultiplier={2}
                    style={{ color: palette.textMuted, fontSize: 13 }}
                  >
                    {formatBytes(grove.bytesTotal)}
                  </Text>
                </View>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`${strings.emptyStateInstall} ${grove.name}`}
                  disabled={busy || props.installingId != null}
                  onPress={() => props.onInstall(grove.id)}
                >
                  {busy ? (
                    <ActivityIndicator color={palette.primary} />
                  ) : (
                    <Text style={[styles.action, { color: palette.primary }]}>
                      {strings.emptyStateInstall}
                    </Text>
                  )}
                </Pressable>
              </View>
            );
          })}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 12,
    padding: 16,
    gap: 8,
  },
  title: {
    fontFamily: brandFont,
    fontSize: 18,
  },
  body: {
    fontSize: 14,
    lineHeight: 20,
  },
  groveName: {
    fontFamily: brandFont,
    fontSize: 16,
  },
  action: {
    fontFamily: brandFont,
    fontSize: 16,
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  rowBetween: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
});
