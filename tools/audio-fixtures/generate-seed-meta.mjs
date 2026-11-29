/**
 * Deterministic seed tones + M7 local test kit → supabase/seed-media.json.
 *
 * Legacy narrations/beds/stems/hush: synthetic WAV (unchanged M2 path).
 * M7 kit (wind/water/birds, 4 stems, motifs, beacon, accent): AAC @ 44.1 kHz.
 *   - Committed binaries live in tools/audio-fixtures/m7-kit/ (CI-stable shas).
 *   - Set M7_KIT_REGENERATE=1 to rebuild kit AAC via ffmpeg loudnorm.
 *
 * Seed/CI/local only — never published to hosted staging, never Replaceplace content.
 */
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  encodeAacLoudnorm,
  sha256,
  synthAccent,
  synthBeacon,
  synthBirds,
  synthMotif,
  synthStem,
  synthWater,
  synthWind,
  writeWav,
} from "./m7-kit-synth.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const OUT_DIR = path.resolve(__dirname, "seed-tones");
const KIT_DIR = path.resolve(__dirname, "m7-kit");
const META_PATH = path.resolve(__dirname, "../../supabase/seed-media.json");

function tone(durationSec, sampleRate, channels, hz) {
  const n = Math.floor(durationSec * sampleRate);
  const samples = new Float64Array(n * channels);
  for (let i = 0; i < n; i++) {
    const v = Math.sin(2 * Math.PI * hz * (i / sampleRate)) * 0.2;
    for (let c = 0; c < channels; c++) samples[i * channels + c] = v;
  }
  return samples;
}

const LEGACY_SPECS = [
  { key: "narration_frag1", file: "narration_frag1.wav", kind: "narration", hz: 220, dur: 2, ch: 1, sr: 44100, lufs: -16 },
  { key: "narration_frag2", file: "narration_frag2.wav", kind: "narration", hz: 233, dur: 2, ch: 1, sr: 44100, lufs: -16 },
  { key: "narration_frag3", file: "narration_frag3.wav", kind: "narration", hz: 247, dur: 2, ch: 1, sr: 44100, lufs: -16 },
  { key: "narration_frag4", file: "narration_frag4.wav", kind: "narration", hz: 262, dur: 2, ch: 1, sr: 44100, lufs: -16 },
  { key: "narration_frag5", file: "narration_frag5.wav", kind: "narration", hz: 277, dur: 2, ch: 1, sr: 44100, lufs: -16 },
  { key: "narration_frag6", file: "narration_frag6.wav", kind: "narration", hz: 294, dur: 2, ch: 1, sr: 44100, lufs: -16 },
  { key: "narration_frag7", file: "narration_frag7.wav", kind: "narration", hz: 311, dur: 2, ch: 1, sr: 44100, lufs: -16 },
  { key: "narration_frag8", file: "narration_frag8.wav", kind: "narration", hz: 330, dur: 2, ch: 1, sr: 44100, lufs: -16 },
  { key: "narration_frag9", file: "narration_frag9.wav", kind: "narration", hz: 349, dur: 2, ch: 1, sr: 44100, lufs: -16 },
  { key: "narration_frag10", file: "narration_frag10.wav", kind: "narration", hz: 370, dur: 2, ch: 1, sr: 44100, lufs: -16 },
  { key: "narration_frag10_rev2", file: "narration_frag10_rev2.wav", kind: "narration", hz: 392, dur: 2, ch: 1, sr: 44100, lufs: -16 },
  { key: "bed_marsh", file: "bed_marsh.wav", kind: "sfx_bed", hz: 110, dur: 4, ch: 2, sr: 22050, lufs: -30, loop: true },
  { key: "bed_urban", file: "bed_urban.wav", kind: "sfx_bed", hz: 98, dur: 4, ch: 2, sr: 22050, lufs: -30, loop: true },
  { key: "oneshot_marsh_1", file: "oneshot_marsh_1.wav", kind: "sfx_oneshot", hz: 880, dur: 0.3, ch: 1, sr: 44100, lufs: -24 },
  { key: "oneshot_marsh_2", file: "oneshot_marsh_2.wav", kind: "sfx_oneshot", hz: 988, dur: 0.3, ch: 1, sr: 44100, lufs: -24 },
  { key: "oneshot_urban_1", file: "oneshot_urban_1.wav", kind: "sfx_oneshot", hz: 440, dur: 0.25, ch: 1, sr: 44100, lufs: -24 },
  { key: "oneshot_urban_2", file: "oneshot_urban_2.wav", kind: "sfx_oneshot", hz: 523, dur: 0.25, ch: 1, sr: 44100, lufs: -24 },
  { key: "stem_default_base", file: "stem_default_base.wav", kind: "music_stem", hz: 130.81, dur: 8, ch: 2, sr: 44100, lufs: -23, loop: true },
  { key: "stem_default_layer", file: "stem_default_layer.wav", kind: "music_stem", hz: 196, dur: 8, ch: 2, sr: 44100, lufs: -23, loop: true },
  { key: "stem_branch_base", file: "stem_branch_base.wav", kind: "music_stem", hz: 146.83, dur: 8, ch: 2, sr: 44100, lufs: -23, loop: true },
  { key: "stem_branch_layer", file: "stem_branch_layer.wav", kind: "music_stem", hz: 220, dur: 8, ch: 2, sr: 44100, lufs: -23, loop: true },
  { key: "hush_listen", file: "hush_listen.wav", kind: "voice_cue", hz: 180, dur: 1, ch: 1, sr: 44100, lufs: -18 },
];

