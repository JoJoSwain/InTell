/**
 * Generates MAP-LOOK-LAB bold low-sphere PNGs (@3x only).
 * changed aliases to pulse in boldSphereImages.ts (no duplicate files).
 * Run: node --experimental-strip-types apps/mobile/scripts/generate-bold-sphere-pngs.ts
 */
import { deflateSync } from "node:zlib";
import { mkdirSync, writeFileSync, readdirSync, statSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  BOLD_SPHERE,
  BOLD_SPHERE_BOB_PT,
  BOLD_SPHERE_FRAMES,
  BOLD_SPHERE_OUTLINE_PT,
  BOLD_SPHERE_SCALE,
  boldSphereCanvasPx,
  type BoldSphereKind,
  type BoldSphereTheme,
  type BoldSphereTier,
} from "../src/map/boldSphereArt.ts";
import { tokens } from "../src/ui/tokens.ts";

const root = dirname(fileURLToPath(import.meta.url));
const outDir = join(root, "../assets/beacons-bold");
const manifestPath = join(root, "../src/map/boldSphereImages.ts");

type Rgba = { r: number; g: number; b: number; a: number };

const tiers = ["root", "branch", "leaf"] as const;
const themes = ["day", "night"] as const;

function parseHex(hex: string): Rgba {
  const value = hex.replace("#", "");
  return {
    r: Number.parseInt(value.slice(0, 2), 16),
    g: Number.parseInt(value.slice(2, 4), 16),
    b: Number.parseInt(value.slice(4, 6), 16),
    a: 255,
  };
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

function tierFill(tier: BoldSphereTier, theme: BoldSphereTheme): string {
  if (theme === "night") {
    if (tier === "root") return tokens.lab.rootNight;
    if (tier === "branch") return tokens.lab.branchNight;
    return tokens.lab.leafNight;
  }
  if (tier === "root") return tokens.lab.root;
  if (tier === "branch") return tokens.lab.branch;
  return tokens.lab.leaf;
}

function kindFill(tier: BoldSphereTier, theme: BoldSphereTheme, kind: BoldSphereKind): string {
  if (kind === "completed") return tokens.lab.cream;
  if (kind === "changed") {
    return theme === "night" ? tokens.lab.changedNight : tokens.lab.changed;
  }
  return tierFill(tier, theme);
}

function outlineColor(theme: BoldSphereTheme): string {
  return theme === "night" ? tokens.lab.outlineNight : tokens.lab.ink;
}

function drawSphere(
  tier: BoldSphereTier,
  theme: BoldSphereTheme,
  kind: BoldSphereKind,
  frame: number,
  scale: number,
): Buffer {
  const size = boldSphereCanvasPx(scale);
  const pixels = Array.from({ length: size * size }, () => ({ r: 0, g: 0, b: 0, a: 0 }));
  const sphereR = (BOLD_SPHERE[tier].spherePt / 2) * scale;
  const outline = BOLD_SPHERE_OUTLINE_PT * scale;
  const locked = kind === "locked";
  const globalAlpha = locked ? tokens.lab.lockedOpacity : 1;
  const bobbing = kind === "pulse" || kind === "changed";
  const bobT = bobbing ? frame / Math.max(1, BOLD_SPHERE_FRAMES - 1) : 0;
  const bob = easeInOut(bobT) * BOLD_SPHERE_BOB_PT * scale * (bobbing ? 1 : 0);
  const cx = size / 2;
  // Soft ground shadow sits near the bottom; sphere rests just above it.
  const shadowCy = size - 6 * scale;
  const sphereCy = shadowCy - sphereR * 0.15 - bob;

  // Soft elliptical ground shadow.
  const shadowRx = sphereR * 0.85;
  const shadowRy = sphereR * 0.28;
  for (let y = Math.floor(shadowCy - shadowRy - 2); y <= Math.ceil(shadowCy + shadowRy + 2); y += 1) {
    for (let x = Math.floor(cx - shadowRx - 2); x <= Math.ceil(cx + shadowRx + 2); x += 1) {
      const dx = (x + 0.5 - cx) / shadowRx;
      const dy = (y + 0.5 - shadowCy) / shadowRy;
      const dist = Math.hypot(dx, dy);
      if (dist > 1.1) continue;
      const cover = Math.max(0, Math.min(1, 1.1 - dist));
      put(pixels, size, x, y, {
        r: 27,
        g: 42,
        b: 51,
        a: Math.round(70 * cover * globalAlpha),
      });
    }
  }

  const fill = parseHex(kindFill(tier, theme, kind));
  const ring = parseHex(
    kind === "completed" ? tierFill(tier, theme) : outlineColor(theme),
  );
  const stroke = parseHex(outlineColor(theme));
  const outerR = sphereR + outline;

  for (let y = Math.floor(sphereCy - outerR - 1); y <= Math.ceil(sphereCy + outerR + 1); y += 1) {
    for (let x = Math.floor(cx - outerR - 1); x <= Math.ceil(cx + outerR + 1); x += 1) {
      const dx = x + 0.5 - cx;
      const dy = y + 0.5 - sphereCy;
      const dist = Math.hypot(dx, dy);
      if (dist > outerR + 0.6) continue;
      const cover = Math.max(0, Math.min(1, outerR + 0.5 - dist));

      if (kind === "completed") {
        // Tier-coloured ring with cream interior.
        if (dist >= sphereR - outline * 0.2) {
          put(pixels, size, x, y, { ...ring, a: Math.round(255 * cover * globalAlpha) });
        } else {
          const nx = dx / sphereR;
          const ny = dy / sphereR;
          const shade = Math.min(1, Math.max(0, Math.hypot(nx - 0.35, ny - 0.3) / 2));
          put(pixels, size, x, y, {
            r: Math.round(fill.r * (1 - 0.12 * shade)),
            g: Math.round(fill.g * (1 - 0.12 * shade)),
            b: Math.round(fill.b * (1 - 0.12 * shade)),
            a: Math.round(255 * cover * globalAlpha),
          });
        }
        continue;
      }

      if (dist >= sphereR) {
        put(pixels, size, x, y, { ...stroke, a: Math.round(255 * cover * globalAlpha) });
        continue;
      }

      const nx = dx / sphereR;
      const ny = dy / sphereR;
      const shade = Math.min(1, Math.max(0, Math.hypot(nx - 0.35, ny - 0.3) / 2));
      const highlight = Math.max(0, 1 - Math.hypot(nx + 0.25, ny + 0.3) / 0.9) * 0.22;
      const shadow = dist / sphereR > 0.55 && nx > 0 && ny > 0 ? 0.28 * ((dist / sphereR - 0.55) / 0.45) : 0;
      const lit = Math.min(1, Math.max(0, 1 - shade * 0.35 + highlight - shadow));
      put(pixels, size, x, y, {
        r: Math.round(fill.r * lit + 255 * highlight * 0.5),
        g: Math.round(fill.g * lit + 255 * highlight * 0.5),
        b: Math.round(fill.b * lit + 255 * highlight * 0.5),
        a: Math.round(255 * cover * globalAlpha),
      });
    }
  }

  return png(size, pixels);
}

mkdirSync(outDir, { recursive: true });
const fileNames: string[] = [];
const requireLines: string[] = [];

for (const tier of tiers) {
  for (const theme of themes) {
    const still: { name: string; kind: BoldSphereKind; frame: number }[] = [
      { name: `sphere-bold-${tier}-${theme}-locked`, kind: "locked", frame: 0 },
      { name: `sphere-bold-${tier}-${theme}-completed`, kind: "completed", frame: 0 },
    ];
    for (const job of still) {
      // @3x only (Pixel ~3×). Metro resolves via the base name + @3x sibling.
      writeFileSync(
        join(outDir, `${job.name}@3x.png`),
        drawSphere(tier, theme, job.kind, job.frame, BOLD_SPHERE_SCALE),
      );
      // Also write a 1× that is the same @3x scaled conceptually — RN needs a base
      // require path; we write a true 1× (scale 1) so require("…png") resolves.
      writeFileSync(
        join(outDir, `${job.name}.png`),
        drawSphere(tier, theme, job.kind, job.frame, 1),
      );
      fileNames.push(job.name);
      requireLines.push(`  "${job.name}": require("../../assets/beacons-bold/${job.name}.png"),`);
    }
    for (let frame = 0; frame < BOLD_SPHERE_FRAMES; frame += 1) {
      const name = `sphere-bold-${tier}-${theme}-pulse-${frame}`;
      writeFileSync(
        join(outDir, `${name}@3x.png`),
        drawSphere(tier, theme, "pulse", frame, BOLD_SPHERE_SCALE),
      );
      writeFileSync(join(outDir, `${name}.png`), drawSphere(tier, theme, "pulse", frame, 1));
      fileNames.push(name);
      requireLines.push(`  "${name}": require("../../assets/beacons-bold/${name}.png"),`);
    }
  }
}

writeFileSync(
  manifestPath,
  `/** Auto-generated by scripts/generate-bold-sphere-pngs.ts — do not edit. */\n` +
    `export const boldSphereImages: Record<string, number> = {\n${requireLines.join("\n")}\n};\n`,
);

let bytes = 0;
for (const entry of readdirSync(outDir)) {
  bytes += statSync(join(outDir, entry)).size;
}
console.info(
  `wrote ${fileNames.length} bold-sphere logical images (${BOLD_SPHERE_FRAMES} bob frames); folder ${(bytes / 1024).toFixed(1)} KB`,
);
