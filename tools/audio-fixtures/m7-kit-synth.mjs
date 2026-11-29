/**
 * M7-A1: deterministic synthetic PCM + AAC loudnorm encode for the local test kit.
 * Seed/CI/local only — never Replaceplace content, never hosted staging.
 */
import { execFileSync, spawnSync } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

/** @param {number} seed */
export function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function writeWav(samples, sampleRate, channels) {
  const dataSize = samples.length * 2;
  const buffer = Buffer.alloc(44 + dataSize);
  buffer.write("RIFF", 0);
  buffer.writeUInt32LE(36 + dataSize, 4);
  buffer.write("WAVE", 8);
  buffer.write("fmt ", 12);
  buffer.writeUInt32LE(16, 16);
  buffer.writeUInt16LE(1, 20);
  buffer.writeUInt16LE(channels, 22);
  buffer.writeUInt32LE(sampleRate, 24);
  buffer.writeUInt32LE(sampleRate * channels * 2, 28);
  buffer.writeUInt16LE(channels * 2, 32);
  buffer.writeUInt16LE(16, 34);
  buffer.write("data", 36);
  buffer.writeUInt32LE(dataSize, 40);
  for (let i = 0; i < samples.length; i++) {
    const s = Math.max(-1, Math.min(1, samples[i] ?? 0));
    buffer.writeInt16LE((s * 32767) | 0, 44 + i * 2);
  }
  return buffer;
}

function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

/** Brown-ish noise lowpassed — wind bed. */
export function synthWind(durationSec, sampleRate, channels, seed) {
  const rng = mulberry32(seed);
  const n = Math.floor(durationSec * sampleRate);
  const samples = new Float64Array(n * channels);
  let stateL = 0;
  let stateR = 0;
  for (let i = 0; i < n; i++) {
    const whiteL = rng() * 2 - 1;
    const whiteR = rng() * 2 - 1;
    stateL = stateL * 0.97 + whiteL * 0.03;
    stateR = stateR * 0.975 + whiteR * 0.025;
    const drift = 0.85 + 0.15 * Math.sin((2 * Math.PI * i) / (sampleRate * 7));
    samples[i * channels] = clamp(stateL * 0.55 * drift, -1, 1);
    if (channels > 1) {
      samples[i * channels + 1] = clamp(stateR * 0.55 * drift, -1, 1);
    }
  }
  return samples;
}

/** Band-limited noise + slow AM — water bed. */
export function synthWater(durationSec, sampleRate, channels, seed) {
  const rng = mulberry32(seed);
  const n = Math.floor(durationSec * sampleRate);
  const samples = new Float64Array(n * channels);
  let lp = 0;
  for (let i = 0; i < n; i++) {
    const white = rng() * 2 - 1;
    lp = lp * 0.85 + white * 0.15;
    const hp = white - lp;
    const am = 0.7 + 0.3 * Math.sin((2 * Math.PI * 0.35 * i) / sampleRate);
    const v = clamp(hp * 0.45 * am, -1, 1);
    for (let c = 0; c < channels; c++) {
      const pan = c === 0 ? 0.92 : 1.08;
      samples[i * channels + c] = clamp(v * pan, -1, 1);
    }
  }
  return samples;
}

/** Quiet bed + sparse chirps — birds bed (still a loopable bed). */
export function synthBirds(durationSec, sampleRate, channels, seed) {
  const rng = mulberry32(seed);
  const n = Math.floor(durationSec * sampleRate);
  const samples = new Float64Array(n * channels);
  let noise = 0;
  const chirps = [];
  for (let k = 0; k < 14; k++) {
    chirps.push({
      at: Math.floor(rng() * n * 0.9),
      dur: Math.floor(sampleRate * (0.08 + rng() * 0.12)),
      hz: 1800 + rng() * 2200,
      amp: 0.12 + rng() * 0.1,
    });
  }
  for (let i = 0; i < n; i++) {
    noise = noise * 0.99 + (rng() * 2 - 1) * 0.01;
    let v = noise * 0.04;
    for (const ch of chirps) {
      const t = i - ch.at;
      if (t >= 0 && t < ch.dur) {
        const env = Math.sin(Math.PI * (t / ch.dur));
        v += Math.sin(2 * Math.PI * ch.hz * (t / sampleRate)) * ch.amp * env;
      }
    }
    v = clamp(v, -1, 1);
    for (let c = 0; c < channels; c++) samples[i * channels + c] = v;
  }
  return samples;
}

/** Harmonic loop stem. */
export function synthStem(durationSec, sampleRate, channels, seed, baseHz, partials) {
  const n = Math.floor(durationSec * sampleRate);
  const samples = new Float64Array(n * channels);
  for (let i = 0; i < n; i++) {
    let v = 0;
    for (const [mult, amp] of partials) {
      v += Math.sin(2 * Math.PI * baseHz * mult * (i / sampleRate)) * amp;
    }
    const trem =
      1 -
      0.04 *
        Math.sin(2 * Math.PI * (0.4 + (seed % 5) * 0.07) * (i / sampleRate));
    v = clamp(v * trem, -1, 1);
    for (let c = 0; c < channels; c++) {
      samples[i * channels + c] = v * (c === 0 ? 0.96 : 1.04);
    }
  }
  return samples;
}