/** @type {Array<{
 *   key: string, file: string, kind: string, lufs: number, bitrate: number,
 *   ch: number, sr: number, dur: number, loop?: boolean, seed: number,
 *   synth: 'wind'|'water'|'birds'|'stem'|'motif_day'|'motif_night'|'beacon'|'accent',
 *   stem?: { hz: number, partials: [number, number][] }
 * }>} */
const M7_KIT_SPECS = [
  { key: "bed_wind", file: "bed_wind.m4a", kind: "sfx_bed", lufs: -30, bitrate: 128, ch: 2, sr: 44100, dur: 20, loop: true, seed: 101, synth: "wind" },
  { key: "bed_water", file: "bed_water.m4a", kind: "sfx_bed", lufs: -30, bitrate: 128, ch: 2, sr: 44100, dur: 20, loop: true, seed: 102, synth: "water" },
  { key: "bed_birds", file: "bed_birds.m4a", kind: "sfx_bed", lufs: -30, bitrate: 128, ch: 2, sr: 44100, dur: 24, loop: true, seed: 103, synth: "birds" },
  {
    key: "stem_m7_foundation",
    file: "stem_m7_foundation.m4a",
    kind: "music_stem",
    lufs: -23,
    bitrate: 160,
    ch: 2,
    sr: 44100,
    dur: 8,
    loop: true,
    seed: 201,
    synth: "stem",
    stem: { hz: 110, partials: [[1, 0.35], [2, 0.12]] },
  },
  {
    key: "stem_m7_texture",
    file: "stem_m7_texture.m4a",
    kind: "music_stem",
    lufs: -23,
    bitrate: 160,
    ch: 2,
    sr: 44100,
    dur: 8,
    loop: true,
    seed: 202,
    synth: "stem",
    stem: { hz: 164.81, partials: [[1, 0.22], [3, 0.1]] },
  },
  {
    key: "stem_m7_melody",
    file: "stem_m7_melody.m4a",
    kind: "music_stem",
    lufs: -23,
    bitrate: 160,
    ch: 2,
    sr: 44100,
    dur: 8,
    loop: true,
    seed: 203,
    synth: "stem",
    stem: { hz: 220, partials: [[1, 0.28], [2, 0.08]] },
  },
  {
    key: "stem_m7_branch",
    file: "stem_m7_branch.m4a",
    kind: "music_stem",
    lufs: -23,
    bitrate: 160,
    ch: 2,
    sr: 44100,
    dur: 8,
    loop: true,
    seed: 204,
    synth: "stem",
    stem: { hz: 293.66, partials: [[1, 0.2], [2, 0.1], [4, 0.05]] },
  },
  { key: "motif_day", file: "motif_day.m4a", kind: "music_moment", lufs: -20, bitrate: 160, ch: 2, sr: 44100, dur: 3, seed: 301, synth: "motif_day" },
  { key: "motif_night", file: "motif_night.m4a", kind: "music_moment", lufs: -20, bitrate: 160, ch: 2, sr: 44100, dur: 3.2, seed: 302, synth: "motif_night" },
  { key: "beacon_loop", file: "beacon_loop.m4a", kind: "beacon", lufs: -30, bitrate: 96, ch: 1, sr: 44100, dur: 4, loop: true, seed: 401, synth: "beacon" },
  // 1.0 s total so loudnorm can integrate; audible chirp is still short.
  { key: "accent_forest", file: "accent_forest.m4a", kind: "sfx_oneshot", lufs: -24, bitrate: 128, ch: 1, sr: 44100, dur: 1.0, seed: 501, synth: "accent" },
];

