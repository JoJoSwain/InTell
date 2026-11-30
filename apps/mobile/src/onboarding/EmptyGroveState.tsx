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
  /** Denied location — still offer the sole asker retry. */
  locationDenied?: boolean;
  onRetryLocation?: () => void;
  onInstall: (groveId: string) => void;
  onRefresh: () => void;
};

export function EmptyGroveState(props: Props) {
  const palette = tokens[props.theme];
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
        {strings.emptyStateTitle}
      </Text>
      <Text maxFontSizeMultiplier={2} style={[styles.body, { color: palette.textMuted }]}>
        {strings.emptyStateBody}
      </Text>
      {props.locationDenied && props.onRetryLocation ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={strings.locationRetryAction}
          onPress={props.onRetryLocation}
        >
          <Text maxFontSizeMultiplier={2} style={[styles.action, { color: palette.primary }]}>
            {strings.locationRetryAction}
          </Text>
        </Pressable>
      ) : null}

      {props.loading ? (
        <View style={styles.row}>
          <ActivityIndicator color={palette.primary} />
          <Text style={{ color: palette.textMuted }}>{strings.emptyStateLoading}</Text>
        </View>
      ) : props.groves.length === 0 ? (
        <View style={{ gap: 8 }}>
          <Text maxFontSizeMultiplier={2} style={[styles.body, { color: palette.text }]}>
            {strings.emptyStateNoIndex}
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
              <View
                key={grove.id}
                style={[styles.item, { borderColor: palette.border }]}
              >
                <View style={{ flex: 1 }}>
                  <Text
                    maxFontSizeMultiplier={2}
                    numberOfLines={2}
                    style={[styles.itemName, { color: palette.text }]}
                  >
                    {grove.name}
                  </Text>
                  <Text style={{ color: palette.textMuted, fontSize: 13 }}>
                    {formatBytes(grove.bytesTotal)}
                  </Text>
                </View>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`${strings.emptyStateInstall} ${grove.name}`}
                  disabled={props.installingId !== null}
                  onPress={() => props.onInstall(grove.id)}
                  style={[
                    styles.installBtn,
                    {
                      backgroundColor: palette.primary,
                      opacity: props.installingId !== null && !busy ? 0.5 : 1,
                    },
                  ]}
                >
                  {busy ? (
                    <ActivityIndicator color={palette.onPrimary} />
                  ) : (
                    <Text style={[styles.installText, { color: palette.onPrimary }]}>
                      {strings.emptyStateInstall}
                    </Text>
                  )}
                </Pressable>
              </View>
            );
          })}
        </View>
      )}

      {props.error ? (
        <Text maxFontSizeMultiplier={2} style={[styles.body, { color: palette.text }]}>
          {props.error}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    borderRadius: 16,
    borderWidth: 1,
    padding: 16,
    gap: 12,
    maxHeight: 360,
  },
  title: { fontFamily: brandFont, fontSize: 20 },
  body: { fontSize: 16, lineHeight: 22 },
  action: { fontFamily: brandFont, fontSize: 17 },
  row: { flexDirection: "row", alignItems: "center", gap: 10 },
  item: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    borderWidth: 1,
    borderRadius: 12,
    padding: 12,
  },
  itemName: { fontFamily: brandFont, fontSize: 16 },
  installBtn: {
    height: 40,
    minWidth: 88,
    borderRadius: 20,
    paddingHorizontal: 14,
    alignItems: "center",
    justifyContent: "center",
  },
  installText: { fontFamily: brandFont, fontSize: 15 },
});
