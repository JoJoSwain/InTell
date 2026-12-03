import { useState } from "react";
import {
  Image,
  Pressable,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from "react-native";
import { brandFont } from "../ui/fonts";
import {
  BEIGE,
  DEEP_BLUE,
  GOLD,
  INK,
  MUTED,
  PANEL,
  fullCardMetrics,
} from "./geometry";
import { MomentsRows } from "./MomentsRows";
import { PriorTellingsRows } from "./PriorTellingsRows";
import type { PriorTellingGroup, PriorTellingRow } from "./priorTellings";
import { Sheen } from "./Sheen";
import { TiesChips } from "./TiesChips";
import { TypeLine, type TypeLineVariant } from "./TypeLine";
import type { MomentRowState, TiesChipState } from "./state";

export type FullCardModel = {
  id: string;
  name: string;
  role: string;
  groveName: string;
  description: string;
  fieldNote: string | null;
  portraitUri: string | null;
  portraitAlt: string;
  keyColor: string;
  gold: boolean;
  leitmotifSha: string | null;
  moments: MomentRowState[];
  priorTellings: PriorTellingGroup[];
  ties: TiesChipState[];
};

type Props = {
  model: FullCardModel;
  /** Override width; default 95% screen. */
  width?: number;
  reduceMotion?: boolean;
  sheenActive?: boolean;
  audioBlocked?: boolean;
  typeVariant?: TypeLineVariant;
  showTypeVariantLabel?: boolean;
  onClose?: () => void;
  onPlayLeitmotif?: () => void;
  onReplayMoment?: (row: MomentRowState, window: "day" | "night") => void;
  onPlayPriorTelling?: (row: PriorTellingRow) => void;
};

export function FullCard(props: Props) {
  const { width: screenW } = useWindowDimensions();
  const width = props.width ?? screenW * 0.95;
  const m = fullCardMetrics(width);
  const outline = props.model.gold ? GOLD : DEEP_BLUE;
  const [pressed, setPressed] = useState(false);
  const audioBlocked = props.audioBlocked === true;
  const noteColor = props.model.keyColor || MUTED;

  return (
    <View
      style={[
        styles.root,
        {
          width: m.width,
          borderRadius: m.radius,
          borderWidth: m.outline,
          borderColor: outline,
          backgroundColor: BEIGE,
        },
      ]}
      accessibilityLabel={`${props.model.name} Chronicles card`}
    >
      <View
        pointerEvents="none"
        style={[
          styles.offset,
          {
            top: m.offsetInset,
            left: m.offsetInset,
            right: m.offsetInset,
            bottom: m.offsetInset,
            borderRadius: Math.max(1.5, m.radius - m.offsetInset),
            borderWidth: m.offsetLine,
            borderColor: outline,
          },
        ]}
      />
      <Sheen
        active={props.sheenActive !== false}
        reduceMotion={props.reduceMotion === true}
        borderRadius={m.radius}
      />

      <View style={[styles.body, { padding: m.artInset * 0.75 }]}>
        <View style={styles.topRow}>
          <Pressable
            onPressIn={() => setPressed(true)}
            onPressOut={() => setPressed(false)}
            onPress={() => {
              if (!audioBlocked) props.onPlayLeitmotif?.();
            }}
            disabled={audioBlocked}
            accessibilityRole="button"
            accessibilityLabel={`Play ${props.model.name}'s theme`}
            accessibilityHint={audioBlocked ? "Available after the story" : undefined}
            accessibilityState={{ disabled: audioBlocked }}
            style={[
              styles.noteBtn,
              {
                width: m.noteButton,
                height: m.noteButton,
                borderRadius: m.noteButton / 2,
                backgroundColor: noteColor,
                opacity: audioBlocked ? 0.4 : 1,
                transform: [{ translateY: pressed && !audioBlocked ? 2 : 0 }],
              },
            ]}
          >
            <Text style={[styles.noteGlyph, { fontSize: m.noteButton * 0.45 }]}>♪</Text>
          </Pressable>
          {props.onClose ? (
            <Pressable
              onPress={props.onClose}
              accessibilityRole="button"
              accessibilityLabel="Close card"
              hitSlop={12}
            >
              <Text style={styles.close}>Close</Text>
            </Pressable>
          ) : null}
        </View>

        <Text
          style={[
            styles.name,
            {
              fontSize: m.nameSize,
              lineHeight: m.nameSize * 1.1,
            },
          ]}
          numberOfLines={1}
          adjustsFontSizeToFit
          minimumFontScale={0.55}
          maxFontSizeMultiplier={1.3}
        >
          {props.model.name}
        </Text>

        <View
          style={[
            styles.art,
            {
              marginTop: 8,
              height: m.artHeight,
              borderWidth: m.artOutline,
              borderColor: outline,
              // Square corners (ADR 0011 §3) — no borderRadius.
            },
          ]}
        >
          {props.model.portraitUri ? (
            <Image
              source={{ uri: props.model.portraitUri }}
              style={StyleSheet.absoluteFill}
              accessibilityLabel={props.model.portraitAlt}
              accessibilityIgnoresInvertColors
            />
          ) : (
            <View
              style={[StyleSheet.absoluteFill, styles.artPh]}
              accessibilityLabel={props.model.portraitAlt}
            />
          )}
        </View>

        <View style={{ marginTop: 10 }}>
          <TypeLine
            role={props.model.role || "Character"}
            groveName={props.model.groveName}
            fontSize={m.typeSize}
            variant={props.typeVariant ?? "fauxBold"}
            showVariantLabel={props.showTypeVariantLabel}
          />
        </View>

        <View
          style={[
            styles.panel,
            {
              marginTop: 10,
              borderRadius: m.panelRadius,
              paddingVertical: 10,
              paddingHorizontal: 12,
            },
          ]}
        >
          <Text
            style={[
              styles.description,
              {
                fontSize: m.descriptionSize,
                lineHeight: m.descriptionLineHeight,
              },
            ]}
            numberOfLines={3}
            maxFontSizeMultiplier={1.5}
          >
            {props.model.description}
          </Text>
          <Text
            style={[
              styles.fieldNote,
              {
                fontSize: m.fieldNoteSize,
                lineHeight: m.fieldNoteLineHeight,
                color: props.model.fieldNote ? DEEP_BLUE : MUTED,
              },
            ]}
            numberOfLines={2}
            maxFontSizeMultiplier={1.5}
          >
            {props.model.fieldNote
              ? `“${props.model.fieldNote}”`
              : " · · · "}
          </Text>
          <MomentsRows
            rows={props.model.moments}
            rowHeight={m.momentRow}
            markSize={m.sunMoon}
            audioBlocked={audioBlocked}
            onReplay={(row, window) => props.onReplayMoment?.(row, window)}
          />
          <PriorTellingsRows
            groups={props.model.priorTellings}
            rowHeight={Math.max(44, m.momentRow)}
            markSize={m.sunMoon}
            audioBlocked={audioBlocked}
            onPlay={(row) => props.onPlayPriorTelling?.(row)}
          />
          <TiesChips
            chips={props.model.ties}
            chipHeight={m.tiesChip}
            dotSize={m.tiesDot}
          />
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    overflow: "hidden",
    shadowColor: "#142838",
    shadowOpacity: 0.22,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 8 },
    elevation: 6,
  },
  offset: { position: "absolute" },
  body: { zIndex: 1 },
  topRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  noteBtn: {
    alignItems: "center",
    justifyContent: "center",
    shadowColor: "#1B2A33",
    shadowOpacity: 0.28,
    shadowRadius: 5,
    shadowOffset: { width: 0, height: 3 },
    elevation: 3,
  },
  noteGlyph: { color: "#FFFFFF", fontWeight: "600" },
  close: {
    fontFamily: brandFont,
    fontSize: 14,
    color: DEEP_BLUE,
  },
  name: {
    fontFamily: brandFont,
    color: INK,
    marginTop: 4,
  },
  art: {
    width: "100%",
    backgroundColor: "#E8DFD0",
    overflow: "hidden",
  },
  artPh: { backgroundColor: "#D9CFBE" },
  panel: {
    backgroundColor: PANEL,
    gap: 8,
  },
  description: {
    fontFamily: brandFont,
    color: INK,
  },
  fieldNote: {
    fontFamily: brandFont,
    fontStyle: "italic",
  },
});
