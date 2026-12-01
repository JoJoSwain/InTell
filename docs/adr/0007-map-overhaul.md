# ADR 0007: Map overhaul: a tilted 3D map, story beacons and a brand-blue base map

## Status
**Accepted**, 2026-11-30. Decided by the product owner (Jordan "JoJo" Swain) with the architect (Claude), after a research pass on how leading map apps (Google Maps, Apple Maps, Uber, Pokémon GO, Snap Map) make the important things stand out. Approved from the "InTell map overhaul" design canvas (boards **E · 3D concept, night** and **E · 3D concept, day**, plus **F · Story bubble, night** and **F · Story bubble, day** for decision 7).

Amends **ADR 0006** decisions 2 (how pulses look), 3 (the story web is no longer drawn) and 4 (the base map). ADR 0006 decision 1 (the derived grove boundary) and decision 5 (grove pack schema 4) **stand unchanged**. Keeps **ADR 0002** (Google Maps, online).

Every visual value lives in `docs/design/MOBILE_HOME_STANDARDS.md` (§2.2, §3–§7, rewritten the same day). This ADR records the decisions and what they change.

## Context
On the phone, the first home map read as a plan drawing with ink rings. Jordan wanted the map tied closely to the brand (the Replaceplace Deep blue `#295E7C`), simpler, and with the stories far more prominent. The research found the same rules in every app studied:
- the base map steps back so content can lead (Apple's "muted" style, Uber's minimal data base maps, Google's palette cut from 700+ colors to 25)
- contrast in lightness beats contrast in hue (brick `#B9574A` on the Deep blue is only about 1.5:1)
- motion catches the eye, but only on top of something that is always there (Google's blue dot, Pokémon GO's PokéStops)
- height makes a symbol rise to the front (Pokémon GO)

## Decisions

### 1. A tilted 3D map
- The home map uses a **tilted camera** (default pitch **45°**; confirmed in the M5f spike). Changing pitch must keep the current center and zoom.
- **Google's simple 3D buildings** (vector map, zoom 17 and closer) are on, colored in the brand blues. Google allows a fill color only, and shades the walls itself.
- **Not chosen:** Google's photorealistic 3D (it's photography, so it can't take the brand look, and it's a separate SDK) and true 3D models on a different map engine (Mapbox model layers or a game engine). Both would mean replacing the map stack for little gain over upright billboards.
- **Map ID:** **not needed.** JSON `customMapStyle` shows 3D buildings with the §3.2 fills on the Pixel (M5f spike). No Dynamic Maps billing for a vector Map ID.

### 2. A brand-blue base map
- Blocks (land) in the Deep blue by night and a light tint of it by day; streets in soft light grey with **no casing**; Google-style street labels.
- No business, POI, parking or gas-station icons (the no-cars rule, unchanged). Transit stations/lines are shown (Embark). Bike paths/lanes when JSON styling can show them.
- The plan-drawing and blueprint styles, and the aerial option, are retired.
- Day and night still switch with the story's Day/Night window (unchanged).

### 3. Story beacons replace marker rings
- Each fragment is a **beacon**: a shaded sphere on a short stem of light, standing upright and always facing the camera.
- **Tier shows by size** (sphere 22, 16 and 12 pt for Root, Branch and Leaf).
- **Color by theme:** brick by day, brand ochre by night.
- QR (physical) fragments look the same as the others, as before.

### 4. Ground ripples draw the grove
- Each unexplored fragment sends a **white ripple** across the ground, from its point out to its grove circle (Root 250 ft, Branch 150 ft, Leaf 100 ft, the same constants as ADR 0006 decision 1). Overlapping ripples trace the grove's shape.
- **Changed** fragments ripple in the accent green, as before.
- The grove is drawn as a **pool** that breathes, with a **hard edge** and **no outline** (M5f spike: hard polygon preferred). The boundary itself, and everything it decides (session start, the grove-name chip, grove-edge music fades), is unchanged.
- **Pulse kinds are unchanged in code:** `"tier"`, `"changed"` and `"none"`. `"tier"` now means a white ripple.
- The beat: ripples and the pool's breathing run on **every other beat** of the shared one-second clock (every 2 seconds).

### 5. The story web is not drawn
- Lines between linked fragments, and the cross-grove arrows, are **removed from the map**. Embark's routing replaces the arrows.
- **Data:** prerequisite links still drive unlocks (unchanged). Grove pack schema 4's `crossGroveLinks` stays in the pack but is **no longer read by the phone**. It's removed at the next grove pack schema bump. There's no bump for this alone.

### 6. States (defaults; Jordan confirms on the phone)
- **Completed:** the beacon stays and its sphere turns beige, with no ripple.
- **Locked, or outside its Day/Night window:** a shorter, faded beacon with no ripple. A look that tells these two apart is still open (worksheet 3.3).

### 7. Tapping a beacon opens the story bubble (decided later the same evening)
- Tapping any beacon makes the story "speak" in a **comic-style bubble** above it, joined to the beacon by a half circle and two small circles. It **replaces the marker sheet and the teaser pop-up** (PRODUCT_SPEC §4).
- **The map glides** so the beacon and its bubble sit together in the middle of the screen.
- **The bubble holds:** a Deep-blue ribbon with the **grove name** in white, a close button, the fragment's **teaser**, and **up to three character cards**.
  - **Met characters** show mini Chronicles card fronts with their names. Tapping one **opens Chronicles with that card enlarged** (CHRONICLES_SPEC §5).
  - **Characters not met yet** show the card back with a silhouette and a **?**, and no name.
- **Not shown:** the fragment's title, its tier, explored/unexplored, distance, or a "walk here" line.
- **No new data.** The bubble uses the grove pack's `fragments[].characters` and the region pack's `chronicles.characters` (both already in schema 4 and schema 3). Characters without a Chronicles card are left out; major before minor; at most three.
- **Defaults (confirm on the phone):** changed fragments show their change teaser; completed fragments get a Replay button; physical fragments say "Scan the code here to listen."

## Consequences
- **Lane B, M5f (map overhaul):** a spike on the Pixel first (tilt, 3D buildings, the blue styling, beacons, ground ripples, the soft pool, performance with 300 fragments), stopping for review. Then the build. Brief: `docs/briefs/M5f-map-overhaul.md`.
- **Lane B, M8-B (Chronicles on the phone):** also builds the story bubble (MOBILE_HOME_STANDARDS §5.4), since it needs the met-character state and the enlarged card. Until then, M5f keeps today's tap sheets, restyled.
- **Lane A:** nothing now. `crossGroveLinks` is dropped at the next grove pack schema bump. A small follow-up: a publish-checklist **warning** when a fragment links more than three characters that have Chronicles cards (only three fit in the bubble).
- **Claude** updates DESIGN.md, the rest of PRODUCT_SPEC (the Home: Map row; the two tap bullets are updated now) and DATA_MODEL (the `crossGroveLinks` note) when M5f merges.
- **Jordan:** no Map ID needed after the M5f spike.
