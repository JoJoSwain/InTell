# M5e brief (Lane B): the Replaceplace brand intro

**Lane:** B · **Agent:** Lane B - Secondary · **Branch:** `b/m5e-brand-intro`, cut from `origin/master` once M7-B1 has merged. This brief is its first commit. · **Plan first:** write `docs/briefs/M5e-plan.md`, push, open a PR titled "M5e: brand intro (plan)", and **stop for plan review.**

**Approved by Jordan on 2026-11-30.** The reference animation is variation "H · Positive and negative swap" on Claude's design canvas "Replaceplace splash animation". Its exact source is in this package as `brand-intro-reference.html`, which holds the CSS timings. The phone version must match it.

## What it is

A short, console-style publisher intro ("the PlayStation moment") on every cold start, built from the Replaceplace logo:

1. A blue dot pops in on a white screen where the logo's top-left dot belongs.
2. It bursts into a blue world in which the logo appears in **negative**: a white shape with blue letters, the bottom-right dot (the period) still missing.
3. From the period's position, a white burst swaps everything back to the **positive** logo: a blue shape with white letters, both dots present. The period arrives with this swap.
4. A short hold, then a fade into the app.

## Where it goes

- It replaces today's brand phase in `apps/mobile/app/welcome.tsx` (a 2.5 s fade). Move the intro into its own screen or component that runs on **every cold start**, before the welcome cards (first run) or the map (later launches). A warm resume never shows it.
- The native splash (`expo-splash-screen`) stays static. Set its background to **#FFFFFF** so the hand-off into the intro is seamless. Splash image: **288×288** solid white (`splash-white.png`; 1×1 breaks Android prebuild).
- **A tap anywhere skips it:** a 0.2 s fade, then continue.
- **No sound, no haptics.**

## Assets (in this package; move them to `apps/mobile/assets/brand-intro/`)

All three are 1609 × 401 PNGs, cut from the official logo (`replaceplace-logo-original.jpg`).

| File | Content |
|---|---|
| `blue-shape.png` | The logo's blue body, letters filled in, with soft alpha edges |
| `letters.png` | The white lettering, both dots included |
| `letters-nodot2.png` | The same lettering without the bottom-right dot (period) |

Recolor them with the `Image` `tintColor` prop. The alpha carries the shape, so no masking library is needed. Blue: **InTell Deep blue #295E7C** (Replaceplace brand standards; see `docs/design/MOBILE_HOME_STANDARDS.md`). A vector (SVG) logo from Ashley may replace these PNGs later.

## Geometry

The reference frame is 390 × 844 pt.

- **Logo box:** 360 × 90 at the screen center. On other screens, `logoWidth = min(screenWidth − 30, 420)`, and every logo-box coordinate below scales by `k = logoWidth / 360`.
- **Dot centers in the logo box:**
  - dot 1 (top-left): (11.52, 20.02)
  - dot 2, the period (bottom-right): (340.87, 54.70)
  - dot diameter: 10
- **Burst origins** are those dot centers in screen coordinates.

## Timeline (seconds from start; matches the reference exactly)

| t | Duration | What | Easing |
|---|---|---|---|
| 0.05 | 0.45 | Start dot (blue, at dot 1) scales 0 → 1 | cubic-bezier(.3, 1.8, .4, 1) |
| 0.57 | 0.80 | Echo ring 1: 3 pt **blue** ring from dot 1, diameter 0 → 2000, opacity 0.9 → 0 | cubic-bezier(.76, 0, .24, 1) |
| 0.65 | 0.80 | **Negative layer** revealed by a circle from dot 1, radius 0 → 1000. Layer: blue background, white shape, blue `letters-nodot2` | cubic-bezier(.76, 0, .24, 1) |
| 0.85 | 0.90 | Negative logo pop: scale 0.86 → 1, rotate −2° → 0 | cubic-bezier(.3, 1.6, .4, 1) |
| 2.17 | 0.80 | Echo ring 2: 3 pt **white** ring from dot 2, same as ring 1 | cubic-bezier(.76, 0, .24, 1) |
| 2.25 | 0.80 | **Positive layer** revealed by a circle from dot 2, radius 0 → 1000. Layer: white background, blue shape, white `letters` | cubic-bezier(.76, 0, .24, 1) |
| 2.45 | 0.90 | Positive logo pop: scale 0.86 → 1, rotate −2° → 0 | cubic-bezier(.3, 1.6, .4, 1) |
| 3.90 | 0.60 | Fade the intro out into the app (about 4.5 s total) | ease |

**Layer order, bottom to top:** the white stage, the start dot, the negative layer, ring 1, the positive layer, ring 2.

**Circle reveal without a new dependency:** use a circular "window": a `View` with `overflow: hidden` and `borderRadius = size / 2`, centered on the origin, whose size animates. Inside it, the full-screen layer is offset so it stays fixed on screen while the window grows. Use Reanimated (4.7.1, already installed) with `Easing.bezier` for these curves; the overshoot values above 1 are intended.

## Reduce Motion

No dot, bursts, rings or pops. The positive logo fades in (0.6 s), holds, then fades out at 2.0 s, about 2.6 s in total.

## Docs to update in the implementation PR

- **PRODUCT_SPEC §3.1 Launch row:** change "branded Replaceplace animation (≤ 2.5 s, skippable; full only on cold start)" to "branded Replaceplace intro, a positive/negative swap (about 4.5 s, skippable by tap; every cold start; see `docs/briefs/M5e-brand-intro.md`)".
- **PRODUCT_SPEC open item 2** ("The brand animation file (Lottie or Rive)…"): mark it resolved. It's built in code from layered PNGs (M5e, Jordan 2026-11-30).
- **`firstRun.ts`:** `BRAND_INTRO_MS` becomes 4_500 and `BRAND_INTRO_REDUCED_MS` 2_600, or replace them with the intro's own constants.

## Tests

- Unit tests:
  - the intro runs on a cold start and not on a warm resume
  - a tap skips it
  - Reduce Motion takes the short path
  - it leads to the welcome screen on first run and to the map afterwards
- A timeline constants test that pins the table above.
- The device check (a 60 fps feel on the Pixel, plus a side-by-side with the reference) belongs to Lane B - Primary later.

## Plan contents

For each section, give:
- the approach (the component structure, how the circle windows and pops are driven)
- the files to change
- risks: performance on mid-range Android, and image memory for three 1609 px PNGs (downscale them if needed)
- open questions for Claude

Then STOP.

## Hard stops

No new dependencies without asking Jordan (Skia only if the plan proves the plain-View approach can't match the reference). No db, supabase, staging, keys or adb. No force-push or reset --hard.
