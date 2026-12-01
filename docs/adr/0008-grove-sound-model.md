# ADR 0008: The grove sound model: a key, a foundation, chords at each fragment

## Status
**Accepted**, 2026-12-01. Decided by the product owner (Jordan "JoJo" Swain) with the architect (Claude), after two walks on the Pixel (grove 1 with the synthetic M7 kit, grove 2 with a kit Jordan made in ElevenLabs) and a listening session with layered previews.

Amends **AUDIO_SPEC v4** (the Nov 23 A5 sound features): beacons, threshold motifs, afterglow resolves, growth steps and melody stems are replaced or dropped, as listed below. Keeps the audio engine (**ADR 0001**), Hush, the narration trigger rules (**ADR 0003/0005**), ducking, the voice budget and the map's visual beacons (**ADR 0007**, which are pictures, not sounds).

## Context
- On the grove 1 walk the beacon bell was barely noticed, then turned up for grove 2, where it **sounded out of place and distracting**: a bell on top of music it had nothing to do with.
- Hearing the grove 2 kit layered made the musical idea clear: a grove should sound like **one piece of music in one key**, and the story's places should be part of that music.
- What we learned about the engine: every stem in a music cue must be **the same length** (publish check `STEM_MISMATCH`: stems are started together and stay sample-locked); the phone decodes every sound fully into memory with a **96 MB** budget; there are **12 voices**.
- What already exists: per-fragment beacon sounds with distance-based volume and a single voice; per-tier circle radii (`GROVE_BUFFER_M`: Root 76.2 m, Branch 45.72 m, Leaf 30.48 m); ambience layers with random pools, timing, no-repeat, gain/pan/pitch ranges; depth rules for stems; Hush.

## Decisions

### 1. Six layers per grove
| Layer | What it is | When you hear it |
|---|---|---|
| **Foundation** | The **tonic** of the grove's key: a sustained drone, no rhythm | Anywhere in the grove; fades in over the first **15 m** inside the boundary (was 60 m) |
| **Texture** | Atonal and percussive, no pitched notes | Emerges once the foundation is established: from **20 m** deep (was 15 m), fading in over **~8 s** (was a 2 s ramp); per-grove override stays |
| **Fragment chord** | One **major or minor chord of the grove's key** per fragment, chosen for the mood of its narration | Inside that fragment's circle (decision 3) |
| **Environmental bed** | **One** loop of the place (wind, leaves, water…) | Anywhere in the grove |
| **Environmental accents** | A pool of **about 10** short sounds of the place | At random, unsynced times; never the same one twice in a row (decision 5) |
| **Narration** | The fragment's story | When the listener reaches the fragment's trigger distance (unchanged: `radiusM`, default 10.67 m / 35 ft) |

Foundation and texture are the grove's music cue (one cue per time window; both stems the same length). The chord is its own voice. Bed and accents are one ambience zone drawn on the grove's boundary.

**Day and Night:** a grove may give its **texture** and its **accents** a different Day and Night version (for example birds and woodpeckers by day, crickets and an owl by night). The foundation, the key and the chords stay the same around the clock, so the grove is recognisably itself at any hour; the bed may also have a Night version if a grove needs one. No new code or schema: the Day and Night music cues share the foundation asset and differ in their texture stem (still the same length as the foundation), and ambience layers already carry a time window. Only one window is active at a time, so memory doesn't grow; the switch at the region's sunset/sunrise uses the existing cue crossfade.

### 2. One key per grove
Every grove names a **key** (for example D major). The foundation holds its tonic; every chord is a diatonic triad of that key (in a major key: I, ii, iii, IV, V, vi; in a minor key: i, III, iv, v/V, VI, VII). Chords are written so they sit **above** the foundation's register. Writers pick each fragment's chord for the feeling of its story. The harmony a listener hears therefore follows the story path: at first only the Root's chord sounds; branches and leaves add theirs as they open.

