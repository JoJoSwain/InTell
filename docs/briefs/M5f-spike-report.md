# M5f Part 0 — map overhaul spike report

**Lane:** B (Secondary)  
**Branch:** `b/m5f-spike` (throwaway; **do not merge**)  
**Parent:** `b/m5f-map-overhaul`  
**Date:** 2026-11-30  
**APK:** one full-spike release binary (labeled three ways for Primary’s focused sessions). Path on the build machine:

`apps/mobile/android/app/build/outputs/m5f-spike/`

- `m5f-spike-apk1-camera-haze.apk`
- `m5f-spike-apk2-style-buildings.apk`
- `m5f-spike-apk3-beacons-ripples-pool.apk`

All three are the same build with `EXPO_PUBLIC_MAP_SPIKE=1`. In-app HUD toggles cover every question. Spike HUD / haze / toggles live **only** on this branch — Part A must not carry them over.

**Fixtures:** Settings → Dev Data → Install demo grove / Install 300-marker grove. Never walk layouts. Use **Grove** (top-left) to fly the camera.

---

## How to measure (Primary + Jordan)

1. **HUD (JS shared clock):** avg / max interval ms and estimated drop % vs 16.7 ms. Useful for relative A/B; **not** authoritative for native jank.
2. **Native (required for Stress @300):** with Jordan’s OK, after each pan test:

```bat
adb shell dumpsys gfxinfo org.replaceplace.intell reset
REM … Primary pans the map for ~10–15 s …
adb shell dumpsys gfxinfo org.replaceplace.intell
```

Record **janky-frame %**, **90th** and **95th** percentile frame times. Read-only; no screencap/screenrecord unless a later prompt allows it.

---

## Answers (Q1–Q7)

*On-device cells are for Jordan / Primary after install. Secondary’s code recommendations are below each question.*

### Q1 — Tilt 40–55°, chrome room (APK 1 focus)

| Pitch | Pan feel (Demo) | Chrome collision? | Notes |
|---|---|---|---|
| 40° | _Primary_ | _Primary_ | |
| 45° | _Primary_ | _Primary_ | ADR default |
| 50° | _Primary_ | _Primary_ | |
| 55° | _Primary_ | _Primary_ | |

**Code readiness:** `animateCamera` / `setCamera` with `pitchEnabled={false}`, `rotateEnabled={false}`; presets 40 / 45 / 50 / 55 on HUD. Default zoom target ~17 so a Root grove circle is in the 100–140 pt band (confirm on Pixel).

**Recommendation:** default **45°** unless Primary finds chrome collision; then drop to 40°.

### Q2 — 3D buildings via JSON only (APK 2 focus)

| Check | Result |
|---|---|
| Appear at zoom ≥17 with `showsBuildings` + JSON style (no Map ID)? | _Primary_ |
| Fill color from §3.2 (`#C6DAE5` day / `#3B7597` night)? | _Primary_ |
| Night building color independent of day? | _Primary_ (use **thm day / thm night**) |
| Vector Map ID required? | _Primary — if buildings missing or unstyled, yes_ |

**Recommendation:** if buildings are missing or ignore fill, stop and have Jordan create a vector Map ID + Cloud styling (ADR 0002 billing). Do not invent another stack.

### Q3 — §3.2 style completeness (APK 2)

| Spec item | JSON attempt | Gap? |
|---|---|---|
| Land `#9DBDCF` / `#295E7C` | yes | _Primary eye_ |
| Streets no casing (stroke off) | yes | _Primary_ |
| Water / parks defaults | yes | _Primary_ |
| Label fill + halo (stroke) | yes | Halos are Google’s stroke, not a true halo |
| Hide POIs / parking / transit | yes (subtype + labels) | Confirm no leftover icons |
| 3D building fill | `landscape.man_made` fill | May need Map ID |

**Recommendation:** ship these JSON files in Part A; list any phone-confirmed gaps in the Part A PR.

### Q4 — Beacon frames + 300 load (APK 3)

| Frames | Demo feel | Stress HUD drop~ | gfxinfo janky % | p90 / p95 |
|---|---|---|---|---|
| 4 | _P_ | _P_ | _P_ | _P_ |
| 6 | _P_ | _P_ | _P_ | _P_ |
| 8 | _P_ | _P_ | _P_ | _P_ |
| 12 | _P_ | _P_ | _P_ | _P_ |

**Code readiness:** billboard `Marker` PNGs (sphere+stem), `tracksViewChanges={false}`, bob via pre-rendered frames on `pulseClock`; cap still `MAX_PULSING_ON_SCREEN` (40). Toggle **beacons** + **4f/6f/8f/12f**.

**Recommendation:** pick the lowest frame count that still reads as smooth bob (likely **6 or 8**). Prefer gfxinfo over HUD.

### Q5 — Circle vs GroundOverlay ripples (APK 3)