/** Tiny synthetic landcover for demo Farmington (no real NLCD). */
const LANDCOVER_JSON = {
  h3Resolution: 9,
  center: { lat: 40.96122, lng: -111.92896 },
  source: "M7-A1 synthetic test grid (local/CI only — not NLCD, not Replaceplace content)",
  cells: {
    "8926968ee27ffff": 41,
    "8926968ee23ffff": 41,
    "8926968ee2fffff": 41,
    "8926968e85bffff": 41,
    "8926968e853ffff": 90,
    "8926968e8cbffff": 90,
    "8926968ee37ffff": 42,
    "8926968ee33ffff": 42,
    "8926968ee3bffff": 21,
    "8926968ee2bffff": 21,
    "8926968ea93ffff": 71,
    "8926968ea97ffff": 71,
    "8926968e84bffff": 52,
    "8926968e843ffff": 52,
    "8926968e857ffff": 41,
    "8926968e8cfffff": 90,
    "8926968e8c3ffff": 41,
    "8926968e8dbffff": 41,
    "8926968eeafffff": 41,
  },
};

function pcmForKit(spec) {
  switch (spec.synth) {
    case "wind":
      return synthWind(spec.dur, spec.sr, spec.ch, spec.seed);
    case "water":
      return synthWater(spec.dur, spec.sr, spec.ch, spec.seed);
    case "birds":
      return synthBirds(spec.dur, spec.sr, spec.ch, spec.seed);
    case "stem":
      return synthStem(
        spec.dur,
        spec.sr,
        spec.ch,
        spec.seed,
        spec.stem.hz,
        spec.stem.partials,
      );
    case "motif_day":
      return synthMotif(spec.dur, spec.sr, spec.ch, spec.seed, [392, 440, 523.25, 440]);
    case "motif_night":
      return synthMotif(spec.dur, spec.sr, spec.ch, spec.seed, [293.66, 349.23, 392, 349.23]);
    case "beacon":
      return synthBeacon(spec.dur, spec.sr, spec.seed);
    case "accent":
      return synthAccent(spec.dur, spec.sr, spec.seed);
    default:
      throw new Error(`unknown synth ${spec.synth}`);
  }
}

function regenerateKitAsset(spec) {
  const samples = pcmForKit(spec);
  const wav = writeWav(samples, spec.sr, spec.ch);
  const { buffer, measured } = encodeAacLoudnorm(wav, {
    targetLufs: spec.lufs,
    bitrateKbps: spec.bitrate,
    channels: spec.ch,
    sampleRate: spec.sr,
  });
  const kitPath = path.join(KIT_DIR, spec.file);
  fs.writeFileSync(kitPath, buffer);
  const metaSidecar = {
    measured_lufs: measured.input_i,
    measured_true_peak_dbtp: measured.input_tp,
    measured_lra: measured.input_lra,
    target_lufs: spec.lufs,
  };
  fs.writeFileSync(
    path.join(KIT_DIR, spec.file.replace(/\.m4a$/, ".loudness.json")),
    JSON.stringify(metaSidecar, null, 2) + "\n",
  );
  return { buffer, measured };
}

fs.mkdirSync(OUT_DIR, { recursive: true });
fs.mkdirSync(KIT_DIR, { recursive: true });

