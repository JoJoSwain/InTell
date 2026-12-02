# InTell Sound Bible

**Version 1.0 · 2026-12-01.** The handbook for designing and producing the sound of every grove. Decisions: [ADR 0008](./adr/0008-grove-sound-model.md) (how a grove sounds on the phone) and [ADR 0009](./adr/0009-sound-production-system.md) (how every grove is designed and produced). Engine behaviour: [AUDIO_SPEC](./AUDIO_SPEC.md). Templates: [Grove Sound Sheet](./sound/grove-sound-sheet.md) and [Fragment Sound Card](./sound/fragment-sound-card.md). When this Bible and an ADR disagree, the ADR wins; change the Bible in the same PR.

## 1. One story, many places

Every grove answers its own place: its own key, tempo, instruments and sounds. What makes all of them **one story** is the same musical framework:

1. **The Root sets the tonic.** The grove's foundation holds it everywhere in the grove, and the Root's harmony is home.
2. **Harmony moves from fragment to fragment** in the grove's key, following the story graph (§3).
3. **Fragment music is built from character leitmotifs**, so a character is recognisable in every grove they appear in (§5).
4. **Night and story changes move the harmony** the same way in every grove (§3).
5. **The same narrator and signature voices** speak in every grove (§8).

## 2. The six layers of a grove

| Layer | What it is | When it's heard | Length | File level |
| --- | --- | --- | --- | --- |
| Foundation | The grove's tonic: a sustained drone, no rhythm | Anywhere in the grove; fills in over the first 15 m inside the edge; sways gently when the phone turns (§9) | 8 bars (≤ ~30 s), equal to the texture | −23 LUFS |
| Texture | Atonal, percussive, no pitched notes; Day and Night versions allowed | From 20 m inside, fading in over ~8 s | Same as the foundation | −23 LUFS, mixed ~−10 dB |
| Fragment music | The fragment's chord plus figures built from its characters' leitmotifs; per fragment or per story version | Inside the fragment's circle (Root 250 ft, Branch 150 ft, Leaf 100 ft), silent at the edge, full at the trigger; on the bar | 4–8 bars (≤ ~24 s) | −27 LUFS |
| Bed | One loop of the place; optional Night bed | Anywhere in the grove | 24–30 s | −30 LUFS, layer gain ~−6 dB |
| Accents | ~10 short sounds of the place per time window | At random, 80% left or right | 1–4 s each | −24 LUFS |
| Narration | The fragment's story, voice only | At the trigger (35 ft by default) | 45–90 s | −16 LUFS |

Also in every grove: Hush every 5–10 minutes ("Listen."), and the standard locked line at a locked fragment.

## 3. Harmonic grammar

These are defaults. A sheet may depart from them when the story asks, with the reason written on the sheet.

| Situation | Major-key grove | Minor-key grove | What it says |
| --- | --- | --- | --- |
| Root | I | i | Arrival, home |
| Branch | IV warmth · V anticipation · vi longing | iv · v or V · VI · VII | Opening away from home |
| Leaf | ii · iii · vi | III · iv · VI | Colour, memory |
| Night version | Move to the relative minor: I → vi, IV → ii, V → iii | Stay minor; darker voicing | The same place in its minor shade |
| Story change (a Contingency revision) | One step, usually to the relative (IV → vi) | One step (III → i, VI → iv) | Something happened here |
| Locked | Silence, plus the standard line | Same | Not yet |

Read each story path aloud as a progression (for example Root I → Branch IV → Leaf vi): it should feel like the story. Avoid giving two fragments with overlapping circles the same chord.

**Chords in every major key**

