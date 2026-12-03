import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Animated,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from "react-native";
import * as Haptics from "expo-haptics";
import { useFocusEffect } from "expo-router";
import { dataLayer } from "../runtime/dataLayer";
import { MUTED } from "./geometry";
import { resolveKeyColor } from "./keyColorResolve";
import {
  listAssets,
  listCompletions,
  listMetCharacters,
  listPacks,
  listReveals,
  listUnlocks,
  markCharacterSeen,
} from "../db/repos";
import { useExploringRuntime } from "../session/ExploringProvider";
import { useSessionStore } from "../session/SessionStore";
import { brandFont } from "../ui/fonts";
import { useReduceMotion } from "../ui/reduceMotion";
import { strings } from "../ui/strings";
import { tokens } from "../ui/tokens";
import { buildChroniclesData } from "./buildModel";
import { FullCard } from "./FullCard";
import {
  ensureHistoryAsset,
  subscribeHistoryFetch,
} from "./historyAssets";
import type { HistoryFetchState, PriorTellingRow } from "./priorTellings";
import { SimpleCard } from "./SimpleCard";
import { playChroniclesMoment } from "./playMomentAudio";
import type { MomentRowState } from "./state";

const GAP = 12;
const MARGIN = 16;
const COLS = 3;

type Props = {
  /** Dev deep-link overrides. */
  dev?: {
    metCharacterId?: string;
    ending?: boolean;
    isNew?: boolean;
  };
};

