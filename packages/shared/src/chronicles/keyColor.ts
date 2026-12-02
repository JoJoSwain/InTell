/**
 * Key colour from a musical key (ADR 0011 decision 6).
 * Circle of fifths from C at hue 20°, +30° per step.
 * Majors: HSL(h, 42%, 60%); relative minors: same hue, HSL(h, 40%, 36%).
 */

const FIFTHS_MAJOR = [
  "C",
  "G",
  "D",
  "A",
  "E",
  "B",
  "F#",
  "C#",
  "Ab",
  "Eb",
  "Bb",
  "F",
] as const;

/** Enharmonic note aliases → spelling used in FIFTHS_MAJOR. */
const NOTE_ALIASES: Record<string, string> = {
  "Gb": "F#",
  "Db": "C#",
  "G#": "Ab",
  "D#": "Eb",
  "A#": "Bb",
  "Cb": "B",
  "E#": "F",
  "B#": "C",
  "Fb": "E",
};

/**
 * Relative major tonic (canonical FIFTHS_MAJOR spelling) for each minor tonic.
 * A minor → C, E minor → G, … Eb minor → F# (Gb), Bb minor → C# (Db).
 */
const MINOR_TO_RELATIVE_MAJOR: Record<string, string> = {
  A: "C",
  E: "G",
  B: "D",
  "F#": "A",
  "C#": "E",
  "G#": "B",
  "D#": "F#",
  Eb: "F#",
  "A#": "C#",
  Bb: "C#",
  F: "Ab",
  C: "Eb",
  G: "Bb",
  D: "F",
  Ab: "B", // Ab minor → Cb = B
};

function normalizeNote(raw: string): string {
  const t = raw.trim();
  const letter = t.charAt(0).toUpperCase();
  let acc = t.slice(1).replace("♯", "#").replace("♭", "b");
  if (acc.toLowerCase() === "sharp") acc = "#";
  if (acc.toLowerCase() === "flat") acc = "b";
  if (acc === "B") acc = "b";
  const note = `${letter}${acc}`;
  return NOTE_ALIASES[note] ?? note;
}

function parseMusicKey(
  musicKey: string,
): { tonic: string; mode: "major" | "minor" } | null {
  const m = musicKey
    .trim()
    .match(/^([A-Ga-g](?:#|b|♯|♭)?)\s*(major|minor|maj|min)$/i);
  if (!m?.[1] || !m[2]) return null;
  const tonic = normalizeNote(m[1]);
  const modeRaw = m[2].toLowerCase();
  const mode =
    modeRaw === "minor" || modeRaw === "min" ? "minor" : "major";
  return { tonic, mode };
}

function fifthsIndex(majorTonic: string): number | null {
  const canon = normalizeNote(majorTonic);
  const i = (FIFTHS_MAJOR as readonly string[]).indexOf(canon);
  return i >= 0 ? i : null;
}

function hslToHex(h: number, s: number, l: number): string {
  const S = s / 100;
  const L = l / 100;
  const C = (1 - Math.abs(2 * L - 1)) * S;
  const Hp = (((h % 360) + 360) % 360) / 60;
  const X = C * (1 - Math.abs((Hp % 2) - 1));
  let r = 0;
  let g = 0;
  let b = 0;
  if (Hp >= 0 && Hp < 1) {
    r = C;
    g = X;
  } else if (Hp < 2) {
    r = X;
    g = C;
  } else if (Hp < 3) {
    g = C;
    b = X;
  } else if (Hp < 4) {
    g = X;
    b = C;
  } else if (Hp < 5) {
    r = X;
    b = C;
  } else {
    r = C;
    b = X;
  }
  const m = L - C / 2;
  const toByte = (v: number) =>
    Math.round(Math.min(1, Math.max(0, v + m)) * 255);
  const hex = (n: number) => n.toString(16).padStart(2, "0").toUpperCase();
  return `#${hex(toByte(r))}${hex(toByte(g))}${hex(toByte(b))}`;
}

/**
 * Returns `#RRGGBB` for a music key string (e.g. `"E minor"`, `"G major"`).
 * Returns `null` when the key cannot be parsed.
 */
export function keyColor(musicKey: string): string | null {
  const parsed = parseMusicKey(musicKey);
  if (!parsed) return null;

  let majorTonic = parsed.tonic;
  if (parsed.mode === "minor") {
    const rel = MINOR_TO_RELATIVE_MAJOR[parsed.tonic];
    if (!rel) return null;
    majorTonic = rel;
  }

  const step = fifthsIndex(majorTonic);
  if (step == null) return null;

  const hue = 20 + step * 30;
  if (parsed.mode === "major") {
    return hslToHex(hue, 42, 60);
  }
  return hslToHex(hue, 40, 36);
}
