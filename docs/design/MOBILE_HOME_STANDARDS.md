# InTell mobile home screen: design standards

**Decided:** 2026-11-22 design session (Jordan and Ashley, with Claude).
**Status:** source of truth for the DESIGN.md mobile rewrite and the M5b brief. Where this document and DESIGN.md §1–§4 disagree, this document wins until DESIGN.md is rewritten.
**Follow-up decisions (same night):** the plan-drawing and blueprint map (§3A), the buffer union as the real grove boundary, with locked fragments and islands included (§4.1), web lines that show the logic chain, with arrows for cross-grove links (§6), and a still Reduce Motion pulse (§5.3).
**Changes on 2026-11-23, after the first look on a phone:**
- The grove's outline itself now fades gently, replacing the outward halo (§4.3).
- Markers have solid centers (§5.1).
- Every unexplored pulse is the Root brick red (§1.2, §5.3).
- Every ring is 2.5 pt (§5.1).

**Map overhaul on 2026-11-30 (ADR 0007):** a tilted map in brand blue with Google's simple 3D buildings, story beacons instead of rings, white ground ripples that reach each grove's edge, a soft grove pool instead of an outline, and no story-web lines. Tapping a beacon opens a comic-style story bubble (§5.4). §2.2, §3, §4.2–§4.3 and §5–§8 are rewritten. Reference: the "InTell map overhaul" design canvas, boards **E · 3D concept, night** and **E · 3D concept, day**.

**Living references:** the home-screen canvas, the Color Lab and the decision worksheet (links in the session notes; ask Claude to re-share). The canvas holds both base-map directions (§3) side by side.

Units: **pt** means iOS points or Android dp. **ft** means real-world feet on the ground.

---

## 1. Brand foundation

### 1.1 Palette (worksheet 1.1: the brand palette)
From the Replaceplace brand guide: InTell's pathway color is **Deep blue `#295E7C`**, the guide's beige is `#F7F0E5`, and the warm brand colors are ochre, amber, clay and brick. The typeface is Questrial.

| Token | Day | Night | Use |
|---|---|---|---|
| `bg` | `#F7F0E5` | `#10171C` | App background |
| `surface` | `#FFFDF9` | `#18222A` | Sheets, chips |
| `text` | `#1B2A33` | `#EDE6DA` | Body text, ink linework, marker rings (day) |
| `textMuted` | `#55636B` | `#A7B0B5` | Secondary text |
| `border` | `#E2D8C8` | `#2A3640` | Dividers |
| `primary` | `#295E7C` | `#7FB3CF` | Embark, primary actions |
| `onPrimary` | `#FFFFFF` | `#10171C` | Text on primary |
| `accent` | `#4D654E` | `#8FAE91` | Changed-fragment pulse, "now playing" (brand forest green) |

Every text pair passes WCAG AA by day and night (checked in the Color Lab).

### 1.2 Tier colors (worksheet 1.2: all warm, tuned)
A dark-to-light ramp, so the tiers stay distinct for every type of color vision.

| Tier | Day | Night |
|---|---|---|
| Root | deep brick `#763329` | brick `#B9574A` |
| Branch | brand amber `#B06511` | bright amber `#E3953F` |
| Leaf | light ochre `#DBAA5A` | pale ochre `#F6E0AE` |

**Not used on the home map.** Beacons are brick by day and brand ochre by night, and tiers differ by size (§5, changed 2026-11-30). These colors stay reserved for other screens, such as Chronicles.

### 1.3 Typography (worksheet 1.4)
- **Questrial** (Google Fonts, OFL, single weight) for the brand voice: grove names, sheet titles, welcome and empty-state headlines, the bottom buttons, and the grove-name chip.
- **The system font** (San Francisco or Roboto) for reading: body, captions, settings and transcripts. It supports Dynamic Type and must hold at 200%.
- There's no bold Questrial. Hierarchy comes from size and color, and Questrial is never faked bold.

### 1.4 Dark mode (worksheet 1.7)
- The app switches to night colors **at the region's sunset and sunrise**, the same moment the story's Day/Night window flips (`timeWindow.ts`).
- Settings → Appearance: **"Match the story's day and night"** (default) or **"Follow my phone"**.

---

## 2. Home screen

