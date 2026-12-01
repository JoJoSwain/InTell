# M5f spike review (Claude, architect) — PR #69 @ a674f92, results from Jordan + Lane B - Primary (2026-11-30)

**Verdict: the spike answered every question. Part A is approved with the decisions below.** #69 stays unmerged; Part A goes on `b/m5f-map-overhaul` as its own PR.

## Decisions from the spike

| Q | Decision |
|---|---|
| Q1 Tilt | **Default pitch 45°.** Changing pitch must keep the current center and zoom (the spike's presets also zoomed out and panned north: a spike bug, not acceptable in Part A). See "Chrome" below. |
| Q2 3D buildings | **JSON style, no Map ID.** Buildings appeared at zoom 17+ with the §3.2 fills by day and night on the Pixel. No Map ID, no Dynamic Maps billing. |
| Q3 Style | Land, streets and labels approved. **Water and parks more prominent** (new values below). **Show transit stations and bike paths** (product change, Jordan; below). |
| Q4 Beacons | **8 bob frames.** Pixel at 300 fragments: 0.14% janky frames, p90/p95 6/9 ms. |
| Q5 Ripples | **`Circle` overlays** (ground-scaled). 0.19% janky, p90/p95 5/6 ms, better than GroundOverlay (0.43%, 6/10 ms) and nicer looking. |
| Q6 Pool | **Hard edge** (a single breathing `Polygon`, no feather). 0.00% janky. The overlay was too bright and too large; stacked wasn't preferred. |
| Q7 Haze | **Ship the stacked-View haze.** Approved, and it doesn't steal touches. |

## Changes to MOBILE_HOME_STANDARDS (make them in the Part A PR)

1. **§3.2 water and parks** (more prominent; Jordan judges on the phone and may tune):
   - Water: day `#86B4CF`, night `#173F58`
   - Parks and natural areas: day `#A9CBB4` (a soft brand-green tint), night `#2E6158`
2. **§3.2 transit and bike paths** (Jordan, 2026-11-30): show **transit stations and lines** and **bike paths/lanes**, because Embark routes by walking, bike and transit. Still hidden: businesses, POIs, parking, gas stations, and anything car-related (the no-cars rule stands). Transit is `transit` features in the JSON style. Bike paths: use the JSON style if it can show them. If it needs Google's bicycling layer and `react-native-maps` doesn't expose it, report it and don't add a dependency.
3. **§4.2 pool edge:** hard edge (remove the "soft, about 14 pt feather" line).
4. **§3.1:** 3D buildings need no Map ID (JSON styling works). Remove the Map ID caveat in §3.2 and ADR 0007 decision 1 ("if the spike shows…") becomes "not needed". A one-line ADR note is fine.
5. **Later, not now:** turn map layers on and off at zoom thresholds (Jordan's note). Add to §8 Open items.

## Chrome (Q1 "collision with Settings and the top ribbon")
Part A has no spike HUD. Check the top chrome (wordmark, grove-name chip, Settings) against the haze and the tilted map at 45° on the Pixel with the real layout. Keep every control fully visible and tappable inside the safe area. Report what you see in the Part A STOP. If something really collides, propose the smallest layout fix there (don't change §2.2 values on your own).

## Part A scope reminders
- Build to MOBILE_HOME_STANDARDS §2.2 and §3–§7 with the changes above. The story bubble (§5.4) is still out of scope (M8-B).
- Carry over from the spike only what Part A needs: the beacon art generator and assets (8 frames), the styles, the Circle ripples, the hard pool and the haze. **Don't carry:** the HUD, `EXPO_PUBLIC_MAP_SPIKE`, the Dev Data gate change, the theme override or the legacy style toggle.
- Remove the story-web polylines and cross-grove chevrons. Stop reading `crossGroveLinks` (the pack schema is unchanged).
- Tests per the brief, plus: changing pitch keeps center and zoom.
- STOP with: PR, head sha, CI, a release APK (SKIP_INSTALL=1) copied to `local/apks/`, and the chrome check notes.