### 3. Fragment chords (they replace beacons)
- **Which fragments:** every fragment that is **unlocked and playable now** (published, not retired, playable in the current Day/Night window, with a location), **whether or not it has been heard**. A chord is a permanent feature of that place. Locked fragments are silent until they unlock.
- **Reach = the fragment's circle:** Root 250 ft (76.2 m), Branch 150 ft (45.72 m), Leaf 100 ft (30.48 m), i.e. `GROVE_BUFFER_M`. The same circle the map's white ripple draws.
- **Volume:** silent at the circle's edge, rising smoothly (equal-power) to full at the trigger distance and staying full inside it. With `p = clamp((R − d) / (R − r), 0, 1)` (R = circle radius, r = trigger radius, d = distance), amplitude = `sin(p · π/2)`.
- **One chord at a time:** the one whose circle the listener is **deepest into** (highest `p`); ties go Root > Branch > Leaf, then id. Switch only when another chord's `p` is higher by **≥ 0.1** (no flicker at boundaries). Switching **crossfades over 4 s**.
- **Part of the soundtrack:** chords play on the **music** bus, so they duck under narration and recover exactly like the rest of the soundtrack and surroundings, and Hush fades them. No headphones-only rule, no left/right steering, no "behind you" filter. The fragment's own chord keeps playing (ducked) while its story is told.
- **Settings:** chords follow the Music slider. The "Beacons" on/off setting is removed.
- **The chord follows the story version** (chosen by Jordan as "option B"): each **narration version** (Day, Night, and each later revision such as a Story Contingency or Correction) may carry its own chord. The chord a place plays is the one on the version **that would play there now** (the fragment's current revision, for the current time window). A place can therefore be major by day and minor by night, and when a writer publishes a revision that changes what happened there, the place's harmony changes with it, so returning listeners hear the change before they reach the story (alongside the map's change pulse, ADR 0005). Changes at sunset/sunrise or after a revision lands use the same 4 s crossfade.
- **Storage:** the per-fragment `beacon_asset_id` holds the fragment's **default chord**; a new nullable `revision_versions.chord_asset_id` holds a version's own chord. Resolution: version chord → fragment chord → the grove's `beacon_root|branch|leaf` tier fallback → silent. The pack carries the version's chord as an optional field (additive). The admin and docs call it **Chord**. Asset spec: AAC **stereo** 160 kbps, **−27 LUFS** (was mono 96 kbps, −30 LUFS), a seamless loop of 16–24 s, sustained, no rhythm.

### 4. Bed
One bed layer per grove (`ambience_layers.kind = bed`, one asset), in an ambience zone whose boundary is the grove's boundary. Mixed with the layer's gain range, not by re-mastering the file.

### 5. Accents
One one-shot layer per grove and time window (a Day pool and, optionally, a Night pool) with **~10 assets** (1–4 s each, non-tonal), using what is already built: weighted random pick, `noRepeatLast` **4**, exponential timing with mean **~45 s** and minimum gap **~20 s**, small gain/pan ranges, pitch variance **≤ ±50 cents**, at most 2 at once, kept clear of narration starts and ends.

### 6. Hush stays
Unchanged (fade out, "Listen." cue, 60–90 s hold, fade in, cancelled by a story), except the gap between hushes is now a random **5–10 minutes** (was 7 ± 2 = 5–9). No extra memory: it's a timer.

### 7. Locked fragments: one standard voice cue, always
Reaching the trigger distance of a **locked** fragment plays **one standard voice line** (wording to be recorded, for example "Getting closer…"), at most once per fragment per day, never over narration (existing rule). It is **mandatory and automatic**: one region-level voice cue (set on the admin's Hush / region sound page, next to Hush's "Listen." cue), not a per-fragment recording. Per-fragment locked teaser audio is no longer authored.

### 8. Dropped
- The **beacon bell** and directional beacons (replaced by chords)
- **Melody** stems (the chords carry the music)
- **Threshold motifs** (Day/Night): the foundation fading in at the edge is the arrival
- **Afterglow resolves** (distracting): the soundtrack returning under the chord is the resolve. The afterglow period itself (the screen's "Something new has opened nearby") stays
- **Growth steps**: the chord progression along the story path replaces them

Runtime support for these may stay dormant until a cleanup removes it; nothing new is authored for them.

### 9. Budgets and levels
- **Lengths:** foundation and texture the same length (24 s recommended); chords 16–24 s; bed 24–30 s; accents 1–4 s.
- **Memory:** about **70 MB** decoded per grove at 48 kHz, inside the 96 MB budget (two stems, up to two chords during a crossfade, a bed, the accents, one narration).
- **Voices:** at most **9** of 12.
- **Levels:** files are mastered to the per-kind targets (`LOUDNESS_TARGETS`, chords now −27 LUFS); the mix comes from gains: foundation 0 dB, texture about −10 dB, bed about −6 dB, accents about −4 to −8 dB (starting points from the Dec 1 listening session).
- **Mix health:** under stress the chord is shed after accents and before the texture.

### 10. Authoring
Each grove's sound is designed on a **Grove Sound Sheet** (key, harmonic map of fragment → chord → why, texture, bed, accent list, narration, technical checks), kept with the grove's other materials. Test kits may be machine-made; **production audio is made by people** (ADR 0004).

## Consequences
- **Runtime (shared + mobile):** chord selection and gain replace `chooseBeacon`/`beaconMix`; chords route to the music bus with 4 s fades; the beacons setting goes; texture and edge-fade defaults and the Hush interval change; the locked cue becomes a standard asset. Brief: `docs/briefs/SOUND-V2.md`, Part 1.
- **Platform (DB + admin + packs):** a region-level locked voice cue; `revision_versions.chord_asset_id` with a Chord picker on each narration version (and the pack field); the fragment form says Chord; publish warnings gain `CHORD_MISSING` (an unlocked fragment with no chord and no tier fallback) and lose `RESOLVE_MISSING`; motif/resolve/growth authoring is hidden; chord loudness/format checks. Brief Part 2.
- **Docs:** AUDIO_SPEC v5 (§1 table, §3.5, motif/resolve/growth sections, §6 asset table), PRODUCT_SPEC (sound paragraphs), this ADR row in `docs/adr/README.md`.
- The map's beacons, ripples and story bubble are unchanged.

## Not chosen
- **Chords as stems inside the music cue** (sample-locked, gains by distance): every chord would play all the time at −60 dB, costing a voice and ~9 MB each, and two overlapping chords would blur. A sustained chord doesn't need to be beat-locked.
- **Chords only for unheard fragments** (a guide): the chords are part of the place, not a to-do list.
- **Keeping a directional cue**: steering by ear is what made the bell feel separate from the music.
- **A Day and a Night chord per fragment** ("option A"): it can't follow a story that changes; version chords do both for the same effort.