### 2.1 The only constants
1. **The map** (full screen; §3).
2. **The bottom buttons:** Chronicle, Embark and Journal (§2.2).
3. **Settings:** a three-line menu icon, top right.
4. **The InTell wordmark,** top left. It uses the supplied artwork (SVG preferred) and is never typed or redrawn (brand rule). *Needed from Ashley.*
5. **The grove name,** top center, **only while the listener is inside a grove.** Tapping it opens the grove sheet: **Embark** (primary), then — while exploring — **Stop exploring** as a quieter secondary action (confirm first). When idle inside a grove whose auto-start is gated after a Stop, the sheet also shows **Start exploring here** (primary) for that same grove only.

Everything else is transient:
- **Map mode button** (ADR 0013): one branded control cycles **northUp → follow → compass → northUp**. After a free pan it may reappear to return the listener to follow/compass. While compass mode is on, the button shows the compass state (e.g. ✦). Persist **mode name only** between launches (never heading).
- **Compass needle** (top right, under Settings; 32 pt glyph in a 44 pt tap target) appears **only in compass mode** (including when heading is ~0°) and hides in northUp and follow. Tapping it returns toward north-up.
- The Embark route bar, teaser pop-ups and the playing overlay appear only while in use.

### 2.2 Controls

| Element | Spec |
|---|---|
| Chronicle, Journal | Floating pills, 48 pt tall, 16 pt side padding, Questrial 16, radius 24 |
| Embark | Raised pill, 60 pt tall, 26 pt side padding, Questrial 19, radius 30, sits 8 pt higher than the side pills; `primary` fill, `onPrimary` text |
| Bottom row | 16 pt from the screen edges, 34 pt from the bottom, 8 pt minimum gap (it must fit a 360 pt-wide phone) |
| Grove-name chip | 40 pt tall, Questrial 17, radius 20, with a small down chevron |
| Settings | 44 pt circle, three 2 pt lines |
| Top row | 56–58 pt from the top of the screen (below the status bar) |

- **Day (changed 2026-11-30):** chips, the side pills and Settings are white with a soft shadow (0 2 pt 6 pt, `#163447` at 18%). Embark is `primary` fill with `onPrimary` text. The wordmark is Deep blue.
- **Night:** the same white chips and pills. Embark is beige `#F7F0E5` with Deep blue text, because the night `primary` would disappear on the blue map. The wordmark is white.

---

## 3. Base map: **tilted, brand blue, with simple 3D buildings** (decided 2026-11-30, ADR 0007)

The plan-drawing and blueprint styles (and the aerial option) are retired. The map steps back so the stories lead: flat brand-blue blocks, soft streets with no casing, and Google's simple 3D buildings.

