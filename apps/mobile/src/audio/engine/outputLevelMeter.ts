/** Rolling window for diag `out=` (listening pass). */
export const OUTPUT_LEVEL_WINDOW_MS = 1_500;

/** Below this RMS, a slice counts as silence. */
const SILENCE_RMS = 1e-8;

type Slice = {
  atMs: number;
  sumSq: number;
  samples: number;
};

/**
 * Master-bus level over a rolling ~1.5 s window. Reports −100 dB only when
 * every slice in the window is silent (avoids `out=-100` between phrases).
 */
export class RollingOutputLevelMeter {
  private slices: Slice[] = [];

  /** Push one Analyser time-domain buffer (or a synthetic test buffer). */
  pushTimeDomain(atMs: number, buf: ArrayLike<number>): number {
    let sumSq = 0;
    const n = buf.length;
    for (let i = 0; i < n; i += 1) {
      const s = buf[i] ?? 0;
      sumSq += s * s;
    }
    this.slices.push({ atMs, sumSq, samples: Math.max(1, n) });
    const cutoff = atMs - OUTPUT_LEVEL_WINDOW_MS;
    while (this.slices.length > 0 && (this.slices[0]?.atMs ?? 0) < cutoff) {
      this.slices.shift();
    }
    return this.levelDb();
  }

  /** Current window level in dBFS, or −100 when the whole window is silent. */
  levelDb(): number {
    if (this.slices.length === 0) return -100;
    let sumSq = 0;
    let samples = 0;
    let anyLoud = false;
    for (const slice of this.slices) {
      sumSq += slice.sumSq;
      samples += slice.samples;
      const rms = Math.sqrt(slice.sumSq / slice.samples);
      if (rms > SILENCE_RMS) anyLoud = true;
    }
    if (!anyLoud) return -100;
    const rms = Math.sqrt(sumSq / Math.max(1, samples));
    if (rms <= SILENCE_RMS) return -100;
    return 20 * Math.log10(rms);
  }

  clear(): void {
    this.slices = [];
  }
}