| Key | I | ii | iii | IV | V | vi | Relative minor |
| --- | --- | --- | --- | --- | --- | --- | --- |
| C major | C | Dm | Em | F | G | Am | A minor |
| G major | G | Am | Bm | C | D | Em | E minor |
| D major | D | Em | F♯m | G | A | Bm | B minor |
| A major | A | Bm | C♯m | D | E | F♯m | F♯ minor |
| E major | E | F♯m | G♯m | A | B | C♯m | C♯ minor |
| B major | B | C♯m | D♯m | E | F♯ | G♯m | G♯ minor |
| F♯ major | F♯ | G♯m | A♯m | B | C♯ | D♯m | D♯ minor |
| D♭ major | D♭ | E♭m | Fm | G♭ | A♭ | B♭m | B♭ minor |
| A♭ major | A♭ | B♭m | Cm | D♭ | E♭ | Fm | F minor |
| E♭ major | E♭ | Fm | Gm | A♭ | B♭ | Cm | C minor |
| B♭ major | B♭ | Cm | Dm | E♭ | F | Gm | G minor |
| F major | F | Gm | Am | B♭ | C | Dm | D minor |

**Chords in every minor key** (v becomes V with the raised seventh when a stronger pull home is wanted)

| Key | i | III | iv | v (or V) | VI | VII | Relative major |
| --- | --- | --- | --- | --- | --- | --- | --- |
| A minor | Am | C | Dm | Em (or E) | F | G | C major |
| E minor | Em | G | Am | Bm (or B) | C | D | G major |
| B minor | Bm | D | Em | F♯m (or F♯) | G | A | D major |
| F♯ minor | F♯m | A | Bm | C♯m (or C♯) | D | E | A major |
| C♯ minor | C♯m | E | F♯m | G♯m (or G♯) | A | B | E major |
| G♯ minor | G♯m | B | C♯m | D♯m (or D♯) | E | F♯ | B major |
| E♭ minor | E♭m | G♭ | A♭m | B♭m (or B♭) | C♭ | D♭ | G♭ major |
| B♭ minor | B♭m | D♭ | E♭m | Fm (or F) | G♭ | A♭ | D♭ major |
| F minor | Fm | A♭ | B♭m | Cm (or C) | D♭ | E♭ | A♭ major |
| C minor | Cm | E♭ | Fm | Gm (or G) | A♭ | B♭ | E♭ major |
| G minor | Gm | B♭ | Cm | Dm (or D) | E♭ | F | B♭ major |
| D minor | Dm | F | Gm | Am (or A) | B♭ | C | F major |

## 4. Keys, tempo and bars

- **Key:** chosen for the place and the story's mood. Groves are independent; there is no key map. Only check: where two groves are linked by a prerequisite or sit close together, listen to the walk between them.
- **Tempo and meter:** specified for each grove on its sheet and stored on the grove; the same by day and night (night is sparser, not slower); 4/4 unless the sheet says otherwise. Slow tempos (60–80 BPM) suit walking and listening.
- **Sunset and sunrise:** the music changes with a breath: after any story and its afterglow, it fades out (~6 s), rests (~2 s) and the new window's music fades in (~6 s). Design Day and Night music so each stands on its own.
- **Whole bars:** every music file in the grove loops in whole bars. One bar in 4/4 lasts 240 ÷ BPM seconds.

| Tempo (BPM) | One bar (4/4) | 4 bars | 8 bars |
| --- | --- | --- | --- |
| 60 | 4.000 s | 16.00 s | 32.00 s |
| 66 | 3.636 s | 14.55 s | 29.09 s |
| 72 | 3.333 s | 13.33 s | 26.67 s |
| 80 | 3.000 s | 12.00 s | 24.00 s |
| 90 | 2.667 s | 10.67 s | 21.33 s |
| 100 | 2.400 s | 9.60 s | 19.20 s |

Stems are usually 8 bars; fragment music 4 or 8. Ask the generator for the exact length in seconds, then Claude trims to the bar.

## 5. Leitmotifs

- **Where it lives:** on the character's Chronicles card (the ♪ button), a short melody of about 4 to 12 seconds.
- **How it's written down:** as scale degrees with rhythm, for example `5 6 5 3 | quarter quarter half whole`, so it can sound in any grove's key and tempo. In a minor-key grove the same degrees turn darker by themselves.
- **Building fragment music from it**, in the grove's key and tempo, above the foundation's register:
    1. **Statement:** the motif as a melody over the fragment's chord (a character's arrival, a turn in their story).
    2. **Figure:** the motif's first two or three notes as a repeating figure or arpeggio (the character is present but not centre stage).
    3. **Augmentation:** the motif in longer notes (solemn, remembering).
    4. **Inversion or fragmentation:** the motif upside down or broken off (conflict, loss).
    5. **Two characters:** one carries the figure, the other the melody, or they answer each other.
