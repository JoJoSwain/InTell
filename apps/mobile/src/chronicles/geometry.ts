/**
 * ADR 0011 card geometry — every size from the 360×504 design, scaled by width.
 */
import { cream, deepBlue, ink, surface } from "../ui/tokens";

export const DESIGN_WIDTH = 360;
export const DESIGN_HEIGHT = 504;
/** Simple / full card aspect (5:7 → height = 1.4 × width). */
export const CARD_ASPECT = DESIGN_HEIGHT / DESIGN_WIDTH;

export type SimpleCardMetrics = {
  width: number;
  height: number;
  radius: number;
  outline: number;
  offsetLine: number;
  offsetInset: number;
  artInset: number;
  artRadius: number;
  groveDot: number;
};

export type FullCardMetrics = {
  width: number;
  height: number;
  scale: number;
  radius: number;
  outline: number;
  offsetLine: number;
  offsetInset: number;
  noteButton: number;
  nameSize: number;
  artInset: number;
  /** Design height 156 at 360 wide. */
  artHeight: number;
  artOutline: number;
  typeSize: number;
  panelRadius: number;
  descriptionSize: number;
  descriptionLineHeight: number;
  fieldNoteSize: number;
  fieldNoteLineHeight: number;
  momentRow: number;
  sunMoon: number;
  tiesChip: number;
  tiesDot: number;
};

/** Design-space → card-width scale. */
export function cardScale(width: number): number {
  return width / DESIGN_WIDTH;
}

/** Simple-card proportions (ADR 0011 §8). */
export function simpleCardMetrics(width: number): SimpleCardMetrics {
  const w = width;
  const height = w * CARD_ASPECT;
  const radius = 0.067 * w;
  const outline = Math.max(1.25, 0.007 * w);
  const offsetLine = Math.max(0.75, 0.0028 * w);
  const offsetInset = Math.max(3, 0.028 * w);
  const artInset = offsetInset + 0.02 * w;
  const artRadius = Math.max(1.5, radius - artInset);
  const groveDot = 0.2 * w;
  return {
    width: w,
    height,
    radius,
    outline,
    offsetLine,
    offsetInset,
    artInset,
    artRadius,
    groveDot,
  };
}

/** Full-detail card metrics from design size, scaled by width (ADR 0011 §3). */
export function fullCardMetrics(width: number): FullCardMetrics {
  const scale = cardScale(width);
  const height = width * CARD_ASPECT;
  return {
    width,
    height,
    scale,
    radius: 24 * scale,
    outline: 2.5 * scale,
    offsetLine: 1 * scale,
    offsetInset: 5 * scale,
    noteButton: 44 * scale,
    nameSize: 30 * scale,
    artInset: 16 * scale,
    artHeight: 156 * scale,
    artOutline: 2 * scale,
    typeSize: 13 * scale,
    panelRadius: 14 * scale,
    descriptionSize: 13 * scale,
    descriptionLineHeight: 17 * scale,
    fieldNoteSize: 13.5 * scale,
    fieldNoteLineHeight: 17 * scale,
    momentRow: 24 * scale,
    sunMoon: 12 * scale,
    tiesChip: 24 * scale,
    tiesDot: 22 * scale,
  };
}

export const GOLD = "#B98A2E";
export const DEEP_BLUE = deepBlue;
export const BEIGE = cream;
export const PANEL = surface;
export const MUTED = "#8FA4B0";
export const BRICK = "#763329";
export const INK = ink;
