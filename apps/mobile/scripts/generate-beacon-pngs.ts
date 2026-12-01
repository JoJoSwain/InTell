/**
 * Generates temporary M5f spike beacon PNGs (sphere + stem + bob frames).
 * Run: pnpm exec tsx apps/mobile/scripts/generate-beacon-pngs.ts
 */
import { deflateSync } from "node:zlib";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  BEACON,
  BEACON_BOB_PT,
  BEACON_MAX_FRAMES,
  BEACON_SCALE,
  beaconCanvasPx,
  type BeaconKind,
  type BeaconTheme,
  type BeaconTier,
} from "../src/map/beaconArt.ts";

const root = dirname(fileURLToPath(import.meta.url));
const outDir = join(root, "../assets/beacons");
const manifestPath = join(root, "../src/map/beaconImages.ts");
const rippleDir = join(root, "../assets/beacons");

type Rgba = { r: number; g: number; b: number; a: number };

const tiers = ["root", "branch", "leaf"] as const;
const themes = ["day", "night"] as const;

const SPHERE_STOPS_DAY = [
  { t: 0, hex: "#FFFFFF" },
  { t: 0.14, hex: "#F4C9BC" },
  { t: 0.4, hex: "#C25A49" },
  { t: 0.68, hex: "#8E3A2F" },
  { t: 1, hex: "#4E1E18" },
];
const SPHERE_STOPS_NIGHT = [
  { t: 0, hex: "#FFFFFF" },
  { t: 0.14, hex: "#F6E0AE" },
  { t: 0.4, hex: "#DBAA5A" },
  { t: 0.68, hex: "#A87A33" },
  { t: 1, hex: "#5E4419" },
];
const COMPLETED = "#F7F0E5";
const STEM_DAY = "#763329";
const STEM_NIGHT = "#DBAA5A";

function parseHex(hex: string): Rgba {
  const value = hex.replace("#", "");
  return {
    r: Number.parseInt(value.slice(0, 2), 16),
    g: Number.parseInt(value.slice(2, 4), 16),
    b: Number.parseInt(value.slice(4, 6), 16),
    a: 255,
  };
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function sampleStops(stops: { t: number; hex: string }[], t: number): Rgba {
  const clamped = Math.min(1, Math.max(0, t));
  for (let i = 0; i < stops.length - 1; i += 1) {
    const a = stops[i]!;
    const b = stops[i + 1]!;
    if (clamped >= a.t && clamped <= b.t) {
      const u = (clamped - a.t) / (b.t - a.t || 1);
      const ca = parseHex(a.hex);
      const cb = parseHex(b.hex);
      return {
        r: Math.round(lerp(ca.r, cb.r, u)),
        g: Math.round(lerp(ca.g, cb.g, u)),
        b: Math.round(lerp(ca.b, cb.b, u)),
        a: 255,
      };
    }
  }
  return parseHex(stops[stops.length - 1]!.hex);
}

function over(dst: Rgba, src: Rgba): Rgba {
  const sa = src.a / 255;
  const da = dst.a / 255;
  const outA = sa + da * (1 - sa);
  if (outA === 0) return { r: 0, g: 0, b: 0, a: 0 };
  return {
    r: Math.round((src.r * sa + dst.r * da * (1 - sa)) / outA),
    g: Math.round((src.g * sa + dst.g * da * (1 - sa)) / outA),
    b: Math.round((src.b * sa + dst.b * da * (1 - sa)) / outA),
    a: Math.round(outA * 255),
  };
}

function put(pixels: Rgba[], size: number, x: number, y: number, color: Rgba): void {
  if (x < 0 || y < 0 || x >= size || y >= size) return;
  const index = y * size + x;
  const current = pixels[index];
  if (!current) return;
  pixels[index] = over(current, color);
}

function png(size: number, pixels: Rgba[]): Buffer {
  const raw = Buffer.alloc((size * 4 + 1) * size);
  for (let y = 0; y < size; y += 1) {
    const row = y * (size * 4 + 1);
    raw[row] = 0;
    for (let x = 0; x < size; x += 1) {
      const pixel = pixels[y * size + x];
      const at = row + 1 + x * 4;
      raw[at] = pixel?.r ?? 0;
      raw[at + 1] = pixel?.g ?? 0;
      raw[at + 2] = pixel?.b ?? 0;
      raw[at + 3] = pixel?.a ?? 0;
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk("IHDR", ihdr),
    chunk("IDAT", deflateSync(raw)),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

function chunk(type: string, data: Buffer): Buffer {
  const typeBuf = Buffer.from(type);
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])) >>> 0);
  return Buffer.concat([length, typeBuf, data, crc]);
}