- **A fragment with no carded character** uses the chord alone, voiced for the mood.
- **The motif must survive production.** Every motif-carrying file is checked by ear and by Claude's pitch check. Routes, in the order we try them:
    1. **Generate with your own recording as the reference:** in ElevenLabs Music (v2 or v2.5, paid plans), add an Audio Reference (up to about 30 s; a voice memo works) beside the prompt with key, tempo and length. It carries the reference's feel, groove, palette and tempo, not its notes: record the sound you want at the grove's tempo, and the pitch check shows whether the motif came through.
    2. **Lay the motif in:** if it didn't, play or sing the motif to a click at the grove's tempo (Claude makes the click), or use a render of Claude's MIDI; Claude mixes it over the generated music on the bar grid and masters one file.
    3. **MIDI throughout:** Claude drafts the whole part from the harmonic map and the motif (exact key, tempo and length); render it with instruments in a music app, or record it.

## 6. Designing a fragment (the Fragment Sound Card)

| Field | Guidance |
| --- | --- |
| Story beat | One line: the moment and its turn (from what, to what) |
| Earth anchor | The real thing at the spot the story points to: a sound, a texture, an object. Name it in the narration |
| Fragment music | The chord (§3), which leitmotifs and which technique (§5), and why; Night or revision versions if different |
| Narration direction | Tone and pace (calm, about 130–150 words a minute); 2 to 4 designed pauses of at least 1.5 s, marked `[pause]` in the script. Pauses are where accents may land |
| Swell points | 0 to 3 words where the music should lift (a name revealed, a turn). After recording, a word-timed transcript turns them into times for the admin |
| Teaser | The line on the map; never gives away an unheard title or event |
| Length | 45–90 s (a Root may run longer) |

Narration files are **voice only**: no sound effects, no music.

## 7. Environment

- **Bed:** one per time window, 24–30 s, stereo, non-tonal, quiet enough to sit under everything; field recordings of the place first where possible.
- **Accents:** about 10 per time window, 1–4 s each, non-tonal, clearly of this place, never hazard-like (no horns, sirens, shouts, alarms). Include 2 or 3 **story echoes**: sounds named in the grove's narrations. Timing: average gap ~45 s, minimum ~20 s, never one of the last 4 again, pitch variation within ±50 cents, each landing 80% left or right.

## 8. Signature voices

- **The narrator** is the same across the whole story.
- **"Listen."** (Hush) and **the locked line** (default "Getting closer…") are recorded once in the narrator's voice and used in every grove (−18 LUFS, mono).

## 9. Stereo

- **Accents:** 80% left or 80% right, chosen at random each time.
- **Foundation:** a small sway (about 20% at most) whenever the phone turns, settling within about 3 s; off on the phone speaker and with Reduce Motion on.
- **Everything else** (texture, fragment music, narration, voice cues) stays centred.
- **Later ideas:** accents that travel across the ears while they play; sounds anchored to real directions (the creek stays on your left); true 3D audio.

## 10. Technical standard

| Kind | Format | Level | Notes |
| --- | --- | --- | --- |
| Foundation, texture (`music_stem`) | AAC stereo 160 kbps | −23 LUFS | Whole bars, equal length in a cue |
| Fragment music (`beacon`) | AAC stereo 160 kbps | −27 LUFS | 4–8 whole bars, seamless |
| Bed (`sfx_bed`) | AAC stereo 128 kbps | −30 LUFS | 24–30 s, seamless |
| Accent (`sfx_oneshot`) | AAC 128 kbps | −24 LUFS | 1–4 s, 50 ms fades |
| Narration | AAC mono 96 kbps (stereo 128 kbps when characters speak) | −16 LUFS | Voice only; ≤ 300 ms head silence |
| Voice cue (`voice_cue`) | AAC mono 96 kbps | −18 LUFS | "Listen.", the locked line |

