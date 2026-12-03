# InTell — Product Spec (v3)

> **InTell** is both Replaceplace's app and its **story pathway**. *Find your place in story.* It brings forward **Indigeny**, the phenomenon all of Replaceplace's pathways explore: the embodied struggle between **Earth** (the physical environment) and **World** (cultural practice, history, social norms), so people explore themselves and their relationship with Place through stories met in real places. Narrated story fragments, sound effects and an adaptive soundtrack play as you move through the place itself.

v3 incorporates ADR 0004 (product realignment, 2026-11-20) and ADR 0005 (listener experience: Embark, story changes, character cards, progress; 2026-11-20 evening).

**Doc map** (read in this order):
| Doc | Covers |
|---|---|
| `PRODUCT_SPEC.md` (this file) | Purpose, principles, scope, home map, flows, requirements |
| `AUDIO_SPEC.md` | The three audio layers, the engine, mixing, Hush moments |
| `CHRONICLES_SPEC.md` | Chronicles: character cards, leitmotifs, highlights (M8) |
| `JOURNAL_SPEC.md` | *(superseded by `CHRONICLES_SPEC.md`; background only)* |
| `PARTICIPATION_SPEC.md` | *(superseded by ADR 0016; background only)* |
| `DATA_MODEL.md` | Database, content packs, device storage |
| `TECH_SPEC.md` | Architecture, mobile and admin implementation, APIs, sync, testing |
| `DESIGN.md` | Tokens, map style, components, screen layouts, copy |
| `BUILD_PLAN.md` | Milestones and acceptance criteria |
| `adr/0004-product-realignment.md` | The decisions behind v3 |
| `adr/0005-listener-experience.md` | Embark, no cars, story-change pulse, character cards, progress backup |

If docs conflict: PRODUCT_SPEC wins on behavior, DATA_MODEL on schema, AUDIO_SPEC on sound, and TECH_SPEC on implementation. ADRs 0004 and 0005 beat any older text they contradict.

---

## 1. Purpose and concept