const assets = {};
const regenerateKit = process.env.M7_KIT_REGENERATE === "1";

for (const spec of LEGACY_SPECS) {
  const samples = tone(spec.dur, spec.sr, spec.ch, spec.hz);
  const buf = writeWav(samples, spec.sr, spec.ch);
  const filePath = path.join(OUT_DIR, spec.file);
  fs.writeFileSync(filePath, buf);
  const sha = crypto.createHash("sha256").update(buf).digest("hex");
  const duration_ms = Math.round(spec.dur * 1000);
  assets[spec.key] = {
    file: spec.file,
    kind: spec.kind,
    sha256: sha,
    ext: "wav",
    bytes: buf.length,
    duration_ms,
    channels: spec.ch,
    sample_rate: spec.sr,
    loudness_lufs: spec.lufs,
    loop_start_ms: spec.loop ? 0 : null,
    loop_end_ms: spec.loop ? duration_ms : null,
    staging_path: `staging-audio/${sha}.wav`,
  };
}

for (const spec of M7_KIT_SPECS) {
  const kitPath = path.join(KIT_DIR, spec.file);
  let buffer;
  let measuredLufs = spec.lufs;
  let measuredTp = null;

  if (regenerateKit || !fs.existsSync(kitPath)) {
    console.log(`M7 kit encode: ${spec.key}`);
    const { buffer: buf, measured } = regenerateKitAsset(spec);
    buffer = buf;
    measuredLufs = measured.input_i;
    measuredTp = measured.input_tp;
  } else {
    buffer = fs.readFileSync(kitPath);
    const side = path.join(KIT_DIR, spec.file.replace(/\.m4a$/, ".loudness.json"));
    if (fs.existsSync(side)) {
      const j = JSON.parse(fs.readFileSync(side, "utf8"));
      measuredLufs = j.measured_lufs ?? measuredLufs;
      measuredTp = j.measured_true_peak_dbtp ?? null;
    }
  }

  fs.writeFileSync(path.join(OUT_DIR, spec.file), buffer);
  const sha = sha256(buffer);
  const duration_ms = Math.round(spec.dur * 1000);
  assets[spec.key] = {
    file: spec.file,
    kind: spec.kind,
    sha256: sha,
    ext: "m4a",
    bytes: buffer.length,
    duration_ms,
    channels: spec.ch,
    sample_rate: spec.sr,
    bitrate_kbps: spec.bitrate,
    loudness_lufs: measuredLufs,
    true_peak_dbtp: measuredTp,
    loop_start_ms: spec.loop ? 0 : null,
    loop_end_ms: spec.loop ? duration_ms : null,
    staging_path: `staging-audio/${sha}.m4a`,
    kit: "m7-local-test",
  };
}

const landcoverText = JSON.stringify(LANDCOVER_JSON) + "\n";
const landcoverBuf = Buffer.from(landcoverText, "utf8");
const landcoverSha = sha256(landcoverBuf);
const landcoverFile = "landcover-wasatch-front.json";
fs.writeFileSync(path.join(KIT_DIR, landcoverFile), landcoverBuf);
fs.writeFileSync(path.join(OUT_DIR, landcoverFile), landcoverBuf);

const meta = {
  generatedAt: "1970-01-01T00:00:00.000Z",
  deterministic: true,
  notes:
    "Synthetic test media for local/CI seed only. M7 kit AAC is not Replaceplace content and must never be published to hosted staging. Legacy tones remain WAV; M7 kit is AAC @ 44.1 kHz.",
  assets,
  landcover: {
    file: landcoverFile,
    sha256: landcoverSha,
    bytes: landcoverBuf.length,
    h3Resolution: LANDCOVER_JSON.h3Resolution,
    regionSlug: "wasatch-front",
    staging_path: `staging-audio/landcover/wasatch-front/${landcoverSha}.json`,
    source: LANDCOVER_JSON.source,
  },
};

fs.writeFileSync(META_PATH, JSON.stringify(meta, null, 2) + "\n");
console.log(
  `Wrote ${Object.keys(assets).length} assets + landcover → ${META_PATH}` +
    (regenerateKit ? " (kit regenerated)" : " (kit from committed m7-kit/)"),
);