- True peak at or below −1 dBTP after encoding; 48 kHz.
- **Budgets:** about 70 MB of decoded sound per grove (the phone allows 96 MB); at most 9 of 12 voices.
- **Names:** `<grove>/<role>[_<fragment>][_night|_rev<n>]`, for example `maple-grove/frag_branch-a_night.m4a`.
- **Provenance** for every file: recorded, generated or mixed; tool and model; prompt or session; date; the plan whose terms covered it. Kept in the kit's `manifest.json`, then in `audio_assets.provenance`.

## 11. Production workflow

| Stage | Who | Output |
| --- | --- | --- |
| 1. Story and map | Writers | Fragments, unlock graph, narration drafts |
| 2. Sheet and cards | Jordan with Claude (grove-sound-design skill) | A Grove Sound Sheet and a Fragment Sound Card per version |
| 3. Generate or record | Jordan (ElevenLabs Flows, a music app, field and studio recording) | WAV files named as in §10 |
| 4. Check and fix | Claude | QA table; fixes (loop seams, trims to the bar, transposition, levels, motif lay-ins) |
| 5. Master and package | Claude | `.m4a` kit + `manifest.json` in Lane B's private folder |
| 6. Wire and walk | Lane B (local stack), Jordan (Pixel) | Walk notes; back to stage 3 for any file that needs it |
| 7. Finals | Per the sheet | Replacement files with the same names, re-checked |
| 8. Publish | Admin, staging, then live | A release |

**ElevenLabs Flows templates** (Flows is in Alpha; the same steps work in the standalone tools):

| Template | Inputs | Outputs | Runs |
| --- | --- | --- | --- |
| A · Grove ground | Key, tempo, bars, place materials, texture Day/Night, bed Day/Night, accent descriptions; reference recordings where accepted | Foundation, texture Day/Night, bed Day/Night, ~20 accents | Once per grove |
| B · Fragment music | Key, tempo, bars, chord, technique, leitmotif (degrees + rhythm); your reference recording (Audio Reference, where the tool accepts one) | One fragment-music loop | Once per fragment version (motif routes, §5) |
| C · Narration | Script with `[pause]` marks, voice, settings | One narration file, plus a word-timed transcript for swell points | Once per fragment version |
| D · Voice cues | The lines | "Listen.", the locked line | Once for the story |

Prompt habits: always state the key, the tempo and the exact length in seconds (bars × bar length); for pitched material add "using only the notes …" (the key's scale, or its pentatonic subset for safety); say what's not wanted ("no drums, no vocals, no lyrics" for drones and fragment music); ask for WAV. Record any Audio Reference at the grove's tempo (and in its key): the reference carries the feel, the prompt carries the rest.

## 12. Quality checks (Claude, before anything is wired)

1. Format, sample rate, channels; integrated loudness and true peak.
2. Length: whole bars at the grove's tempo (±20 ms); stems in a cue identical in length.
3. Loop seam: no click or gap; fades trimmed.
4. Pitch: pitch-class profile and tuning against the key's notes; transposition by whole semitones if a file is in the wrong key.
5. Tempo: onset analysis of rhythmic files against the grove's tempo.
6. Leitmotif: the motif's contour is present in motif-carrying fragment music (pitch tracking), confirmed by ear.
7. Memory estimate for the grove (≤ ~70 MB) and voice count.
8. Previews: a layered stack and a simulated walk, as the engine will play them.

## 13. Versions and archive

- This Bible is versioned (1.0 now). A change to the framework (§1, §3, §5) needs an ADR; tuning values can change with a Bible revision note.
- Model versions are pinned in the Flows templates and change only with a Bible revision and a listening test. ElevenLabs retires models (for example `music_v1` on January 31, 2027).
- Keep every WAV master, the sheet version, prompts and model ids, so any file can be remade or replaced.
