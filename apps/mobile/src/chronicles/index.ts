/** Chronicles cards — Lane A M8-B slice 1. Lane B imports SimpleCard + state for bubble. */
export { SimpleCard, type SimpleCardProps } from "./SimpleCard";
export { FullCard, type FullCardModel } from "./FullCard";
export { CardBack } from "./CardBack";
export { ChroniclesScreen } from "./ChroniclesScreen";
export {
  simpleCardMetrics,
  fullCardMetrics,
  cardScale,
  DESIGN_WIDTH,
  DESIGN_HEIGHT,
  GOLD,
  DEEP_BLUE,
  BEIGE,
} from "./geometry";
export {
  selectSimpleCardState,
  hasEndingGold,
  fieldNoteVisible,
  buildMomentRow,
  buildTiesChip,
  groupChroniclesGrid,
  type SimpleCardState,
  type MomentRowState,
  type TiesChipState,
  type GridCharacter,
  type GroveSection,
} from "./state";
export { TypeLine, type TypeLineVariant } from "./TypeLine";
export { playChroniclesMoment } from "./playMomentAudio";
export { resolveKeyColor } from "./keyColorResolve";
export { MUTED } from "./geometry";
export {
  buildPriorTellings,
  groupPriorTellings,
  type PriorTellingRow,
  type PriorTellingGroup,
  type HistoryFetchState,
} from "./priorTellings";
