# Brief: M5f map overhaul (tilted 3D map, story beacons, brand-blue base map)

**Milestone:** M5f (BUILD_PLAN, M5)
**Lane:** B
**Branch:** `b/m5f-map-overhaul` from `master`, cut after #59 (M7-B1) merges
**Author:** architect, 2026-11-30
**Read first:** `AGENTS.md`, `docs/adr/0007-map-overhaul.md`, `docs/design/MOBILE_HOME_STANDARDS.md` (§2.2, §3–§7), `docs/adr/0006-map-home.md` (decision 1 still stands), `docs/adr/0002-map-provider.md`
**Visual reference:** the "InTell map overhaul" design canvas, boards **E · 3D concept, night** and **E · 3D concept, day** (Jordan has the link)

## Goal
The home map looks like the approved boards: a tilted map in brand blue with Google's simple 3D buildings, story beacons instead of rings, white ground ripples that reach each grove's edge, a soft breathing grove pool, and no story-web lines. Performance holds with 300 fragments on the Pixel.

## Decisions already made (don't revisit)
- ADR 0007 Accepted: tilted camera; Google simple 3D buildings; brand-blue styling; beacons; ground ripples to the grove radius; soft pool, no outline; no story-web lines or cross-grove arrows.
- ADR 0002 stands: Google Maps through `react-native-maps` with `PROVIDER_GOOGLE`. No Mapbox, no game engine, no photorealistic tiles.
- ADR 0006 decision 1 stands: the grove boundary comes from the pack, unchanged. Pulse kinds (`"tier"`, `"changed"`, `"none"`) are unchanged in shared code.
- All values come from MOBILE_HOME_STANDARDS. Where the spike shows a value can't be done, report it; don't invent a substitute.

## Out of scope (don't do these)
- Any change to `packages/shared`, `supabase/` or the pack format (`crossGroveLinks` stays in the pack; the phone just stops reading it).
- Chronicles (M8-B), **the story bubble** (it comes with M8-B; keep today's tap sheets, restyled to §2.2), Embark changes, audio.
- Creating Map IDs or changing anything in Google Cloud (Jordan does that, if the spike shows it's needed).

## Hard constraints most at risk
- **Keys:** never read, print or log the Maps key in `apps/mobile/.env`.
- **Location privacy:** no coordinates in logs; `device_id` at most 8 characters; walk layouts stay in gitignored `local/`.
- **No new dependencies** without Jordan's OK (ask in the plan, with reasons).
- **The phone:** Lane B - Primary installs; no adb screencap or screenrecord unless Jordan's prompt for that task allows it.
- **Reduce Motion** must stop all ambient motion (§7).

## Part 0: Spike, then STOP
On a throwaway branch off `b/m5f-map-overhaul` (`b/m5f-spike`), answer each question on the Pixel with a release build. Use the demo or fixture groves, never a real walk layout.

1. **Tilt:** camera pitch 45° with `pitchEnabled` off. Does the map stay smooth, and do the top bar and bottom buttons still have room? Try 40°, 45°, 50° and 55°.
2. **3D buildings:** do Google's 3D buildings appear at zoom 17 and closer with today's JSON `customMapStyle` (no Map ID)? Can their fill color be set that way? If 3D buildings need a vector Map ID with cloud styling, say so and stop there for that item. Don't create one.
3. **Styling:** can the JSON style produce §3.2 (blue land, grey streets with no casing, label colors with halos, hidden POIs)? List anything it can't do.
4. **Beacons:** billboard `Marker` images (sphere plus stem) per tier, state and theme, with the bob done as pre-rendered frames on the shared clock (today's `pulseClock` pattern). How many frames look smooth? Measure frame drops with 300 fragments.
5. **Ground ripples:** compare (a) `Circle` overlays with animated radius and alpha, and (b) `GroundOverlay` image frames. The ripple must scale with the ground (feet, not points). Animate on-screen fragments only. Measure both with 300 fragments.
6. **Soft pool:** a `Polygon` from the pack boundary with breathing fill alpha. Can it have a soft edge (stacked offset polygons, or a pre-rendered `GroundOverlay`), or only a hard one? What does each cost?
7. **Horizon haze:** a plain gradient `View` over the top of the map (§3.3).

**Report** (`docs/briefs/M5f-spike-report.md`, committed on the spike branch, plus a PR marked "spike, do not merge"): a short answer per question, frame-drop numbers, what Jordan should look at on the phone, a recommendation per item, and the build plan for Part A. Then **stop for architect review**. Lane B - Primary installs the spike APK for Jordan's look.

## Part A: Build (after the spike review)
Only after the spike review is written. The plan you propose in the report decides the details. Expected:
1. The new day and night map styles (§3.2) and the camera tilt (§3.1).
2. Beacons for every state and tier, by day and by night (§5.1, §5.2), with Reduce Motion (§5.3).
3. Ground ripples (§5.3) and the grove pool (§4.2–§4.3).
4. Remove the story-web lines and cross-grove arrows from the map (§6). Stop reading `crossGroveLinks` on the phone, but keep parsing schema 4 packs as they are.
5. The chrome restyle (§2.2) and the horizon haze (§3.3).
6. Tests: the beacon state per marker state and theme; ripple radius per tier (from the shared constants); Reduce Motion turns every animation off.

## Files and modules expected to change
- `apps/mobile/src/map/*` (HomeMap, markers, styles, pulse clock)
- `apps/mobile/assets/beacons/*` (new images; generated by a script in the repo, like the marker art)
- `apps/mobile/src/map/styles/day.json`, `night.json`

## Acceptance criteria
- [ ] The map matches the approved boards by day and by night, by Jordan's eye on the Pixel.
- [ ] 300 fragments pan smoothly on the Pixel (report frame drops).
- [ ] Reduce Motion: no bob, no ripples, no breathing.
- [ ] No story-web lines or arrows on the map; unlocks unchanged.
- [ ] `pnpm lint && pnpm typecheck && pnpm test` green locally and in CI (`check` + `db`).

## Plan checkpoint
Part 0 **is** the plan. Stop after the spike report for architect review.

## Report back with
1. Summary and `git log --oneline`
2. Lint, typecheck, test and build output
3. Deviations from this brief, and why
4. Open questions, including anything in MOBILE_HOME_STANDARDS §8
