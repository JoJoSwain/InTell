# Lane B - Secondary · M6-R2 report

Branch `b/m6-r2-location` cut from `b/m6-r1-runtime` @ `f1773e9` (decode-rate fix). No release builds. No PR until #43 merges.

## Scope (no `M6-R2.md` brief in docs/)

Implemented from committed follow-ups:

1. **Director location** (`M6-reset-step4.md` follow-up / `M6-R1.md` out-of-scope): on each accepted fix and on `windowChanged`, feed the director a `location` input (point, month, timeWindow, insideGrove, depthM). Coordinates stay in memory only; `directorJsonForDisk` still scrubs them.
2. **Decode-once** (walk / listening-pass “decode-twice”): coalesce concurrent `engine.load` of the same sha so prefetch + `playNarration` share one decode (`RNAudioApiEngine` + fake engine).

Walk evidence that motivated (1): grove-1 log preloaded `62f88a00` (w2-correction-r2) while playing branch B — nearest-fragment preload from the neutral director point. Day/Night preloads had the same root cause.

## Checks

| Command | Result |
|---|---|
| `pnpm --filter @intell/mobile lint` | Pass (existing spike require-imports warning only) |
| `pnpm --filter @intell/mobile typecheck` | Pass |
| `pnpm --filter @intell/mobile test` | Pass — 30 suites, 142 tests |

## Tests added

- R2: accepted fix updates director point / insideGrove / depthM / month; kv has no lat/lng
- R2: after fix, engine loads include the nearest fragment’s day sha
- Prefetch + playNarration of the same sha → `decodeStarts === 1`

## Not done

- No phone / release APK (Primary owns the device; no builds today)
- No PR (wait for #43)
- If Claude’s walk debrief named different “two findings,” say so — this branch used the step-4 location follow-up and the decode-twice listening-pass item