function crc32(buf: Buffer): number {
  let c = ~0;
  for (const byte of buf) {
    c ^= byte;
    for (let i = 0; i < 8; i += 1) c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
  }
  return ~c;
}

function easeInOut(t: number): number {
  const c = Math.min(1, Math.max(0, t));
  return c < 0.5 ? 2 * c * c : 1 - (-2 * c + 2) ** 2 / 2;
}

function drawBeacon(
  tier: BeaconTier,
  theme: BeaconTheme,
  kind: BeaconKind,
  frame: number,
  scale: number,
): Buffer {
  const size = beaconCanvasPx(scale);
  const pixels = Array.from({ length: size * size }, () => ({ r: 0, g: 0, b: 0, a: 0 }));
  const geo = BEACON[tier];
  const locked = kind === "locked";
  const stemLen = (locked ? geo.stemPt / 2 : geo.stemPt) * scale;
  const stemW = geo.stemWidthPt * scale;
  const gap = geo.gapPt * scale;
  const sphereR = (geo.spherePt / 2) * scale;
  const bobT = kind === "pulse" || kind === "changed" ? frame / Math.max(1, BEACON_MAX_FRAMES - 1) : 0;
  const bob = easeInOut(bobT) * BEACON_BOB_PT * scale * (kind === "pulse" || kind === "changed" ? 1 : 0);
  const cx = size / 2;
  const groundY = size - 4 * scale;
  const stemTop = groundY - stemLen;
  const sphereCy = stemTop - gap - sphereR - bob;
  const stemColor = parseHex(theme === "night" ? STEM_NIGHT : STEM_DAY);
  const globalAlpha = locked ? 0.45 : 1;

  for (let y = Math.floor(stemTop); y < groundY; y += 1) {
    const u = (y - stemTop) / Math.max(1, stemLen);
    const fade = 0.95 * (1 - u);
    const half = (stemW / 2) * (0.55 + 0.45 * u);
    for (let x = Math.floor(cx - half - 1); x <= Math.ceil(cx + half + 1); x += 1) {
      const cover = Math.max(0, Math.min(1, half + 0.5 - Math.abs(x + 0.5 - cx)));
      if (cover <= 0) continue;
      put(pixels, size, x, y, {
        ...stemColor,
        a: Math.round(255 * fade * cover * globalAlpha),
      });
    }
  }

  const stops =
    kind === "completed"
      ? [
          { t: 0, hex: "#FFFFFF" },
          { t: 1, hex: COMPLETED },
        ]
      : theme === "night"
        ? SPHERE_STOPS_NIGHT
        : SPHERE_STOPS_DAY;

  for (let y = Math.floor(sphereCy - sphereR - 1); y <= Math.ceil(sphereCy + sphereR + 1); y += 1) {
    for (let x = Math.floor(cx - sphereR - 1); x <= Math.ceil(cx + sphereR + 1); x += 1) {
      const dx = (x + 0.5 - cx) / sphereR;
      const dy = (y + 0.5 - sphereCy) / sphereR;
      const dist = Math.hypot(dx, dy);
      if (dist > 1.05) continue;
      const cover = Math.max(0, Math.min(1, 1.05 - dist));
      // Light from upper-left (~34%, 30%).
      const lx = dx - (0.34 * 2 - 1);
      const ly = dy - (0.3 * 2 - 1);
      const shade = Math.min(1, Math.max(0, Math.hypot(lx, ly) / 2));
      const color = sampleStops(stops, shade);
      // Soft inner shadow lower-right.
      const shadow = dist > 0.55 && dx > 0 && dy > 0 ? 0.35 * ((dist - 0.55) / 0.45) : 0;
      put(pixels, size, x, y, {
        r: Math.round(color.r * (1 - shadow)),
        g: Math.round(color.g * (1 - shadow)),
        b: Math.round(color.b * (1 - shadow)),
        a: Math.round(255 * cover * globalAlpha),
      });
    }
  }

  return png(size, pixels);
}