export function ChroniclesScreen(props: Props) {
  const { width: screenW } = useWindowDimensions();
  const reduceMotion = useReduceMotion();
  const runtime = useExploringRuntime();
  const overlay = useSessionStore((s) => s.overlay);
  const progressVersion = useSessionStore((s) => s.progressVersion);
  const audioBlocked = overlay != null && !overlay.paused;
  const skipFirstProgressRef = useRef(true);

  const cardWidth = (screenW - MARGIN * 2 - GAP * (COLS - 1)) / COLS;

  const [historyFetchBySha, setHistoryFetchBySha] = useState(
    () => new Map<string, HistoryFetchState>(),
  );
  const [data, setData] = useState(() =>
    buildChroniclesData({
      packs: [],
      met: [],
      completions: [],
      assetUriBySha: new Map(),
      historyFetchStateBySha: new Map(),
      dev: props.dev,
    }),
  );
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [flipId, setFlipId] = useState<string | null>(null);
  const [expandAnim] = useState(() => new Animated.Value(0));
  const expandStyle = useMemo(
    () => ({
      opacity: expandAnim,
      transform: reduceMotion
        ? []
        : [
            {
              scale: expandAnim.interpolate({
                inputRange: [0, 1],
                outputRange: [0.72, 1],
              }),
            },
          ],
    }),
    [expandAnim, reduceMotion],
  );

  const reload = useCallback(async () => {
    const { db } = await dataLayer();
    const [packs, met, completions, unlocks, reveals, assets] = await Promise.all([
      listPacks(db),
      listMetCharacters(db),
      listCompletions(db),
      listUnlocks(db),
      listReveals(db),
      listAssets(db),
    ]);
    const assetUriBySha = new Map(assets.map((a) => [a.sha, a.local_uri]));
    setData(
      buildChroniclesData({
        packs,
        met,
        completions,
        unlocks,
        reveals,
        assetUriBySha,
        historyFetchStateBySha: historyFetchBySha,
        dev: props.dev,
      }),
    );
  }, [props.dev, historyFetchBySha]);

  useFocusEffect(
    useCallback(() => {
      void reload();
      return undefined;
    }, [reload]),
  );

  // Same progressVersion signal as HomeScreen (WALK-HOME-FIXES-3).
  useEffect(() => {
    if (skipFirstProgressRef.current) {
      skipFirstProgressRef.current = false;
      return;
    }
    void reload();
  }, [progressVersion, reload]);

  useEffect(() => {
    return subscribeHistoryFetch((sha, state) => {
      setHistoryFetchBySha((prev) => {
        const next = new Map(prev);
        next.set(sha, state);
        return next;
      });
    });
  }, []);

  const resolveUri = useCallback(
    (sha: string) => data.portraitUriBySha.get(sha) ?? null,
    [data.portraitUriBySha],
  );

  const resolveAnyUri = useCallback(
    async (sha: string) => {
      const hit = data.portraitUriBySha.get(sha);
      if (hit) return hit;
      const { db } = await dataLayer();
      const assets = await listAssets(db);
      return assets.find((a) => a.sha === sha)?.local_uri ?? null;
    },
    [data.portraitUriBySha],
  );

  const animateOpen = useCallback(() => {
    expandAnim.setValue(0);
    Animated.timing(expandAnim, {
      toValue: 1,
      duration: reduceMotion ? 180 : 380,
      useNativeDriver: true,
    }).start();
  }, [expandAnim, reduceMotion]);

  const onOpen = useCallback(
    async (characterId: string, state: string) => {
      if (state === "new") {
        setFlipId(characterId);
        if (!reduceMotion) {
          try {
            await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
          } catch {
            // ignore
          }
        }
        setTimeout(() => {
          void (async () => {
            const { db } = await dataLayer();
            await markCharacterSeen(db, characterId, new Date().toISOString());
            setFlipId(null);
            await reload();
            setExpandedId(characterId);
            animateOpen();
          })();
        }, reduceMotion ? 200 : 700);
        return;
      }
      if (state !== "met") return;
      setExpandedId(characterId);
      animateOpen();
    },
    [animateOpen, reduceMotion, reload],
  );

  const onClose = useCallback(() => {
    Animated.timing(expandAnim, {
      toValue: 0,
      duration: reduceMotion ? 160 : 300,
      useNativeDriver: true,
    }).start(({ finished }) => {
      if (finished) setExpandedId(null);
    });
  }, [expandAnim, reduceMotion]);

  const expanded = expandedId ? data.byId.get(expandedId) : null;

  const playLeitmotif = useCallback(async () => {
    if (!expanded) return;
    const uriResolver = (sha: string) => {
      // sync path for helper; prefer cached then block briefly via stub
      return data.portraitUriBySha.get(sha) ?? null;
    };
    let result = await playChroniclesMoment({
      runtime,
      sha: expanded.leitmotifSha,
      resolveUri: uriResolver,
      audioBlocked,
    });
    if (result === "stubbed" && expanded.leitmotifSha) {
      const uri = await resolveAnyUri(expanded.leitmotifSha);
      if (uri) {
        result = await playChroniclesMoment({
          runtime,
          sha: expanded.leitmotifSha,
          resolveUri: () => uri,
          audioBlocked,
        });
      }
    }
  }, [expanded, runtime, audioBlocked, data.portraitUriBySha, resolveAnyUri]);

  const playMoment = useCallback(
    async (row: MomentRowState, _window: "day" | "night") => {
      // Replay narration for moments is wired in a later slice; stub one-shot if a sha existed.
      void row;
      void _window;
      await playChroniclesMoment({
        runtime,
        sha: null,
        resolveUri,
        audioBlocked,
      });
    },
    [runtime, resolveUri, audioBlocked],
  );

  const playPriorTelling = useCallback(
    async (row: PriorTellingRow) => {
      if (audioBlocked) return;
      const uri = await ensureHistoryAsset({
        sha: row.assetSha,
        purpose: "tap",
        confirmCellular: async () => true,
      });
      if (!uri) {
        await reload();
        return;
      }
      await playChroniclesMoment({
        runtime,
        sha: row.assetSha,
        resolveUri: (sha) => (sha === row.assetSha ? uri : resolveUri(sha)),
        audioBlocked,
      });
      await reload();
    },
    [audioBlocked, reload, resolveUri, runtime],
  );

  const empty = data.sections.length === 0;

  return (
    <View style={[styles.root, { backgroundColor: tokens.day.bg }]}>
      <ScrollView
        contentContainerStyle={[styles.scroll, { paddingHorizontal: MARGIN }]}
        accessibilityLabel={strings.chronicle}
      >
        {empty ? (
          <Text style={styles.empty} maxFontSizeMultiplier={2}>
            {strings.chronicleLater}
          </Text>
        ) : (
          data.sections.map((section) => (
            <View key={section.homeGroveId} style={styles.section}>
              <View style={styles.header}>
                <View
                  style={[
                    styles.groveDot,
                    { backgroundColor: section.keyColor ?? MUTED },
                  ]}
                />
                <Text style={styles.groveName} maxFontSizeMultiplier={1.6}>
                  {section.groveName}
                </Text>
              </View>
              <View style={styles.grid}>
                {section.characters.map((c) => {
                  const model = data.byId.get(c.id);
                  const flipping = flipId === c.id;
                  return (
                    <View
                      key={c.id}
                      style={{ width: cardWidth, marginBottom: GAP }}
                    >
                      <SimpleCard
                        width={cardWidth}
                        state={flipping ? "met" : c.simpleState}
                        gold={model?.gold}
                        name={c.name}
                        portraitUri={model?.portraitUri}
                        groveKeyColor={resolveKeyColor(c.homeGroveKey)}
                        reduceMotion={reduceMotion}
                        onPress={
                          c.simpleState === "notMetGrid"
                            ? undefined
                            : () => void onOpen(c.id, c.simpleState)
                        }
                      />
                    </View>
                  );
                })}
              </View>
            </View>
          ))
        )}
      </ScrollView>

      {expanded ? (
        <View style={styles.expandLayer} pointerEvents="box-none">
          <Pressable
            style={styles.backdrop}
            onPress={onClose}
            accessibilityLabel="Close card"
          />
          <Animated.View style={[styles.expandCard, expandStyle]}>
            <FullCard
              model={expanded}
              reduceMotion={reduceMotion}
              sheenActive={expandedId != null}
              audioBlocked={audioBlocked}
              onClose={onClose}
              onPlayLeitmotif={() => void playLeitmotif()}
              onReplayMoment={(row, window) => void playMoment(row, window)}
              onPlayPriorTelling={(row) => void playPriorTelling(row)}
            />
          </Animated.View>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  scroll: { paddingTop: 12, paddingBottom: 40 },
  empty: {
    fontFamily: brandFont,
    fontSize: 16,
    lineHeight: 24,
    color: tokens.day.textMuted,
    marginTop: 24,
  },
  section: { marginBottom: 20 },
  header: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginBottom: 12,
  },
  groveDot: {
    width: 14,
    height: 14,
    borderRadius: 7,
  },
  groveName: {
    fontFamily: brandFont,
    fontSize: 18,
    color: tokens.day.text,
  },
  grid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: GAP,
  },
  expandLayer: {
    ...StyleSheet.absoluteFill,
    justifyContent: "center",
    alignItems: "center",
    zIndex: 20,
  },
  backdrop: {
    ...StyleSheet.absoluteFill,
    backgroundColor: "rgba(27,42,51,0.45)",
  },
  expandCard: {
    zIndex: 21,
  },
});
