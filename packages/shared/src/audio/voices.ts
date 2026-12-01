import {
  VOICE_SLOT_ACCENTS,
  VOICE_SLOT_BEDS,
  VOICE_SLOT_CHORD,
  VOICE_SLOT_MOMENT,
  VOICE_SLOT_NARRATION,
  VOICE_SLOT_SPARE,
  VOICE_SLOT_STEMS,
} from "./soundFeatures";

export type VoiceKind =
  | "narration"
  | "teaser"
  | "stem"
  | "bed"
  | "accent"
  | "chord"
  /** @deprecated SOUND-V2 — alias of chord */
  | "beacon"
  | "moment";

export type VoiceRequest = { kind: VoiceKind; id: string };

export type AllocatedVoices = {
  granted: string[];
  denied: string[];
};

type BudgetKind = Exclude<VoiceKind, "beacon" | "teaser" | "narration">;

function budgetKind(kind: VoiceKind): VoiceKind {
  return kind === "beacon" ? "chord" : kind;
}

/**
 * Allocate within the 12-voice budget. During cue crossfade, accents and
 * chord are paused (denied). `beacon` requests count as chord.
 */
export function allocateVoices(
  requests: readonly VoiceRequest[],
  crossfading: boolean,
): AllocatedVoices {
  const caps: Record<BudgetKind, number> = {
    stem: VOICE_SLOT_STEMS,
    bed: VOICE_SLOT_BEDS,
    accent: VOICE_SLOT_ACCENTS,
    chord: VOICE_SLOT_CHORD,
    moment: VOICE_SLOT_MOMENT,
  };
  const used: Record<BudgetKind, number> = {
    stem: 0,
    bed: 0,
    accent: 0,
    chord: 0,
    moment: 0,
  };
  // narration and teaser share the story slot
  let storyUsed = 0;
  let spare = VOICE_SLOT_SPARE;
  const granted: string[] = [];
  const denied: string[] = [];

  for (const req of requests) {
    const kind = budgetKind(req.kind);
    if (crossfading && (kind === "accent" || kind === "chord")) {
      denied.push(req.id);
      continue;
    }
    if (kind === "narration" || kind === "teaser") {
      if (storyUsed < VOICE_SLOT_NARRATION) {
        storyUsed++;
        granted.push(req.id);
      } else if (spare > 0) {
        spare--;
        granted.push(req.id);
      } else {
        denied.push(req.id);
      }
      continue;
    }
    const slot = kind as BudgetKind;
    if (used[slot] < caps[slot]) {
      used[slot]++;
      granted.push(req.id);
    } else if (spare > 0) {
      spare--;
      granted.push(req.id);
    } else {
      denied.push(req.id);
    }
  }
  return { granted, denied };
}
