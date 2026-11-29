# M6 close-out

**Lane:** product walk summary (Lane A docs) · **Sources:** `M6-R1-report.md`, `M6-R2-report.md`, field walks 11-27 / 11-28 / 11-29. No coordinates.

## What M6 proved on the phone

| Walk | Scope | Result |
|---|---|---|
| **11-27** (grove 1) | Proximity triggers, unlock chain, stop-in-grove, location rules | On-site story path works; stop suppresses restart until leave + return; permission ask stays on the explainer |
| **11-28** (grove 2) | Cross-grove unlock, Correction / Contingency, day/night, QR Camera link, decode rate | Cross-grove unlock OK; rev 2 Correction and Contingency OK; QR via Camera link OK; ~9% fast playback traced to 44.1→48 kHz decode (fixed: always decode at context sample rate) |
| **11-29** (Contingency) | Contingency path, arrival latency, day-only after sunset | Contingency OK; arrival-to-sound **0.04–1.4 s** with decode-once; W2 Root day-only correctly gated after sunset |
| **11-29 R1 re-check** | Step 4, A2, A6, A10, A11, Stop-in-grove | **PASS.** Lock-screen resume rewind fixed in **#53**; ear check still pending at the next phone session |

Earlier 2× (“chipmunk”) playback was the explicit 24 kHz decode vs ~48 kHz context; fixed in R1 before the 44.1 kHz follow-up.

## Shipped in M6 (phone)

- Serial exploring runtime, pause ownership, process singleton, prefetch coalesce, decode-once, decode at context rate, playback-rate field check
- Director location / Day·Night on each fix; stop-in-grove; wrong-time map copy (`playsByDay` / `playsAtNight`); single-flight pack sync; audio-session import safe on iOS
- Listening-pass: resume breath window (2–12 s), rolling level meter, deferred AudioContext start
- Lock-screen Play remounts at resume point (#53)

PRs: **#43** (R1), **#53** (R2 / re-check).

## Carried forward (not M6 blockers)

1. **Diag meter** still reads **−100 dB during narration** (diagnostic only; rolling window).
2. **Leaf** and **Night-only (night)** fragments not walked — place them on **public ground** in the next layout.
3. **Scan / approach-heard-story UX** — replay vs message; **Jordan decides**.
4. **Unlabeled stop icon** in the media shade — design.
5. **Lock-screen resume** — ear check at the next phone session (code in #53).

## Open for M7+

Surroundings, soundtrack, Hush, beacons (platform kit in M7-A1; phone layer flip is Lane B). Admin create-flows: M7-A2.

## Verdict

**M6 accept for walked paths:** first-listen on site, unlocks, Correction/Contingency, day/night gating, physical QR, normal-speed playback, arrival latency, stop-in-grove, and the R1 re-check steps above. Remaining items are layout, design, one product UX decision, and a diagnostic meter — not reopen M6 runtime.
