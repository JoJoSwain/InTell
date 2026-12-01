# M7-B1 final review (Claude, architect) — PR #59 @ f46ca44

**Verdict: approved.** Ready to merge once it is up to date with master and CI is green.

## Checkpoint items

- **R1 — done.** `getContextSampleRate()` ensures the context and reads its live rate; there is no 48000 fallback in the engine. `resolveContextSampleRate()` and `directorWorld` catch and fall back (last known rate, or the narration-only world) instead of throwing into a director step. The test "director world before context does not throw" covers it.
- **R2 — done.** `readLocalTextFile` uses `expo-file-system/legacy` `readAsStringAsync`; both `M7WorldCache` and `loadLandcoverCells` use it. No `fetch` of `file://` left.
- **N2 — done.** `failedGridShas` skips a grid sha after its first failure and is cleared on reset.

## Steps 5–8

Settings match the brief: Music and Surroundings sliders clamped to −24…0 dB, Hush on by default, Beacons on by default (missing kv means true), Chime shown only when the region has a chime/arrival uiCue and off by default. The M7 director acceptance test is a good addition.

## Follow-up (not blocking)

- N3. When no sample rate has ever been available, `narrationDecodeHz` is `0`. That only happens if the AudioContext can't be created (so nothing plays anyway), but in a later Lane B task make the engine treat a decode hint of `0` as "decode at the context's rate" or skip the hint, and add a test.

## CI note

The failing `db` job on f46ca44 was infrastructure (the Docker registry answered "Data limit exceeded" while pulling Supabase images), not this code. It reruns when the branch is brought up to date.
