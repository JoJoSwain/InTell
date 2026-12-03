# Lane D · MAP-LOOK-LAB report

## What changed

Dev-only Map Look Lab so Jordan can try Home Grove mockup looks on the phone without changing the default listener look.

- `tokens.lab` + `day-beige.json` (cream base day style; night unchanged)
- Bold low spheres (`assets/beacons-bold/`, 4 bob frames @3x, changed→pulse alias)
- Icon-circle bottom nav, grove-chip off, Replaceplace logo (committed under `assets/brand/`)
- `intell://dev/look?...` + Settings link; kv `lookLab.v1`
- Gate: `lookLabEnabled()` = `__DEV__` **or** `EXPO_PUBLIC_LOOK_LAB=1` (Lane B local walk APKs only — **never set in store builds**)

## Commands

- `pnpm --filter @intell/mobile lint` — 0 errors (existing warnings only)
- `pnpm --filter @intell/mobile typecheck` — clean
- `pnpm --filter @intell/mobile test` — green

## Local walk APK flag (Lane B)

```powershell
$env:EXPO_PUBLIC_LOOK_LAB = "1"
```

Bake that into the release-style walk APK (same session as the `expo run:android` / EAS local build). Leave unset for store builds.

## Asset sizes

- `apps/mobile/assets/beacons-bold/`: **~327 KB** (36 logical images × 1x+@3x; under 600 KB budget)
- Logo: three committed PNGs (`replaceplace-logo.png` + @2x/@3x), not the 469 KB original

## Deep link

`intell://dev/look?base=beige&spheres=bold&nav=icons&chip=off&logo=replaceplace`

## Not done

Dawn/dusk light states, key-colour grove fields, boundary pulse options. Did not touch `chronicles/**`, `brandIntro/**`, `packages/shared/src/story/**`, or audio.
