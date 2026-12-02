/**
 * Engine-side voice instance ids. Director/diff keep stable logical ids
 * (`music:{cue}`, `chord:{frag}:{sha8}`); the engine mints a unique
 * incarnation so a fading instance can coexist with a remount.
 *
 * Format: `{logical}#{n}` and stems `{logical}-stem-{i}#{n}`.
 */

export type VoiceIncarnation = {
  /** Unique instance id for the group or chord voice. */
  readonly id: string;
  /** Sequence number (1-based) for this logical id. */
  readonly seq: number;
  /** Stem instance id for a loop-group slot. */
  stemId(index: number): string;
};

/** Strip a trailing `#{n}` incarnation suffix, if present. */
export function logicalVoiceId(id: string): string {
  const hash = id.lastIndexOf("#");
  if (hash <= 0) return id;
  const suffix = id.slice(hash + 1);
  if (/^\d+$/.test(suffix)) return id.slice(0, hash);
  return id;
}

export function mintVoiceIncarnation(
  logicalId: string,
  seq: number,
): VoiceIncarnation {
  if (!Number.isInteger(seq) || seq < 1) {
    throw new Error(`voice incarnation seq must be a positive integer (got ${seq})`);
  }
  const id = `${logicalId}#${seq}`;
  return {
    id,
    seq,
    stemId(index: number): string {
      return `${logicalId}-stem-${index}#${seq}`;
    },
  };
}

/** Mutable counter map: logical id → last minted seq. */
export function nextIncarnationSeq(
  counters: Map<string, number>,
  logicalId: string,
): number {
  const n = (counters.get(logicalId) ?? 0) + 1;
  counters.set(logicalId, n);
  return n;
}