/** Soft radial pool feather (~14 pt feel) for GroundOverlay probe. */
function drawPoolFeather(scale: number): Buffer {
  const size = 256 * scale;
  const pixels = Array.from({ length: size * size }, () => ({ r: 0, g: 0, b: 0, a: 0 }));
  const cx = size / 2;
  const beige = parseHex("#F7F0E5");
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const dist = Math.hypot(x + 0.5 - cx, y + 0.5 - cx) / (size / 2);
      if (dist > 1) continue;
      const feather = dist > 0.72 ? 1 - (dist - 0.72) / 0.28 : 1;
      put(pixels, size, x, y, { ...beige, a: Math.round(180 * feather) });
    }
  }
  return png(size, pixels);
}

/** White ring for GroundOverlay ripple frames. */
function drawRippleFrame(frame: number, frames: number, scale: number): Buffer {
  const size = 256 * scale;
  const pixels = Array.from({ length: size * size }, () => ({ r: 0, g: 0, b: 0, a: 0 }));
  const cx = size / 2;
  const t = frame / Math.max(1, frames - 1);
  const radius = (size / 2) * (0.15 + 0.8 * t);
  const stroke = Math.max(2, size * 0.012);
  const alpha = 0.95 * (1 - t);
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const dist = Math.hypot(x + 0.5 - cx, y + 0.5 - cx);
      const edge = Math.abs(dist - radius);
      const ring = Math.max(0, Math.min(1, stroke / 2 + 0.5 - edge));
      const fill = dist < radius ? 0.22 * (1 - t) : 0;
      const a = Math.max(ring * alpha, fill);
      if (a <= 0) continue;
      put(pixels, size, x, y, { r: 255, g: 255, b: 255, a: Math.round(255 * a) });
    }
  }
  return png(size, pixels);
}

mkdirSync(outDir, { recursive: true });
const names: string[] = [];

for (const tier of tiers) {
  for (const theme of themes) {
    const still: { name: string; kind: BeaconKind; frame: number }[] = [
      { name: `beacon-${tier}-${theme}-locked`, kind: "locked", frame: 0 },
      { name: `beacon-${tier}-${theme}-completed`, kind: "completed", frame: 0 },
    ];
    for (const job of still) {
      writeFileSync(join(outDir, `${job.name}.png`), drawBeacon(tier, theme, job.kind, job.frame, 1));
      writeFileSync(
        join(outDir, `${job.name}@3x.png`),
        drawBeacon(tier, theme, job.kind, job.frame, BEACON_SCALE),
      );
      names.push(job.name);
    }
    for (const kind of ["pulse", "changed"] as const) {
      for (let frame = 0; frame < BEACON_MAX_FRAMES; frame += 1) {
        const name = `beacon-${tier}-${theme}-${kind}-${frame}`;
        writeFileSync(join(outDir, `${name}.png`), drawBeacon(tier, theme, kind, frame, 1));
        writeFileSync(
          join(outDir, `${name}@3x.png`),
          drawBeacon(tier, theme, kind, frame, BEACON_SCALE),
        );
        names.push(name);
      }
    }
  }
}

writeFileSync(join(rippleDir, "pool-feather.png"), drawPoolFeather(1));
writeFileSync(join(rippleDir, "pool-feather@3x.png"), drawPoolFeather(BEACON_SCALE));
for (let frame = 0; frame < 8; frame += 1) {
  writeFileSync(join(rippleDir, `ripple-${frame}.png`), drawRippleFrame(frame, 8, 1));
  writeFileSync(join(rippleDir, `ripple-${frame}@3x.png`), drawRippleFrame(frame, 8, BEACON_SCALE));
}

const lines = names
  .map((name) => `  "${name}": require("../../assets/beacons/${name}.png"),`)
  .join("\n");
const rippleLines = Array.from({ length: 8 }, (_, i) => i)
  .map((i) => `  ${i}: require("../../assets/beacons/ripple-${i}.png"),`)
  .join("\n");
writeFileSync(
  manifestPath,
  `export const beaconImages: Record<string, number> = {\n${lines}\n};\n\nexport const rippleImages: Record<number, number> = {\n${rippleLines}\n};\n\nexport const poolFeatherImage = require("../../assets/beacons/pool-feather.png");\n`,
);
console.info(`wrote ${names.length} beacon images + ripple/pool assets`);