**The core experience is being there.** A person walks a real place and meets the story where it happens: a root, branch or leaf fragment at a GPS point, inside sound effects and a soundtrack shaped by the grove and its places (each grove is one piece of music in one key, with music at each fragment built from its characters' leitmotifs; ADRs 0008 and 0009). The place's physical reality (Earth) meets the story's characters, events and moods (World) in the listener's body. Everything in InTell serves that encounter. The **Chronicle** (looking back) and the **Journal** (contributing thoughts) are supporting features and never substitute for being on site.

InTell augments a place rather than replacing it. You walk, the place speaks, and you keep your eyes on the world. The interface is deliberately minimal: a map, two sub-screens and Settings.

**Geographically flexible.** Nothing in InTell is specific to one place. Groves can be authored anywhere with GPS and phone signal. The first grove is the Farmington Bird Refuge (the George S. and Dolores Doré Eccles Wildlife Education Center).

### Core vocabulary
| Term | Meaning |
|---|---|
| **Story** | One ongoing story. Every grove is part of it. |
| **Grove** | A place where fragments cluster, drawn as a polygon (e.g. "Salt Marsh" at Farmington Bay). Staff may call it a "site"; the word never appears in the app. |
| **Fragment** | A narrated audio clip anchored to a GPS point that plays within its trigger radius (or by scanning a physical marker) |
| **Root / Branch / Leaf** | Fragment tiers: narrative weight, trigger priority and marker color (ADR 0003). A **Root Start** opens a thread; a **Root End** (`is_ending`) closes one. |
| **Prerequisites / logic chain** | What must be completed before a fragment unlocks: groups that are all required, where any one member satisfies a group (AND of ORs). Prerequisites may be in other groves (plot bridges). Taking one route never closes another. |
| **Completed** | The listener played the fragment's current version to the end, on site. Partly played fragments are "started" and unlock nothing. |
| **Physical marker** | A fragment unlocked by scanning a QR code on a physical object at the spot. It appears on the map and follows the logic chain. |
| **Teaser** | One authored line per fragment, shown when a locked marker is tapped. It pairs a place cue with a story cue. |
| **Day / Night** | Every fragment version, sound layer and music cue is tagged Day or Night, set by the region's sunrise and sunset. |
| **Story Contingency / Story Correction** | A new revision that changes the story (listeners must hear it again before new fragments unlock) or only fixes it (no reset) |
| **Surroundings** | Randomly arranged sound effects and beds that match where you are, by geofenced zone |
| **Soundtrack** | A grove's music in one key: a foundation (the tonic) and a texture, plus the **fragment music** of the place you're near (its chord and figures built from its characters' leitmotifs), rising as you approach, in time with the grove (ADRs 0008, 0009) |
| **Hush** | A moment when all synthetic sound fades and a whispered "Listen." invites you to hear what's really there |
| **Chronicles** | Your deck of character cards: every primary character in the story, earned by meeting them, with their melody, highlight replays, and **Earlier** story-history rows after a Contingency (CHRONICLES_SPEC; ADR 0015) |
| **Journal** | The place listens: calling points where the place asks aloud and you answer in words that writers draw on (ADR 0016; built in M9 after legal review) |
| **Calling point** | An authored Journal landmark (not a story fragment) where the place may call; marked on your map only after you answer (ADR 0016) |
| **Release** | A batch of content published together (staff-side only) |

### Success measures (details in TECH_SPEC §9)
Taking part (visits, fragments completed) · depth (share reaching branches and leaves) · return (6-month device cohorts) · contribution (Journal entries, ideas that grew) · optional connection check-in. These follow the business plan's learning measures; InTell never claims clinical, wellbeing or screen-time outcomes.

---

## 2. Principles (these break ties)
1. **The place comes first.** Every feature serves the on-site encounter. Nothing lets a first listen happen off site.
2. **The environment is the interface.** A map, Chronicles, **Embark** and Journal buttons, Settings, and a dark playing overlay. No feeds, search, lists of nearby content, streaks, badges, percentages or push notifications.
2a. **Hands-free.** The story starts itself when you arrive. There's never a Play button for a first listen, so the phone can stay in a pocket. **One story fragment plays at a time**, layered over the surroundings and soundtrack; two fragments never overlap. A first listen is **per Day/Night version** on site for the current Contingency epoch (ADR 0014): finishing Day does not consume Night, and the reverse.
3. **In situ first.** New fragments play only on site. A fragment can be replayed only after it has been completed on site.
4. **Sound accompanies reality.** Surroundings are mixed low, with Hush moments; wildlife calls never play on the speaker (AUDIO_SPEC §1).
5. **Replaceplace makes everything that plays.** Writing, narration, music and sound effects are produced by Replaceplace staff, for creative control and quality. Writing is always human. Audio combines studio and field recordings with audio staff generate in production (for example in ElevenLabs), every file passes the same checks, and its provenance is recorded (ADR 0009). The app itself never generates content. Listeners' Journal entries inform the writers; they're never played, shown or credited.
6. **Show where the story leads, not what it says.** The map reveals fragments as the story chain unlocks them (ADR 0010): roots from the start; others after any prerequisite is completed. Revealed-but-locked fragments use the locked look in MOBILE_HOME_STANDARDS §5.2 and show their teaser only; unrevealed fragments are not drawn.
7. **Earth and World meet in the body.** Fragments and teasers point to real sounds, textures and things in the place, and tie them to the story.
8. **Anonymous by default.** No listener accounts. Location leaves the phone only when the listener asks Embark for a route, and it's never stored or logged. Story progress stays on the phone and travels with the phone's own iCloud or Google backup (ADR 0005 §1).
9. **Accessible by default.** Transcripts, screen readers, large text, reduced motion, a more forgiving accessible trigger, image alt text.
10. **The journey is part of the adventure.** InTell helps people arrive on foot, by bike or by public transit. **Cars aren't part of the experience:** no driving routes, parking or car information anywhere in the app. Arrival logistics are left to the listener (ADR 0005 §6).

---

## 3. Scope

### 3.1 Mobile app (iOS and Android, native, Expo)
| Area | v1 |
|---|---|
| Launch | Static splash → branded Replaceplace intro, a positive/negative swap (about 4.5 s, skippable by tap; every cold start; see `docs/briefs/M5e-brand-intro.md`) → first-launch welcome (2 cards + location explainer) |
| Home: Map | Google base map (online): brand-blue day/night (ADR 0007); user puck; each grove's drawn outline from **revealed** fragments only (ADR 0010; pack boundary still gates the session); beacons for revealed fragments (unexplored pulse; revealed-but-locked and out-of-window per MOBILE_HOME_STANDARDS §5.2); one cycling map-mode control (**northUp → follow → compass**, ADR 0013); the grove's name at top center while you're inside it; **Chronicle** (bottom left), **Embark** (center), **Journal** (bottom right); **Settings** (top right) |
| Embark | Routes to the nearest grove's opening (its first root) **on foot, by bike or by transit**, drawn on InTell's own map (Google Routes API through the `embark` relay); optional journey passage per mode; no driving, no spoken turn-by-turn (§5.4, ADR 0005 §5) |
| Story playback | Automatic proximity triggering with tier priority, one fragment at a time; QR scan for physical markers (plays automatically on a successful scan); the accessible trigger; Day/Night version selection; replay after a Story Contingency; the dark playing overlay with pause; lock-screen controls |
| Surroundings | Generative ambience from zones or land cover; Day/Night and month aware; wildlife-safe |
| Soundtrack | Per grove: foundation + texture stems (Day/Night), fragment music per fragment or story version that rises inside the fragment's circle and starts on the bar; swell points under narration; a breath at sunset and sunrise (the music fades out and back in); crossfades (AUDIO_SPEC §4–5, ADRs 0008, 0009) |
| Hush | Periodic silence (every 5–10 min at random) with a "Listen." cue (setting, default on) |
| Locked cue | One standard voice line (e.g. "Getting closer…") at a locked fragment, at most once per fragment per day |
| Chronicles | A grid of character cards, three across: met primary characters face up, the rest face down; each card has the character's art, name, home grove, melody button, a short description, up to three highlights, and **Earlier** history under moments after the current Contingency is completed on site (CHRONICLES_SPEC; ADR 0015) |
| Journal | The place listens (ADR 0016): calling points speak first; you answer by voice-to-text (or typing); answers are anonymous to staff; sharing and sprouts as in the ADR. Built in M9 after legal review. |
| Settings | Text size; audio mixer (Story, Music, Surroundings); Hush on/off; arrival chime; playback speed; headphones tip; accessibility (accessible trigger, reduced motion, high-contrast markers); downloads (cellular Ask / Off / Always per ADR 0012); privacy (what we collect, where progress lives and that it travels with the phone's backup, Delete my data, Reset device ID); staff sign-in (preview mode); about |
| Downloads | **Invisible region-set downloads** (ADR 0012): when a region is associated, the phone fetches the region pack and every grove pack in that region as one unit (Wi‑Fi and cellular use the same unit; cellular defaults to Ask). No Install / MissingGroveOffer on the map home. Base map stays online only. Playback with the screen locked still needs downloaded packs (FR-10). |

### 3.2 Admin web app (Next.js, hosted)
Staff sign-in and invites · regions · groves (fragments, from which each grove's outline is derived (ADR 0006), prerequisites across groves, story order, teasers, physical markers with printable QR codes, Embark journey passages) · revisions (Day/Night versions, transcripts, other-time hints, Story Contingency or Correction, change teasers) · releases (batch publish, scheduling, the publish checklist) · Story Notes (threads, private character notes, Indigeny notes) · characters (back story, portrait, home grove, card lines) · audio and image library with loudness and format checks · ambience profiles, layers and zones · music zones, cues and stems with a condition builder · **Listening Simulator** (AUDIO_SPEC §8) · Journal inbox and questions (M9) · dashboard · archive export (revisions, transcripts, Story Notes and metadata, so the content is preserved independently of the app) · audit log · staff.

### 3.3 Not in v1
AI generation of any kind; listener accounts or social features; public display of Journal entries; public credits for listeners; rings or story seasons; crossroads votes; leaderboards or gamification; push notifications; in-app payments; turn-by-turn navigation; driving directions or any car information; printable guides; binaural or 3D audio; bar-synced musical transitions; offline maps; languages other than English for content.

---

## 4. The home map

```
┌────────────────────────────────┐
│                          [⚙]   │
│     ╭┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄╮         │
│     ┆  Salt Marsh        ┆        │
│     ┆   ●      ●   ◌     ┆        │   ● playable now  ◌ locked or out of window (see MOBILE_HOME_STANDARDS §5.2)
│     ┆      ◌      ◎      ┆        │   ◎ in range (halo)      colors: root · branch · leaf
│     ╰┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄╯         │
│              ⦿                  │
│                          [⌖]   │
│  ( Exploring Salt Marsh · Stop ) │
│ ┌─────────┬─────────┬─────────┐ │
│ │Chronicle│ Embark  │ Journal │ │
│ └─────────┴─────────┴─────────┘ │
└────────────────────────────────┘
```
- **Marker states:** only **revealed** fragments are drawn (ADR 0010). Playable now (full beacon); revealed-but-locked or outside its time window (locked look — MOBILE_HOME_STANDARDS §5.2); unexplored playable markers pulse (ADR 0007); a fragment whose newest Story Contingency the listener hasn't heard pulses as changed and tapping it shows the writers' **change teaser** (ADR 0005 §3); retired and unrevealed (not drawn). The drawn grove pool is the union of revealed fragment circles; session enter / chip / edge still use the full pack boundary.
- **Never drawn:** sound or music zones; unrevealed fragments. Sound is felt, not mapped.
- **Tapping any marker (a beacon)** opens the **story bubble** (ADR 0007 decision 7; values in MOBILE_HOME_STANDARDS §5.4): the map glides so the beacon and bubble are centered; the bubble shows the grove name, the teaser (the change teaser for a changed fragment) and up to three character cards (met: the card front, which opens that card in Chronicles; not met: a silhouette with a ?). No title, tier, transcript, audio or distance. Completed fragments add **Replay**; physical markers add "Scan the code here to listen." There's no Play button: narration starts by itself on arrival.
- **Map modes (ADR 0013):** one branded control cycles **northUp → follow → compass → northUp**. Finger pan/pinch exits to north-up. Mode name only is remembered (never heading). Pitch stays 45° in all modes. Compass needle only while in compass mode.
- **Grove sheet:** name, premise, website link, download size, and the same Embark choices (on foot, by bike, by transit) for that grove.

---

## 5. Core flows

### 5.1 Exploring
1. Entering a grove (any piece of its outline; ADR 0006), or scanning a physical marker, starts a session. Location runs in the background only during the session. Surroundings and soundtrack fade in.
2. **Trigger (automatic):** two consecutive confirmed fixes inside the radius of a fragment that is unlocked, has a version for the current time window, and isn't completed for its latest Story Contingency. Then the chime and haptic, ducking, and the fragment plays by itself. If the listener's Journal idea grew into this revision, a short growth moment plays first.
3. **Physical markers:** scanning the QR code opens InTell at the fragment. If it's unlocked and has a version for the current window, it plays automatically; otherwise its teaser pop-up appears.
4. **Playing overlay:** a dark screen with the title, tier and pause, reading "Look up. We'll keep playing." After the fragment ends: an afterglow of 8 s, then newly unlocked markers brighten to 100% with "Something new has opened nearby".
5. **One at a time:** only one story fragment ever plays. If another triggers (or is scanned) while one is playing, it waits in a queue of one and plays after the afterglow if the listener is still in its range (a scanned one always plays). It never interrupts or overlaps. When several trigger at once: Root > Branch > Leaf, then nearest.
6. **End:** 15 minutes after leaving all groves, after 3 hours, or by tapping Stop (the grove sheet confirms first). After Stop inside a grove, auto-start stays gated until the listener leaves that grove's boundary **or** taps **Start exploring here** on that grove's sheet while still inside it.

### 5.2 Chronicles (`CHRONICLES_SPEC.md`)
Chronicles is a grid of character cards, three across, showing every primary character who currently exists and can be met: met characters face up, the rest face down with the InTell logo. Completing a character's introducing fragment on site earns the card; the afterglow says "A new character card is available" and the card pulses until the listener turns it over. The front shows the character's art, name, home grove, a melody button (their leitmotif; the fragment music of their groves is built from it), the writers' one- or two-sentence description and up to three highlight buttons, shown even before they're heard; unheard ones show only their title, grove and teaser text. Heard highlights replay anywhere, narration only off site, for each time version completed on site, with the writers' **other-time hint** for an unheard Day/Night version (ADR 0005 §4). Other completed fragments replay from their map marker. After a Story Contingency, the **place** always plays the newest Contingency; completing that current version on site unlocks **Earlier** history rows on the fragment's primary character card (ADR 0015). Details: `CHRONICLES_SPEC.md`.

### 5.3 Journal — the place listens (ADR 0016; M9)
The Journal is how **the place listens to the person**. Writers place **calling points** at substantial public landmarks. The place calls aloud in its own voice; the listener answers only when called (voice becomes on-device text, or typing). Answers are anonymous to staff; the place may later acknowledge growth anonymously and show a private sprout. Map marks appear only after an answer. Full design, care rules, and legal-review gate: **ADR 0016**. Parked until M9 after counsel review.

### 5.4 Embark
1. Tap **Embark**. The map widens to show you and the **nearest grove's opening**, its first root fragment by story order (straight-line distance). A card shows the grove's name and distance with three choices: **On foot · By bike · By transit**.
2. Pick one. InTell asks for a route (your location is sent only now and is never stored), draws it on the map with distance and time (transit adds its steps), and shows the writers' journey passage for that mode, if there is one. Walking and cycling routes carry a short beta note (Google's requirement).
3. The card shrinks to a slim bar; **Refresh** recalculates. There are no spoken directions (one voice at a time).
4. Arriving within range of the opening root clears the route, and the story begins on its own.
Tapping any grove on the map offers the same choices for that grove. There is no driving option, and no car or parking information (principle 10).

---

## 6. Functional requirements (summary; details in the linked specs)
| ID | Requirement |
|---|---|
| FR-1 | A grove's boundary is the union of circles around its published, non-retired fragments (Root 250 ft, Branch 150 ft, Leaf 100 ft; ADR 0006), so every fragment is inside its grove by construction. Prerequisites may reference fragments in any grove and must be acyclic story-wide (DATA_MODEL §4, ADR 0003 as amended by ADR 0004). |
| FR-2 | **Unlock:** a fragment is unlocked when every prerequisite group has at least one member the device has **completed for that member's latest Story Contingency** (any time version). No prerequisites ⇒ unlocked from the start. Unlocked fragments stay unlocked, even after a later contingency on a prerequisite. |
| FR-3 | **Trigger (automatic, hands-free):** 2 consecutive fixes within 60 s, inside the radius, with accuracy within a tolerance tuned in M6 field tests (a fix outside the tolerance is skipped: it neither counts nor breaks the pair; an accurate fix outside the radius breaks it). Radius 15–35 ft, default 35 ft for every tier. No Play button. **Exactly one narration at a time** (queue of one, never overlapping). |
| FR-4 | **Visibility** `standard` / `physical`. Physical fragments play only via QR scan (`https://{LINK_DOMAIN}/f/{code}` on replaceplace.com), matched by hash, never by proximity; a scan alone suffices, prerequisites and time windows still apply. |
| FR-5 | **Story Contingency** makes a completed fragment not-completed until its new revision is completed on site; it then triggers again on approach. **Story Correction** carries completion forward with no replay. After the current Contingency is completed on site, earlier Contingency versions unlock as Chronicles history (ADR 0015). |
| FR-6 | **Day / Night:** the current window comes from sunrise and sunset for the grove's region. A fragment plays the version for the current window; a fragment without one uses the locked look (MOBILE_HOME_STANDARDS §5.2). The version is chosen at playback start. |
| FR-7 | **Accessible trigger** (setting): a more forgiving automatic trigger. An unlocked standard fragment starts on a **single** fix within **35 ft of its GPS point**, even if its own radius is smaller. Still automatic, still one at a time, still needs location (no fallback when location is off). It counts as on site. Physical markers still need a scan. |
| FR-8 | Surroundings and soundtrack per AUDIO_SPEC §3–4 (zones and grove boundaries; the one exception is each fragment's music, heard inside that fragment's circle, ADRs 0008 and 0009); Hush and the locked cue per §5; buses and ducking per §2.3. Sound and music never gate the story: only root, branch and leaf fragments are in the logic chain. |
| FR-9 | Wildlife calls never on the speaker; muted in nesting months. A grove's wildlife-speaker setting (off by default) silences all surroundings on the phone speaker inside that grove unless it's turned on. |
| FR-10 | Playback works with the screen locked from downloaded packs (region-set auto-download, ADR 0012). The base map, Journal submission and sync need signal. |
| FR-11 | Sync deletes any local asset not in the current manifests |
| FR-12 | Chronicles and map replay play only versions completed on site (current epoch); Earlier history rows (ADR 0015) unlock with current completion and replay narration-only off site |
| FR-13 | Location is sent to the server only for an Embark route the listener asks for, and is never stored or logged; Journal entries send anchor ids only |
| FR-14 | Anonymous `device_id` (UUID v4, secure storage, resettable); age gate stored per device |
| FR-15 | Events per TECH_SPEC §8; no coordinates or free text in telemetry |
| FR-16 | Content reaches phones only through published releases (DATA_MODEL §10–11) |
| FR-17 | **Staff preview mode:** a staff member signed in on the phone sees draft content from a chosen draft release, for that device only |
| FR-18 | **Embark:** routes to the nearest grove's opening root by walk, bike or transit only, on InTell's map, via the `embark` relay (Routes API); per-device daily cap; no driving mode exists anywhere (ADR 0005 §5–6) |
| FR-19 | **Progress backup:** the device database is stored where the OS backup includes it; a restore onto a new phone brings progress back (tested in M12) |

---

## 7. Non-functional requirements
| Area | Requirement |
|---|---|
| Performance | Map interactive ≤ 2.5 s after the animation on a mid-range 2022 Android; narration starts ≤ 500 ms after trigger confirmation; 300 markers pan smoothly |
| Battery | 60 minutes exploring with all three layers < 12% battery (balanced → high accuracy near candidates; audio decode cached) |
| Memory | < 150 MB during full-mix playback |
| Connectivity | Groves are assumed to have phone signal. Audio is downloaded in advance; the map streams. |
| Accessibility | WCAG 2.2 AA equivalent; markers announced ("Branch, 30 feet, locked"); 200% text; 48 dp targets; reduced motion; transcripts for completed fragments; alt text for portraits |
| Privacy | No third-party analytics or ad SDKs; Sentry with PII scrubbing and no location; children's-privacy approach and Journal terms reviewed by counsel before launch |
| Platforms | iOS 16+, Android 9+ (API 28+) |
| Languages | English content and UI strings; all strings through i18n so languages can be added later |
| Units | Feet and miles in the app and admin; metres in storage |

---

## 8. Content guidelines (story and sound teams)
- Root 2–4 minutes; Branch 1–3 minutes; Leaf 20–90 seconds.
- **Spacing:** keep trigger circles apart. Two fragments at the 35 ft default need 70 ft between them; the admin warns on overlap.
- **Teasers:** pair a **place cue** (a sound, texture or thing that's really there, or the object to scan) with a **story cue** (a character, event or mood). Never give away an unheard title or event. If a fragment exists only by day or only by night, hint at it. Examples: "The cattails lean east here. Ada always said that meant someone was coming." · "Find the post with the heron carved into it. Someone has been leaving marks beside it."
- **Indigeny note:** for every fragment, record in Story Notes the Earth (the physical feature), the World (the cultural or fictional element meeting it) and the Body (what the listener is invited to do or notice).
- **Day and Night:** decide per fragment whether it has a Day version, a Night version or both. One-window fragments are a deliberate tool; a one-window prerequisite blocks listeners at the other time of day.
- **Story Contingency vs Correction:** use Contingency when the story changes (it resets listeners for what comes next); use Correction for fixes.
- Narration must not direct people off trail, toward wildlife, or into restricted areas.
- Prefer field recordings from the actual place for surroundings. All audio is produced by Replaceplace (AUDIO_SPEC §6).
- Stories involving Indigenous knowledge or traditions need appropriate permission and qualified participation (business plan, Appendix C).

---

## 9. Open questions (product owner decides; Cursor should not guess)
1. Store name and bundle ID (placeholders: "InTell by Replaceplace", `org.replaceplace.intell`). Link domain: `LINK_DOMAIN` on replaceplace.com (proposed `intell.replaceplace.com`).
2. ~~The brand animation file (Lottie or Rive), its length and its palette.~~ → built in code from layered PNGs (positive/negative swap, ~4.5 s / Reduce Motion ~2.6 s; M5e, Jordan 2026-11-30).
3. ~~The center home-screen button~~ → **Embark** (ADR 0005).
4. ~~Character card groves~~ → one writer-chosen home grove (ADR 0005).
5. How completed markers look (DESIGN, before M5); the changed-since-heard **behavior** is decided (pulse + change teaser, ADR 0005).
6. ~~Other-time hint~~ → yes, writer-composed (ADR 0005).
7. ~~Listener progress backup~~ → on the phone, carried by the OS backup; no accounts (ADR 0005).
8. Children and the Journal: legal review before M9 launch (ADR 0016 decision 14).
9. Who triages Journal entries, and the target turnaround to "read" (recommended 14 days).
10. The accessible trigger on or off by default.
11. The audio engine choice, pending the M1 device tests (ADR 0001).
12. ~~A printable grove guide~~ → no; everything is on the phone (ADR 0005).
