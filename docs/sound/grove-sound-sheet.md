# Grove Sound Sheet: <grove name>

Template v1.0 (Sound Bible 1.0). One sheet per grove. Never write coordinates here: points live only in Lane B's private folder.

**Status:** designed · generated · checked · wired · walked · final  ·  **Sheet version:** 1  ·  **Date:** YYYY-MM-DD

## 1. Place and premise
- **What is really there:** (materials, water, trees, birds, traffic, the feel underfoot)
- **Mood words:** (three)
- **Premise:** (one or two sentences)

## 2. Key and tempo
| Key | Tempo (BPM) | Meter | Bar length | Stem length | Why this key and tempo |
| --- | --- | --- | --- | --- | --- |
| | | 4/4 | 240 ÷ BPM s | 8 bars = … s | |

The tempo is the grove's pulse, the same by day and night. It is stored on the grove (`groves.tempo_bpm`, `groves.meter_beats`) and every music file is checked against it.

**Safe notes** (the key's scale): … · **Pentatonic subset** (for prompts): …
**Linked or nearby groves to listen across:** …

## 3. Characters
| Character | Home grove? | Leitmotif (degrees + rhythm) | Card melody file |
| --- | --- | --- | --- |
| | | `5 6 5 3 \| q q h w` | |

## 4. Harmonic map
Read each story path aloud as a progression; it should feel like the story.

| Fragment | Tier | Version | Chord (numeral, name) | Leitmotifs and technique | Why |
| --- | --- | --- | --- | --- | --- |
| | Root | Day | I · | | |
| | Branch | Day | | | |
| | Branch | Night | | | |
| | Leaf | Day | | | |

**Story paths:** Root → … → … (I → … → …)

## 5. Foundation and texture
| Layer | Day | Night | Length |
| --- | --- | --- | --- |
| Foundation (tonic drone) | | same file | 8 bars |
| Texture (atonal, percussive) | | (sparser, darker, same tempo) | 8 bars |

At sunset and sunrise the music fades out and back in (Sound Bible §4), so Day and Night music each start cleanly on their own.

## 6. Environment
**Bed:** Day … · Night (optional) …

| # | Day accent (1–4 s, non-tonal) | Night accent | Story echo? |
| --- | --- | --- | --- |
| 1 | | | |
| 2 | | | |
| 3 | | | |
| 4 | | | |
| 5 | | | |
| 6 | | | |
| 7 | | | |
| 8 | | | |
| 9 | | | |
| 10 | | | |

**Field recordings to make on site:** …

## 7. Narration and voices
| Fragment | Versions | Narrator / characters | Card done | Recorded or generated | Status |
| --- | --- | --- | --- | --- | --- |
| | | | | | |

## 8. Technical
- Lengths: stems … s (8 bars); fragment music … s (… bars); bed … s; accents 1–4 s.
- Levels: per Sound Bible §10; texture gain −10 dB; bed gain −6 dB.
- Memory estimate: … MB (≤ ~70). Voices: ≤ 9.
- File names: `<grove>/<role>[_<fragment>][_night|_rev<n>]`.

## 9. Generation inputs
Paste-ready values for each ElevenLabs Flows template run, with any reference recordings to upload. Fragment music follows the motif routes (Sound Bible §5).

**A · Grove ground:** key … · tempo … · length … s · materials … · texture Day … · texture Night … · bed … · accents 1–10 … · reference recordings …
**B · Fragment music (one per row of §4):** key … · tempo … · bars … · chord … · technique … · leitmotif … · length … s · reference recording … · route 1 / 2 / 3
**C · Narration:** see each Fragment Sound Card.
**D · Voice cues:** shared across the story.

## 10. QA and walk notes
| Date | File or moment | Finding | Action |
| --- | --- | --- | --- |
| | | | |
