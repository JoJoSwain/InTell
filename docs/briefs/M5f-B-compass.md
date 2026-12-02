# Brief: M5f-B compass mode (opt-in map rotation)

**Milestone:** M5f follow-up (BUILD_PLAN M5)
**Lane:** B
**Branch:** `b/m5f-b-compass` from `master`, **after #70 (M5f Part A) merges**
**Author:** architect, 2026-12-01
**Decided by:** Jordan, 2026-12-01: rotation is **opt-in**, never automatic.
**Read first:** `AGENTS.md`, `docs/design/MOBILE_HOME_STANDARDS.md` §2.1 (Recenter), §3.1 (Camera), §7 (Motion), `docs/adr/0007-map-overhaul.md`

## Goal
Listeners can switch the map into **compass mode**, where "the way I'm facing is up", and back to north-up. It's off by default.

## The behavior (decided)
- **Recenter** (shown after the listener pans away; §2.1):
  - **First tap:** center on the listener, **north up** (today's behavior), pitch 45°.
  - **A second tap**, while already centered: **compass mode** on. The map rotates so the phone's heading is up and keeps following as the listener turns. The Recenter button shows a compass state while this is on.
- **Leaving compass mode:** tap the compass/Recenter button again, or **drag the map**. Either returns to north up, keeping center and zoom.
- **While in compass mode:** keep **pitch 45°** and the current zoom. The camera stays centered on the listener.
- **A small compass needle** (top right, under Settings, 32 pt, 44 pt tap target) appears only while the map isn't north-up. Tapping it returns to north up. It hides at north up.
- **Smoothing (required):**
  - Ignore changes under **5°**.
  - Ease each turn over **about 250 ms**.
  - Update at most **5 times a second**.
  - Use the shortest way around (359° → 1° turns 2°, not 358°).
  - Prefer true heading when available, else magnetic.
  - If heading accuracy is poor (the OS reports it unreliable), hold the last good heading and show nothing alarming.
- **Reduce Motion:** turn in steps with no easing, ignoring changes under **15°**, at most once a second.
- **Only while the map is on screen.** Stop the heading subscription when the app is in the background, the screen is off, or another screen covers the map.
- **Privacy:** heading is never stored, sent or logged (the same rule as coordinates).
- **The story bubble (§5.4, later in M8-B):** the map's glide-to-center keeps the current rotation.
- **Rotation by gesture stays off** (`rotateEnabled` false). Compass mode is the only way the map rotates.

## Implementation notes
- Heading comes from `expo-location` (`watchHeadingAsync`), which the app already uses. **No new dependency.**
- Use the camera's `heading` with `animateCamera`, preserving center, zoom and pitch, the same as the pitch-keeps-place rule from M5f.
- Beacons are billboards, ripples are circles and the haze is an app view, so all of them already work rotated. Check that labels and beacon tap targets still line up after rotating.

## Out of scope
- Rotating automatically on session start.
- A Settings toggle (the Recenter button is the switch).
- The iOS-specific compass calibration UI.

## Docs (same PR)
Add to MOBILE_HOME_STANDARDS §3.1 a short "Compass mode (opt-in)" block with the values above, and add the needle to §2.1's transient list.

## Tests
- Recenter cycles: north-up, then compass, then north-up.
- Dragging leaves compass mode.
- Smoothing: under-5° changes are ignored; 359°/1° takes the short way.
- Reduce Motion thresholds.
- The subscription stops when the app is backgrounded.
- Heading never appears in logs.

## Acceptance
- On the Pixel (Jordan's eye): compass mode follows turning smoothly without jitter, and north-up returns cleanly.
- `pnpm lint && pnpm typecheck && pnpm test` green, plus CI (`check`, `db`).

## Report back with
PR, head sha, CI, a release APK copied to `local/apks/`, and anything you couldn't do. **Stop** for architect review. Don't merge.
