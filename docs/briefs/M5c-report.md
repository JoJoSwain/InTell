# Lane B · M5c report — Embark on the phone

**Branch:** `b/m5c-embark` · from `origin/master` (@ `#53` merged)  
**Plan:** `docs/briefs/M5cd-plan.md` (brought from `b/m5cd-plan`; Claude Q1–Q9)

## What shipped

1. **`nearestOpening`** in `packages/shared` (+ Vitest) — straight-line pick; stable groveId ties. No `@intell/shared/landcover`.
2. **Mobile embark module** (`apps/mobile/src/embark/`):
   - in-repo `decodePolyline` (no new dependency)
   - `embarkClient` — walk/bike/transit only; drive rejected before fetch; origin never logged
   - Zustand `embarkStore` — picking → pending → routed / error; Refresh; dismiss / clear
   - `EmbarkCard` / `EmbarkRouteBar` (interim §2.2 sizes + tokens)
   - pack-index helpers + optional journey passage from installed grove pack
3. **Home map:** Embark center pill opens on-map card (not a modal); route polyline; fit bounds; grove sheet Embark; clear on opening-radius arrival / Stop exploring / dismiss. Stub `/embark` redirects home. Basemap transit layers stay off.
4. **Privacy / copy:** feet & miles; ADR 0005 walk/bike beta note; Google warnings; no car/drive/parking strings; privacy unit tests.

## Checks

| Command | Result |
|---|---|
| `pnpm --filter @intell/shared test` | Pass — 352 |
| `pnpm --filter @intell/mobile lint` | Pass (existing spike require-imports warning) |
| `pnpm --filter @intell/mobile typecheck` | Pass |
| `pnpm --filter @intell/mobile test` | Pass — 40 suites, 179 tests |

## Needs the phone (not this PR)

| Check | Why |
|---|---|
| Walk / bike / transit real route on Pixel | Routes API + polyline + fit bounds |
| Origin absent from logcat / Sentry / SQLite after Embark | Privacy field check |
| Arrival clears route when walking into opening radius | With live fix + opening |
| Deny location → Embark blocked gracefully | |
| Grove sheet Embark to a non-nearest grove | |

## Not done (by design)

- No phone / release builds
- M5d first-run / welcome / empty-state install (next PR after merge)
- Spoken guidance, car modes, transit basemap layers