| Mode | Ground-scaled? | Demo feel | Stress cost (gfxinfo) |
|---|---|---|---|
| `Circle` | yes (meters) | _P_ | _P_ |
| `Overlay` (GroundOverlay) | yes (lat/lng bounds) | _P_ | _P_ |
| off | — | — | baseline |

Radii: Root 250 ft / Branch 150 ft / Leaf 100 ft. On-screen fragments only. Reduce Motion → still ring at 35%.

**Recommendation:** prefer **Circle** unless Overlay looks clearly better and costs no more at 300. Day blue outer edge is not yet drawn on Circle (Part A polish).

### Q6 — Soft pool edge (APK 3)

| Mode | Soft edge? | Cost | Notes |
|---|---|---|---|
| hard | no | low | Single breathing Polygon |
| stacked | approximate ~14 pt | medium | 3 scaled fills |
| overlay | soft radial feather | TBD | Centroid-bounded image; not true polygon mask |
| off | — | — | Falls back to today’s fill + outline |

Breath: 75% → 45% → 75% on the shared clock; Reduce Motion → 60%.

**Recommendation:** if stacked reads soft enough, use it in Part A (no new deps). If only Overlay looks right, accept the centroid approximation or schedule a true soft mask later — do not invent a new map engine.

### Q7 — Horizon haze View (APK 1)

Stacked `View`s (no `expo-linear-gradient`), `pointerEvents="none"`, day `#EEF4F6` / night `#143547`, 230 pt, stops per §3.3.

| Check | Result |
|---|---|
| Matches §3.3 feel | _Primary_ |
| Steals map touches | should not (`pointerEvents="none"`) |

**Recommendation:** ship stacked Views in Part A.

---

## What Jordan should look at on the phone

1. Pitch presets vs top wordmark/settings and bottom Chronicle / Embark / Journal clearance.  
2. Day vs night brand-blue map (`thm day` / `thm night`), POI-free streets, building presence at z≥17.  
3. Beacons vs old rings; bob smoothness at 4–12 frames; Stress grove pan.  
4. Ripple **circle** vs **overlay**; pool **hard** / **stacked** / **overlay**.  
5. Horizon haze at the far edge of the tilt.

---

## Part A build plan (after architect review)

1. **Camera:** default pitch 45° (or spike pick); `pitchEnabled` / `rotateEnabled` false; recenter restores pitch + zoom ~17.  
2. **Styles:** promote `day.json` / `night.json` §3.2; drop legacy plan-drawing styles. If Q2 needs a Map ID, wire it only after Jordan creates IDs (no Cloud work in Lane B).  
3. **Beacons:** keep generated `assets/beacons/*` + `beaconArt` / generator script; Remove Motion still frame; remove ring markers from the home map.  
4. **Ripples + pool:** implement the spike winners; remove dashed outline; remove story-web polylines / cross-grove chevrons (stop reading `crossGroveLinks` on the phone; schema unchanged).  
5. **Chrome + haze:** §2.2 restyle + horizon haze Views.  
6. **Delete spike-only:** `src/map/spike/*`, HUD, `EXPO_PUBLIC_MAP_SPIKE`, theme override, legacy style toggle, and the `EXPO_PUBLIC_MAP_SPIKE === "1"` gates that open Settings → Dev Data / `/dev/data` (spike-only; restore cleartext/`__DEV__` only).  
7. **Tests:** beacon state × theme; ripple radius per tier; Reduce Motion kills bob/ripple/breath; style assertions for no casing + POI hide.  
8. **Out of scope still:** story bubble (§5.4 / M8-B).

---

## Commands run (Secondary)

- `node --experimental-strip-types apps/mobile/scripts/generate-beacon-pngs.ts`
- `pnpm --filter @intell/mobile typecheck` → pass  
- `pnpm --filter @intell/mobile lint` → pass (existing warnings only)  
- `pnpm --filter @intell/mobile test` → 220 pass  
- `pnpm --filter @intell/shared test` → 383 pass  
- `SKIP_INSTALL=1 SKIP_PREBUILD=1 EXPO_PUBLIC_MAP_SPIKE=1 node local/m6-walk-test/run-release-build.mjs` → ALL BUILD CHECKS PASSED  

`local/apks/m5e-fix3-74a3986.apk` was not touched.

---

## Deviations / notes

- One binary covers APK 1–3 via HUD toggles (plan allowed in-app toggles).  
- Horizon haze: stacked Views only (approved: no new dependency).  
- Day/night force toggle added per architect note (APK 2).  
- Native gfxinfo is Primary’s job; Secondary cannot fill jank numbers without the phone.  
- Soft pool Overlay is a radial feather at the grove centroid, not a true polygon soft mask — call that out when judging Q6.

## Open questions for architect

1. Confirm default pitch after Primary’s chrome check.  
2. Map ID: yes/no after Q2 on Pixel.  
3. Soft pool: accept stacked approximation, or require a better mask before Part A?  
4. Beacon frame count for Part A after gfxinfo @300.
