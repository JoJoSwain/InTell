/**
 * Dev gallery + deep link: intell://dev/chronicles?met=<id>&ending=0|1&new=0|1
 */
import { useLocalSearchParams } from "expo-router";
import { ScrollView, StyleSheet, Text, View, useWindowDimensions } from "react-native";
import { keyColor } from "@intell/shared";
import { ChroniclesScreen } from "../../src/chronicles/ChroniclesScreen";
import { FullCard, type FullCardModel } from "../../src/chronicles/FullCard";
import { SimpleCard } from "../../src/chronicles/SimpleCard";
import { TypeLine, type TypeLineVariant } from "../../src/chronicles/TypeLine";
import { buildMomentRow, buildTiesChip } from "../../src/chronicles/state";
import { brandFont } from "../../src/ui/fonts";
import { tokens } from "../../src/ui/tokens";

const ALLOW =
  __DEV__ || process.env.EXPO_PUBLIC_AUDIO_SPIKE === "1";

function demoModel(overrides: Partial<FullCardModel> = {}): FullCardModel {
  return {
    id: "demo",
    name: "River",
    role: "Guide",
    groveName: "Home Grove",
    description:
      "A walker who listens first, then speaks the place back to you.",
    fieldNote: null,
    portraitUri: null,
    portraitAlt: "River portrait placeholder",
    keyColor: keyColor("E minor") ?? "#817437",
    gold: false,
    leitmotifSha: null,
    moments: [
      buildMomentRow({
        slot: 1,
        fragmentId: "h1",
        title: "First meeting",
        teaser: "t",
        retired: false,
        revealed: true,
        completions: [{ fragment_id: "h1", time_window: "day", on_site: 1 }],
      }),
      buildMomentRow({
        slot: 2,
        fragmentId: "h2",
        title: "Hidden",
        teaser: "t",
        retired: false,
        revealed: false,
        completions: [],
      }),
      buildMomentRow({
        slot: 3,
        fragmentId: "h3",
        title: "Waiting",
        teaser: "t",
        retired: false,
        revealed: true,
        completions: [],
      }),
    ],
    priorTellings: [],
    ties: [
      buildTiesChip({
        characterId: "t1",
        name: "Stone",
        met: true,
        keyColor: keyColor("G major"),
      }),
      buildTiesChip({
        characterId: "t2",
        name: "Wind",
        met: false,
        keyColor: null,
      }),
    ],
    ...overrides,
  };
}

export default function DevChronicles() {
  const params = useLocalSearchParams<{
    met?: string;
    ending?: string;
    new?: string;
  }>();
  const { width } = useWindowDimensions();

  if (!ALLOW) {
    return (
      <View style={styles.blocked}>
        <Text>Dev Chronicles is only available in development builds.</Text>
      </View>
    );
  }

  const metId = typeof params.met === "string" ? params.met : undefined;
  const ending = params.ending === "1";
  const isNew = params.new === "1";
  const fullW = width * 0.95;

  const variants: { id: TypeLineVariant; title: string }[] = [
    { id: "fauxBold", title: "A) faux-bold Questrial (default)" },
    {
      id: "companionMock",
      title: "B) companion weight (mock: system bold, final font pending Jordan's OK)",
    },
    { id: "noBold", title: "C) no bold — Questrial 14/18 · 0.14em" },
  ];

  return (
    <ScrollView style={styles.root} contentContainerStyle={styles.content}>
      <Text style={styles.h1} maxFontSizeMultiplier={1.4}>
        Dev · Chronicles
      </Text>
      <Text style={styles.meta}>
        intell://dev/chronicles?met=&lt;id&gt;&amp;ending=0|1&amp;new=0|1
      </Text>

      <Text style={styles.h2}>Simple states @ 80 / 110</Text>
      <View style={styles.row}>
        {([80, 110] as const).map((w) => (
          <View key={w} style={styles.col}>
            <Text style={styles.caption}>{w} · met</Text>
            <SimpleCard width={w} state="met" name="River" groveKeyColor={keyColor("E minor")} />
            <Text style={styles.caption}>{w} · new</Text>
            <SimpleCard width={w} state="new" name="River" />
            <Text style={styles.caption}>{w} · notMetGrid</Text>
            <SimpleCard width={w} state="notMetGrid" />
            <Text style={styles.caption}>{w} · notMetBubble</Text>
            <SimpleCard width={w} state="notMetBubble" />
            <Text style={styles.caption}>{w} · gold</Text>
            <SimpleCard width={w} state="met" name="River" gold groveKeyColor={keyColor("E minor")} />
          </View>
        ))}
      </View>

      <Text style={styles.h2}>Full card @ 95%</Text>
      <FullCard model={demoModel()} width={fullW} sheenActive={false} reduceMotion />
      <View style={{ height: 16 }} />
      <FullCard
        model={demoModel({
          gold: true,
          fieldNote: "Come walk with me.",
        })}
        width={fullW}
        sheenActive={false}
        reduceMotion
        audioBlocked
      />

      <Text style={styles.h2}>Bold type line options</Text>
      {variants.map((v) => (
        <View key={v.id} style={styles.typeBlock} testID={`type-line-${v.id}`}>
          <Text style={styles.caption}>{v.title}</Text>
          <View style={styles.typeCard}>
            <TypeLine
              role="Guide"
              groveName="Home Grove"
              fontSize={13 * (fullW / 360)}
              variant={v.id}
              showVariantLabel
            />
          </View>
        </View>
      ))}

      <Text style={styles.h2}>Live grid (packs + device)</Text>
      <View style={styles.live}>
        <ChroniclesScreen
          dev={
            metId
              ? { metCharacterId: metId, ending, isNew }
              : undefined
          }
        />
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: tokens.day.bg },
  content: { padding: 16, paddingBottom: 80, gap: 12 },
  blocked: { flex: 1, padding: 24, justifyContent: "center" },
  h1: { fontFamily: brandFont, fontSize: 22, color: tokens.day.text },
  h2: {
    fontFamily: brandFont,
    fontSize: 16,
    color: tokens.day.text,
    marginTop: 16,
  },
  meta: { fontSize: 12, color: tokens.day.textMuted },
  row: { flexDirection: "row", gap: 16, flexWrap: "wrap" },
  col: { gap: 8 },
  caption: { fontSize: 11, color: tokens.day.textMuted },
  typeBlock: { gap: 6 },
  typeCard: {
    backgroundColor: tokens.day.surface,
    padding: 12,
    borderRadius: 8,
  },
  live: { minHeight: 420, borderWidth: 1, borderColor: tokens.day.border },
});
