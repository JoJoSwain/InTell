# Lane B · M5e plan — Replaceplace brand intro

**Branch:** `b/m5e-brand-intro` · **Brief:** `docs/briefs/M5e-brand-intro.md` · **Reference:** `docs/design/brand-intro-reference.html` (CSS timings).

**Sources:** brief (Jordan-approved 2026-11-30); variation H CSS; PRODUCT_SPEC §3.1 / open item 2; MOBILE_HOME_STANDARDS Deep blue `#295E7C`; current `app/welcome.tsx` brand fade + `firstRun.ts`.

**Claude plan review answers (2026-11-30):** process-lifetime cold-start flag set on intro mount; tint all three PNGs (shapes only); PRODUCT_SPEC updates in the implementation PR; splash plain white; no Skia unless Views+Reanimated fail.

---

## 1. Approach

### Gate
- Process-lifetime module flag: intro once per JS process; warm resume never replays. **Set the flag when the intro first mounts** (skip or remount does not replay).
- Extend `app/index.tsx`: after splash hide → `brand` (if not yet played this process) → `welcome` | `home` from `welcome_done` kv.
- Remove the interim brand fade from `app/welcome.tsx` (cards start at `card1`).

### Component
- `apps/mobile/src/brandIntro/BrandIntro.tsx` + `timeline.ts` (constants pinned to the brief table / reference CSS).
- Full-screen tap → 0.2 s fade out → `onDone`. No sound, no haptics.
- **No new deps / no Skia.** Reanimated 4.7.1 + `Image` `tintColor` with flat white / `#295E7C`.
- Circular reveal: growing `overflow: 'hidden'` circle window (`borderRadius = size/2`) centered on burst origin; full-screen layer inside offset so content stays fixed while the window grows.
- Layer order (bottom→top): white stage → start dot → negative layer → ring 1 → positive layer → ring 2.
- Logo box: `logoWidth = min(screenWidth − 30, 420)`, `k = logoWidth / 360`; scale geometry by `k`.
- Dot centers in logo box: (11.52, 20.02) and (340.87, 54.70); diameter 10.

### Timeline (seconds; matches reference)

| t | Duration | What | Easing |
|---|---|---|---|
| 0.05 | 0.45 | Start dot scale 0→1 | bezier(.3, 1.8, .4, 1) |
| 0.57 | 0.80 | Echo ring 1 (blue) | bezier(.76, 0, .24, 1) |
| 0.65 | 0.80 | Negative circle reveal | same |
| 0.85 | 0.90 | Negative logo pop | bezier(.3, 1.6, .4, 1) |
| 2.17 | 0.80 | Echo ring 2 (white) | bezier(.76, 0, .24, 1) |
| 2.25 | 0.80 | Positive circle reveal | same |
| 2.45 | 0.90 | Positive logo pop | bezier(.3, 1.6, .4, 1) |
| 3.90 | 0.60 | Stage fade out | ease |

Reduce Motion: positive logo fade-in 0.6 s, hold, fade-out at 2.0 s (~2.6 s). `BRAND_INTRO_MS = 4500`, `BRAND_INTRO_REDUCED_MS = 2600`.

### Splash
- `app.json` expo-splash-screen: `backgroundColor: #FFFFFF`; image `splash-white.png` at **288×288** (1×1 breaks Android prebuild). Note Android 12+ splash behavior in the report.

---

## 2. Files

| File | Change |
|---|---|
| `apps/mobile/src/brandIntro/BrandIntro.tsx` | Animated intro |
| `apps/mobile/src/brandIntro/timeline.ts` | Timing + geometry constants |
| `apps/mobile/src/brandIntro/coldStart.ts` | Process-lifetime flag |
| `apps/mobile/src/onboarding/firstRun.ts` | Duration constants |
| `apps/mobile/app/index.tsx` | brand → welcome \| home |
| `apps/mobile/app/welcome.tsx` | Drop brand phase |
| `apps/mobile/app.json` | Splash white / no icon |
| `apps/mobile/src/brandIntro/*.test.ts` | Cold start, skip, reduce motion, routing helpers, timeline pins |
| `docs/PRODUCT_SPEC.md` | §3.1 Launch + open item 2 resolved |

Do **not** edit `apps/mobile/src/audio` or `src/session`.

---

## 3. Risks

- Mid-range Android jank with large circle windows — keep animations on the UI thread (Reanimated).
- Three 1609×401 PNGs — ship as provided; downscale later if Primary sees memory pressure.
- Android 12+ may still show a forced splash icon/branded window even with a plain-white expo config.

---

## 4. Tests

- Intro runs on cold start; not again in the same process (flag set on mount).
- Tap skip path.
- Reduce Motion short path.
- After intro → welcome when `welcome_done` unset; → map when set.
- Timeline constants match the table above.

Device side-by-side / 60 fps: Lane B - Primary later. No release APK in this PR.

---

## 5. Hard stops

No new dependencies without asking. No db/supabase/staging/keys/adb. No force-push / reset --hard.
