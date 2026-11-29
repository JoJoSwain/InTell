# Lane B · M5d report — first run

**Branch:** `b/m5d-first-run` · from `origin/master` (@ `#54` merged)  
**Plan:** `docs/briefs/M5cd-plan.md` (Claude Q1–Q9; welcome card 2 approved by Jordan in chat)

## What shipped

1. **First-run gate** (`app/index.tsx`): splash hide after fonts + kv check; welcome once via `onboarding.welcome_done`.
2. **Welcome** (`app/welcome.tsx`): interim brand fade (skippable; reduced motion 600 ms) → two cards → Begin persists flag.
   - Card 1: Stories live in places. Walk to them to hear them.
   - Card 2: Free, no account, and it works offline.
3. **Sole location asker:** `requestLocationPermission.ts` is the only `requestForegroundPermissionsAsync` call site; `LocationExplainer` on HomeScreen (first undetermined + denied retry; also on empty state when denied).
4. **Empty state:** when no grove pack installed — pack-index list (name + size) + Install (`installGrove`); works without `app/dev`.
5. Privacy / string pass (no car words in welcome / location / empty copy).

## Checks

| Command | Result |
|---|---|
| `pnpm --filter @intell/mobile lint` | Pass (existing spike require-imports warning) |
| `pnpm --filter @intell/mobile typecheck` | Pass |
| `pnpm --filter @intell/mobile test` | Pass — 45 suites, 188 tests |

## Needs the phone

| Check | Why |
|---|---|
| Cold start: splash → brand → welcome → explainer → map | Timing + reduced motion |
| Later launch skips welcome | kv flag |
| Deny location → map usable, retry visible, Embark blocked gracefully | |
| Install first grove from empty state | End-to-end sync + install |
| Origin still absent after Embark (regress) | Privacy |

## Not done

- No phone / release builds
- Final app icon, welcome/explainer art, brand Lottie (Ashley)
- Settings deep-link for permanent location deny