### 3.1 Camera
- **Tilted:** default pitch **45°** (`DEFAULT_MAP_PITCH`) in **all** map modes (ADR 0013). Changing pitch must keep the current center and zoom.
- Listeners can't change the pitch in v1 (`pitchEnabled` off). Mode changes keep pitch 45° with the current center and zoom intent.
- **3D buildings appear at zoom 17 and closer** (Google's rule). The default listener zoom is close enough that a Root's grove circle spans roughly 100–140 pt. JSON `customMapStyle` is enough — **no Map ID**.

#### Map modes (ADR 0013)
Three modes on one cycling button; `rotateEnabled` stays false (rotation is programmatic only).
- **northUp** — map heading 0; after a free pan the camera may leave the listener.
- **follow** — centered on the listener, north-up (heading 0); zoom unchanged.
- **compass** — centered on the listener; map rotates with phone heading; zoom unchanged; pitch stays 45°.
- **Cycle:** northUp → follow → compass → northUp. Cold start restores the last **mode name** only (heading never stored or restored).
- **Leave compass / forced follow:** a **finger** pan or pinch (`onPanDrag` / `onRegionChangeComplete` with `isGesture === true`) exits to **northUp** at the gesture’s camera. Programmatic heading/follow updates must never count as gestures. Heading and follow center go in **one** camera call. Needle tap exits toward north-up.
- **Overlays:** while the story bubble or an enlarged Chronicles card is open, pause compass follow (preserve heading); resume the prior mode on dismiss.
- **Smoothing (compass):** ignore changes under **5°**; ease each turn over **~250 ms**; update at most **5 Hz**; shortest path around the wrap (359°→1° is 2°). Prefer true heading, else magnetic. Forward real OS accuracy; hold the last good heading when unreliable. Calibration: iOS system screen; Android non-blocking figure-eight hint in compass mode only (ADR 0013).
- **Reduce Motion:** snap in **15°** steps, at most once per second, no easing.
- Subscribe to heading while compass (or follow cone) needs it, the home map is focused, and the app is active; stop in the background. Shared `HeadingService` with foundation wobble (ADR 0009).
- **Privacy:** heading is never stored, sent, or logged (same rule as coordinates). Mode-name kv only; privacy tests cover that entry.

### 3.2 Colors (Google map styling)

| Feature | Day | Night |
|---|---|---|
| Land (the blocks between streets) | `#9DBDCF` (a light tint of the Deep blue) | **Deep blue `#295E7C`** |
| Streets, all classes | `#EBF2F5`, **no casing** | `#6E90A4` (the light grey `#D6DCE0` at 40% on the blue), **no casing** |
| Major streets | Same colors, wider (Google's road widths) | Same |
| Water | `#86B4CF` | `#173F58` |
| Parks and natural areas | `#A9CBB4` (soft brand-green tint) | `#2E6158` |
| 3D buildings (zoom 17+) | Fill `#C6DAE5` | Fill `#3B7597` |
| Labels | Text `#4A5258`, halo `#FFFFFF` | Text `#DCE6EC`, halo `#23506A` |
| Shown | Transit stations and lines; bike paths/lanes when the map style can show them | Same |
| Hidden | Businesses, POIs, parking, gas stations, and anything car-related (the no-cars rule) | Same |

- **Labels** use Google's label font (it can't be changed). Street names follow their streets, as in Google Maps.
- **3D buildings:** Google allows a fill color only and shades the walls itself. JSON styling is enough (no Map ID; confirmed on the Pixel in the M5f spike).
- **Transit:** shown (Embark routes by walk, bike and transit). **Bike paths:** use JSON style where possible; Google's dedicated bicycling layer is not exposed by `react-native-maps` today.

### 3.3 Horizon haze
**None.** Removed after the phone look (2026-12-01); the tilted map has no sky fade overlay.

---

## 4. Groves

### 4.1 Shape: the union of buffers
- The grove is the **union of a circle around every fragment:** Root **250 ft**, Branch **150 ft**, Leaf **100 ft**.
- **No blending:** arcs meet at sharp points, drawn as true circular arcs with miter joins.
- **Merge distances** (two fragments join only if their circles overlap):

  | Pair | Merge distance |
  |---|---|
  | Two Leaves | 200 ft |
  | Leaf and Branch | 250 ft |
  | Two Branches | 300 ft |
  | Branch and Root | 400 ft |
  | Two Roots | 500 ft |

  Farther apart, the grove forms islands (allowed; see below).
- **This shape is the grove's real boundary (decided).** It's calculated when a release publishes, from the grove's published fragments, so staff no longer draw grove polygons. It decides when a session starts and where grove-boundary music cues play. Embark still arrives at the opening root (ADR 0006).
- **Locked fragments count (decided):** they're part of the grove as unexplored territory, so every listener sees the same grove. Retired fragments don't count.
- **Islands are allowed (decided):** a grove can be several separate pieces. They're still one grove: the grove's soundtrack, name and session cover every piece.
- **Needs a write-up:** an ADR plus DATA_MODEL and pack changes, since the boundary becomes derived data (Lane A).

### 4.2 Drawing the grove: a soft pool, no outline (changed 2026-11-30; edge hard after M5f spike)
- **No outline and no dashed line.** The grove is a pool filling its shape, and the ground ripples (§5.3) trace its edge.

| | Day | Night |
|---|---|---|
| Pool | Beige `#F7F0E5` | Light blue `#5C97B8` (drawn lightening the blue beneath) |
| Edge | Hard (a single breathing polygon; no feather) | Same |

### 4.3 The pool breathes
- Its opacity eases **75% → 45% → 75%** over **2 seconds** (every other beat of the shared clock, §7), ease-in-out.
- **Reduce Motion:** a steady 60%.

---

## 5. Beacons (replace marker rings, 2026-11-30)

### 5.1 Form
- **Every fragment is a beacon:** a shaded sphere on a short stem of light. It stands upright and **always faces the camera** (a billboard), so the sphere stays round.
- **Tier shows by size:**

  | Tier | Sphere diameter | Stem length | Stem width | Gap, stem to sphere |
  |---|---|---|---|---|
  | Root | 26 pt | 18 pt | 10 pt | 6 pt |
  | Branch | 19 pt | 13 pt | 8 pt | 5 pt |
  | Leaf | 14 pt | 9 pt | 6 pt | 4 pt |

- **The stem** is fully solid at 100% opacity (no fade; bolder after the phone look, 2026-12-01).
- **The sphere** is lit from the upper left: a radial gradient centered at 34% across and 30% down, with a soft inner shadow on its lower right (inset −2, −3 pt, 4 pt blur, dark at 35%).
- **Bob:** the sphere rises **8 pt** and settles over **2 seconds**, ease-in-out.
- **Tap target:** 48 pt, centered on the beacon.
- QR (physical) fragments look identical. Their sheet says "Scan the code here to listen."

| | Day | Night |
|---|---|---|
| Sphere gradient (stops 0, 14/16%, 40/44%, 68/72%, 100%) | `#FFFFFF`, `#F4C9BC`, `#C25A49`, `#8E3A2F`, `#4E1E18` (brick) | `#FFFFFF`, `#F6E0AE`, `#DBAA5A`, `#A87A33`, `#5E4419` (brand ochre) |
| Stem | Deep brick `#763329` | Ochre `#DBAA5A` |
| Lift | Drop shadow 0 3 pt 6 pt, `#163447` at 28%, plus a short ground shadow toward the lower right (light from the upper left) | Glow 10 pt, `#DBAA5A` at 60% |

### 5.2 States

| State | Beacon | Ground ripple |
|---|---|---|
| **Unexplored** (unlocked, in window, not completed for the current contingency) | Full | **White** |
| **Changed** (unheard Story Contingency, playable now) | Full | **Forest green** (`accent`) |
| **Completed** | Full, with the sphere turned **beige `#F7F0E5`** *(default; confirm on the phone)* | None |
| **Locked** (and out of window, for now) | **Dedicated locked artwork** (`beacon-{tier}-{day\|night}-locked` PNGs) — opaque locked images, not a faded full beacon. *(Confirm on the phone.)* | None |

### 5.3 The ground ripple
- **It starts at the fragment's point and spreads across the ground to its grove circle:** Root **250 ft**, Branch **150 ft**, Leaf **100 ft**. It's measured on the ground, so it scales with zoom, and overlapping ripples trace the grove's shape.
- **Once every 2 seconds** (every other beat), easing out (`cubic-bezier(.2, .7, .3, 1)`), fading from 95% to clear as it grows.
- **Look:** a white ring 1.5 pt wide with a white fill at 22%. **By day** it also has a thin brand-blue edge just outside it (`#295E7C`, 0.8 pt, at 70%) so it reads on the pale ground.
- **Only unexplored and changed fragments ripple.**
- **Reduce Motion:** no ripples and no bob. Instead, a still white ring at the grove circle at 35% (green for changed).
- **Performance:** animate only the fragments on screen (target: 300 fragments panning smoothly on a mid-range Android).

### 5.4 The story bubble (tapping a beacon; decided 2026-11-30)
Tapping any beacon makes the story "speak" in a comic-style bubble. It replaces the marker sheet and the teaser pop-up. Reference: the "InTell map overhaul" canvas, boards **F · story bubble, night** and **F · story bubble, day**.

**On tap**
- **The map glides** (about 0.35 s, ease-out) so the beacon and its bubble sit together in the middle of the screen, with the beacon just below center. The camera doesn't zoom or tilt.
- **The map dims:** night `rgba(8,20,28,0.38)`, day `rgba(22,52,71,0.18)`.
- **The tapped beacon gets a halo:** a 60 pt radial glow behind its sphere, night `#DBAA5A` at 55% and day `#763329` at 35%, fading to clear at 70% of its radius.
- **The trail pops out** from the beacon upward (each circle 0.25 s with a slight overshoot, 0.08 s apart). Then **the bubble springs open** from its bottom center (0.4 s, starting at 0.2 s).
- **Reduce Motion:** no glide (the map jumps), and the trail and bubble fade in over 0.2 s.

**The bubble** (the same by day and by night)

| Part | Spec |
|---|---|
| Size and place | **300 pt wide**, centered on the screen; height fits its content |
| Shape | Corner radius **15 pt**; fill `#FFFDF9`; outline **1.25 pt** `#1B2A33` |
| Lift | Shadows `0 5 pt 0 rgba(27,42,51,0.18)` and `0 10 pt 24 pt rgba(10,24,34,0.22)` |
| Ribbon (header) | Deep blue `#295E7C`, at least 48 pt tall, following the top corners, with no line under it |
| Grove name | In the ribbon: **Questrial 21/26 pt, white**, one line, trimmed with "…" if too long |
| Close | A **×** at the right of the ribbon: an 18 pt white icon, 2 pt stroke, in a **44 pt** tap target |
| Body | Padding 12 pt top, 16 pt sides and bottom |
| Teaser | System font **15/21 pt**, `#55636B`, **at most 3 lines** (trimmed with "…"); 16 pt below it |
| Label | "CHARACTERS · *n*": system font 12/16 pt, medium, uppercase, letter-spacing 0.08 em, `#55636B`; 8 pt below it |
| Character row | Up to **three** cards, centered, **12 pt** apart |

**Character cards** (mini Chronicles **simple** cards, 5:7, **80 × 112 pt**; design sizes and states in ADR 0011)
- **Met:** the simple card front (scaled ADR 0011 anatomy: outline, art window, grove key-colour period dot). The **name** is below the card: system font 13/16 pt, medium, `#1B2A33`, one line. **Tapping it opens Chronicles with that card enlarged** (CHRONICLES_SPEC §5 / ADR 0011). The card flies from the bubble to its enlarged place, and closing the card returns to the map with the bubble still open. It's a button, labeled "Open *name* in Chronicles" for screen readers. It dips slightly while pressed.
- **Not met yet:** the card back with a head-and-shoulders **silhouette** and a large **?**, label "Not yet met". No name. It isn't a button: a tap gives a small wiggle only, and screen readers say "A character you haven't met yet". (This differs from the Chronicles grid, where a face-down card is a plain logo back with no silhouette.)
- **Which characters:** the fragment's characters (grove pack `fragments[].characters`) that have a Chronicles card (region pack `chronicles.characters`). Major before minor, then in Chronicles order. **At most three** are shown (bubble stays 300 wide, cards 12 pt apart). If none have cards, the label and row are left out.

**The trail** (the bubble's "speech" pointing at the beacon)
- A **half circle** (22 pt across) grows out of the bubble's bottom edge, above the beacon. It's part of the bubble: same fill and outline, with no line where it joins.
- Below it, **two circles** (12 pt, then 8 pt) lead down to the beacon's sphere, **2 pt apart**, each with the bubble's fill, outline and a `0 3 pt 0 rgba(27,42,51,0.22)` shadow.

**What changes by state** *(defaults; confirm on the phone)*
- **Changed** (an unheard Story Contingency): the writers' **change teaser** replaces the teaser.
- **Completed:** a **Replay** button (44 pt tall, Deep blue, white label) under the character row (CHRONICLES_SPEC §8).
- **Physical (QR):** one line under the teaser, "Scan the code here to listen."
- **Locked or out of window:** the teaser and characters, as shown. No title, transcript or audio (unchanged rule).

**Closing:** the **×**, a tap anywhere on the map, or the system Back. The map stays where it glided to.

---

## 6. Story web: not drawn (changed 2026-11-30)
- **The lines between linked fragments and the cross-grove arrows are removed from the map** (ADR 0007). Embark's routing replaces the arrows.
- Prerequisite links still drive unlocks. The pack's `crossGroveLinks` stays until the next grove pack schema bump, but the phone no longer reads it.

---

## 7. Motion: one shared clock
- **One 1-second clock** drives everything.
- **On every other beat (every 2 seconds):** the ground ripples and the pool's breathing.
- **The bob** runs on the same 2-second cycle.
- **No other ambient motion on the home map.**
- **Reduce Motion** stops all of it.
- Nothing flashes faster than 3 times per second.

---

## 8. Open items
1. **Completed and locked beacons:** confirm the §5.2 looks on the phone (locked already uses dedicated locked artwork in code).
2. **Locked vs out-of-window:** both look the same today (worksheet 3.3; for example, a small sun or moon badge).
3. **Water and park colors** (§3.2): tuned after the M5f spike; Jordan may still adjust on the phone.
4. **Labels on a tilted map:** whether Google keeps them flat on the ground or facing the camera.
5. **Pitch:** default is 45°; whether listeners may change it later is still open.
6. **Story bubble defaults** (§5.4): the change teaser, the Replay button and the "Scan the code here" line.
7. **Map layers by zoom:** turn map layers on and off at zoom thresholds (Jordan, 2026-11-30; later, not M5f).
8. **Bike paths:** if JSON styling isn't enough, decide whether to wait for a `react-native-maps` bicycling-layer API (no new dependency for M5f).
9. **Not reached yet:** Embark card and journey passage (4.2, 4.4), welcome cards and location explainer (6.3, 6.4), portrait style (5.6), app name and icon (1.6), and the remaining unstarred worksheet rows.

## 9. Assets needed from Ashley
- The **InTell wordmark**, SVG preferred.
- Later, if chosen: per-grove illustrated overlays (a ground overlay inside the grove).