/** Short motif phrase. */
export function synthMotif(durationSec, sampleRate, channels, _seed, notesHz) {
  const n = Math.floor(durationSec * sampleRate);
  const samples = new Float64Array(n * channels);
  const noteLen = Math.floor(n / notesHz.length);
  for (let ni = 0; ni < notesHz.length; ni++) {
    const hz = notesHz[ni];
    for (let t = 0; t < noteLen; t++) {
      const i = ni * noteLen + t;
      if (i >= n) break;
      const env = Math.sin(Math.PI * (t / noteLen));
      const v =
        Math.sin(2 * Math.PI * hz * (t / sampleRate)) * 0.35 * env +
        Math.sin(2 * Math.PI * hz * 2 * (t / sampleRate)) * 0.08 * env;
      for (let c = 0; c < channels; c++) {
        samples[i * channels + c] = clamp(v, -1, 1);
      }
    }
  }
  return samples;
}

/** Soft mono beacon pulse. */
export function synthBeacon(durationSec, sampleRate, seed) {
  const n = Math.floor(durationSec * sampleRate);
  const samples = new Float64Array(n);
  const hz = 520 + (seed % 40);
  for (let i = 0; i < n; i++) {
    const pulse = 0.5 + 0.5 * Math.sin((2 * Math.PI * 1.25 * i) / sampleRate);
    samples[i] = clamp(
      Math.sin(2 * Math.PI * hz * (i / sampleRate)) * 0.2 * pulse,
      -1,
      1,
    );
  }
  return samples;
}

/** Short accent oneshot (chirp in the first ~0.3 s; tiny noise floor for loudnorm). */
export function synthAccent(durationSec, sampleRate, seed) {
  const rng = mulberry32(seed ^ 0x9e3779b9);
  const n = Math.floor(durationSec * sampleRate);
  const samples = new Float64Array(n);
  const hz = 1400 + (seed % 200);
  const chirpN = Math.min(n, Math.floor(sampleRate * 0.3));
  for (let i = 0; i < n; i++) {
    let v = (rng() * 2 - 1) * 0.002;
    if (i < chirpN) {
      const env = Math.exp(-i / (sampleRate * 0.08));
      v += Math.sin(2 * Math.PI * hz * (i / sampleRate)) * 0.4 * env;
    }
    samples[i] = clamp(v, -1, 1);
  }
  return samples;
}

export function findFfmpeg() {
  try {
    execFileSync("ffmpeg", ["-version"], { stdio: ["ignore", "pipe", "pipe"] });
    return "ffmpeg";
  } catch {
    throw new Error(
      "ffmpeg not found on PATH — required to encode the M7 test kit to AAC",
    );
  }
}

function runLoudnormJson(ffmpeg, inputPath, targetLufs) {
  const r = spawnSync(
    ffmpeg,
    [
      "-hide_banner",
      "-nostats",
      "-i",
      inputPath,
      "-af",
      `loudnorm=I=${targetLufs}:TP=-1.5:LRA=11:print_format=json`,
      "-f",
      "null",
      "-",
    ],
    { encoding: "utf8" },
  );
  const stderr = String(r.stderr ?? "");
  const jsonMatch = stderr.match(/\{[\s\S]*?"input_i"[\s\S]*?\}/);
  if (!jsonMatch) {
    throw new Error("loudnorm measure failed: " + stderr.slice(-800));
  }
  return JSON.parse(jsonMatch[0]);
}

/**
 * Two-pass loudnorm → AAC @ 44.1 kHz. Returns { buffer, measured }.
 * @param {Buffer} wavBuf
 * @param {{ targetLufs: number, bitrateKbps: number, channels: number, sampleRate: number }} opts
 */
export function encodeAacLoudnorm(wavBuf, opts) {
  const ffmpeg = findFfmpeg();
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "m7-kit-"));
  const wavPath = path.join(dir, "in.wav");
  const m4aPath = path.join(dir, "out.m4a");
  try {
    fs.writeFileSync(wavPath, wavBuf);
    const I = opts.targetLufs;
    const measured = runLoudnormJson(ffmpeg, wavPath, I);
    const inputI = Number(measured.input_i);
    const canLoudnorm = Number.isFinite(inputI);

    const af = canLoudnorm
      ? `loudnorm=I=${I}:TP=-1.5:LRA=11:measured_I=${measured.input_i}:measured_TP=${measured.input_tp}:measured_LRA=${measured.input_lra}:measured_thresh=${measured.input_thresh}:offset=${measured.target_offset}:linear=true`
      : // Short oneshots often report -inf integrated LUFS; scale by true peak instead.
        `volume=${Math.pow(10, (I - Number(measured.input_tp || -6) + 6) / 20)}`;

    execFileSync(
      ffmpeg,
      [
        "-hide_banner",
        "-nostats",
        "-y",
        "-i",
        wavPath,
        "-af",
        af,
        "-ar",
        String(opts.sampleRate),
        "-ac",
        String(opts.channels),
        "-c:a",
        "aac",
        "-b:a",
        `${opts.bitrateKbps}k`,
        m4aPath,
      ],
      { stdio: ["ignore", "pipe", "pipe"] },
    );

    const buffer = fs.readFileSync(m4aPath);
    let finalMeasured;
    try {
      finalMeasured = runLoudnormJson(ffmpeg, m4aPath, I);
    } catch {
      finalMeasured = measured;
    }
    const outI = Number(finalMeasured.input_i);

    return {
      buffer,
      measured: {
        input_i: Number.isFinite(outI) ? outI : I,
        input_tp: Number(finalMeasured.input_tp),
        input_lra: Number(finalMeasured.input_lra),
        input_thresh: Number(finalMeasured.input_thresh),
      },
    };
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

export function sha256(buf) {
  return crypto.createHash("sha256").update(buf).digest("hex");
}
