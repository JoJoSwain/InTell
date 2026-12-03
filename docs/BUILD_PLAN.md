# InTell — Build Plan for Cursor (v3)

v3 reflects ADR 0004 (product realignment) and ADR 0002 (Google Maps, online). M2 shipped the v2 schema; M3 begins by realigning it.

Work through the milestones in order, one branch and one PR each. A milestone is done when its acceptance criteria pass and `pnpm lint && pnpm typecheck && pnpm test` is green.

Prompt Cursor with:
> "Read docs/PRODUCT_SPEC.md and the docs it lists, then Milestone N in docs/BUILD_PLAN.md. Implement Milestone N only. List any spec ambiguity before writing code."

---

## M0 — Scaffold
**Build:** pnpm + Turborepo; an Expo app (Router, TS strict, EAS profiles); a Next.js admin (Tailwind, shadcn/ui); `packages/shared` with the zod `L10n` schema and the events schema stub; `supabase init`; `tools/landcover/` stub; CI; `.env.example`; README; `docs/adr/`.
**Accept when:** the admin runs; a mobile dev build opens on both platforms; CI is green.

## M1 — Audio engine spike (highest technical risk; do it before anything else in audio)
**Build:** the `AudioEngine` interface (AUDIO_SPEC §2.2) and a `react-native-audio-api` implementation; a throwaway test screen that plays a narration file, a 3-stem looping music group, a bed with crossfade and random one-shots, with bus ducking, plus lock-screen metadata and route detection.
**Accept when:**
- A 60-minute screen-locked run on a real iPhone and a real Android shows no dropouts and keeps the stems sample-aligned
- Ducking ramps are smooth; switching between headphones and speaker is detected; a phone call interrupts and resumes
- Memory stays under 150 MB
- The results are written up in `docs/adr/0001-audio-engine.md`. **If any check fails, build the Expo Module fallback behind the same interface before moving on.**

## M2 — Database, rights, playability and packs
Delivered as M2a and M2b; see docs/briefs/M2-database.md.
**Build:** every migration in DATA_MODEL §1–10; the playability functions; `fn_publish` and its checklist; RLS and buckets; pg_cron jobs; the `build-pack`, `publish`, `unpublish` and `purge-assets` edge functions; `get_pack_index`; seed data with the demo Grove; generated types; zod `GrovePack` and `RegionPack`.
**Accept when:**
- RLS tests pass (TECH_SPEC §10)
- The demo grove pack validates against zod and contains no forbidden fields (DATA_MODEL §12.4)
- Revoking the demo consent rebuilds the pack without that revision and the asset 404s
- Deciding the demo crossroads makes the dependent revision playable

*(Done, merged as PRs #3 and #4. Consents, approvals, rings and crossroads were later removed by ADR 0004; M3a realigns the schema.)*

## M3 — Schema realignment, hosted admin and story authoring
Delivered as four PRs; see `docs/briefs/M3-admin.md`.
**Build:**
- **M3a, schema realignment:** new migrations bringing the database to DATA_MODEL v3 (groves absorb sites; contributors, consents, rights, approvals, rings and crossroads removed; physical markers; teasers; Indigeny notes; story-wide characters and threads; cross-grove prerequisites; Day/Night versions; Story Contingency and Correction; releases and published snapshots; Journal tables renamed); updated playability, checklist, pack builder (GrovePack schema 2), reconciler (images), jobs (scheduled releases, atomic go-live); rewritten tests and seed
- **M3b, hosted foundation:** a hosted Supabase staging project and a hosted admin; sign-in (email and password); `invite-staff`; the staff gate; the admin shell; regions; staff management; the audit log viewer; the Playwright harness and CI
- **M3c, authoring:** the audio and image library (sha, loudness, true peak, format checks, waveform); the Grove editor on Google Maps (Terra Draw polygons or GeoJSON, fragments by map or coordinates, radius in feet, teasers, physical markers with printable QR codes, the cross-grove prerequisite-group editor, validation badges); Story Notes; characters and card lines
- **M3d, revisions, releases and preview:** the revision editor (Day/Night versions, transcripts, Story Contingency or Correction); releases (checklist, publish now, schedule, history); unpublish with stranded-prerequisite warnings; the `preview` edge function
- **M3e, story fields from ADR 0005** (`docs/briefs/M3e-story-fields.md`): `characters.home_grove_id` and a required portrait; `fragment_revisions.change_teaser`; `revision_versions.other_time_hint`; the `grove_journeys` table (walk, bike, transit only); `groves.access_notes` removed; the new checklist codes (`NO_PORTRAIT`, `NO_HOME_GROVE`, `NO_CHANGE_TEASER`, `NO_TIME_HINT`, `NO_ROOT`); GrovePack **schema 3**; each grove's `opening` point in `get_pack_index`; the admin fields for all of these
**Accept when:** a Playwright test builds a grove from scratch (with a physical marker, a Day-only fragment and a cross-grove prerequisite), publishes it in one release and the pack validates; a writer can't publish (UI and forced call); the loudness and format warnings show for an off-spec file; a scheduled release publishes on time and a broken one fails with its reason; a staged edit doesn't reach the pack until released. **M3e:** a release missing a character's portrait or home grove, a contingency's change teaser, or a two-version revision's other-time hints fails with the matching code; a published grove's pack is schema 3 with its journeys and `openingFragmentId`; the index carries its `opening` point; no `access_notes` remain anywhere.

## M4 — Admin: sound design and the Listening Simulator
**Build:** ambience profiles, Day/Night layers and zones with audition; the landcover tool (`tools/landcover`) and grid upload with an H3 overlay; music zones, Day/Night cues (condition builder), stems (loop-point editor, state-gain rules); the Web Audio `AudioEngine`; the Simulator (AUDIO_SPEC §8) using the shared `timeWindow.ts`, `ambience.ts`, `music.ts`, `hush.ts`, `trigger.ts` and `unlock.ts`, which are **built and unit-tested in this milestone**. **Carry from M3c N3:** O(n) short-term loudness segment sums and a Web Worker for `analyzeAudioFile` so long narration/beds do not freeze the admin upload page.
**Accept when:** dragging the walker across zone edges blends profiles; switching Day/Night swaps layers and cues; toggling "completed" on a branch switches the music stem; speaker mode silences wildlife layers; a GPX replay at 4× works; the shared audio tests (AUDIO_SPEC §9) pass.

## M5 — Mobile: shell, map and packs
**Build (after DESIGN's mobile sections are rewritten with Ashley):** tokens, fonts and components; i18n; splash → animation → welcome → location explainer; **the Google map home** (finish on top of `preview/m5-google-map-home`; iOS SDK and key; groves; 100%/35% markers via `unlock.ts` and `timeWindow.ts`; teaser pop-up; puck; Marker and Grove sheets; Chronicle and Journal buttons with stub screens; **Embark** (center) with its card, the three modes, the `embark` relay (Routes API, server-only key, per-device daily cap, origin never stored or logged), route drawing, Refresh and the walk/bike beta notice; the **pulsing changed-fragment marker** (still ring with reduced motion) and its change-teaser pop-up; Settings top right; the device database stored where the OS backup includes it); the pack index, download (manifest and assets), sync with mandatory deletion; `register-device`; staff sign-in and preview mode on the phone.
**Accept when:** a downloaded demo grove renders its markers at the right opacity by day and by night; a unit test proves assets missing from manifests are deleted on sync; 300 markers pan smoothly on a mid-range Android; a staff device sees a draft release in preview mode and a non-staff device never does; Embark routes from a test origin to the nearest demo grove's opening by walk, bike and transit (relay tested with Google stubbed in CI), refuses any other mode, and leaves no origin in logs, telemetry or SQLite; a fragment with an unheard contingency pulses and shows its change teaser.

**Follow-ons (docs Accepted; implement in later briefs):** **ADR 0012** replaces manual Install with invisible **region-set** auto-download (cellular Ask). **ADR 0013** replaces recenter-only compass with three map modes (northUp / follow / compass).

**M5f, map overhaul (ADR 0007; Lane B; brief `docs/briefs/M5f-map-overhaul.md`):** a spike on the Pixel first (tilt, Google's simple 3D buildings, the brand-blue styling, beacons, ground ripples, the soft grove pool, and 300-fragment performance), stopping for review; then the build to MOBILE_HOME_STANDARDS §2.2 and §3–§7.
**Accept when:** the map matches the approved canvas boards by day and by night on the Pixel; 300 fragments pan smoothly; Reduce Motion stops every animation; no story-web lines or arrows are drawn, and unlocks are unchanged.

## M6 — Mobile: narration, session, proximity and QR
**Build:** the session state machine; the location service (background during sessions, foreground service on Android); trigger and unlock with Day/Night version selection; Story Contingency resets and Corrections; cross-grove prerequisites; the playing overlay and afterglow; lock-screen controls; physical-marker QR universal links on `LINK_DOMAIN`; the accessible trigger; the one-narration-at-a-time queue; completion records; the visit record. No Play button.
**Accept when:** with the demo GPX on the iOS simulator and an Android emulator, each unlocked fragment triggers exactly once in tier order and locked ones never trigger; a contingency makes a completed fragment play again and gates new unlocks, while a correction doesn't; a Day-only fragment can't play at night; scanning a locked physical marker shows its teaser; two fragments never play at once (a second trigger queues and plays after the first, never overlapping); narration starts with no tap; denying location leaves physical-marker scanning working and disables proximity and the accessible trigger; the accessible trigger fires on a single fix within 35 ft of the point; location stops within 5 s of the session ending.

## M7 — Mobile: surroundings, soundtrack and Hush
**Build:** the AudioDirector that binds the shared logic to the engine; ambience from zones and landcover with Day/Night, month and route filters; music cue selection (Day/Night), stems, crossfades and edge fades; ducking; Hush and afterglow; the Settings Audio page (mixer, Hush toggle, chime toggle).
**Accept when:** on a real device walk of the demo GPX, the profile changes at the zone edge, music switches when a branch plays and at sunset, Hush occurs after the interval and is cancelled by an arrival, and speaker mode drops wildlife layers; battery is under 12% for 60 minutes with all layers.

**M7 amended by ADR 0008 (Dec 1), the grove sound model:** a key per grove; foundation + texture stems; a chord per fragment (or per story version) rising inside each fragment's circle, replacing beacons; one bed and ~10 random accents (Day/Night); Hush every 5–10 min; one standard locked cue; melody stems, threshold motifs, afterglow resolves and growth steps dropped. Built as **SOUND-V2** (`docs/briefs/SOUND-V2.md`): Part 1 runtime (merged, #73), Part 2 platform (key and tempo, version fragment music, region locked cue, provenance, Fragment music label, publish checks), Part 3 runtime (fragment music on the bar, the Day/Night breath, swell points, accent sides, foundation turn wobble). **ADR 0009** adds the production system: `docs/SOUND_BIBLE.md` and the templates in `docs/sound/`. **Accept when:** on a walk of the home grove, the foundation fills in within 15 m of the edge and the texture joins deeper in; each fragment's chord is silent at its circle's edge and full at the trigger, keeps playing (ducked) under its story and is still there after it's heard; overlapping circles crossfade to the one you're deepest into; a locked fragment says the standard line once; Hush comes 5–10 min apart; at sunset the music fades out and back in with the night music, never during a story.

## M8 — Chronicles
**Build (per `CHRONICLES_SPEC.md`):** Lane A: the migration (`characters.has_card`, `leitmotif_asset_id`, `leitmotif_description`, `character_highlights`, drop `fragment_characters.card_line`), snapshots, the publish checks, region pack schema 3 with `chronicles`, and the admin (Card description with its 240-character limit, Has a Chronicles card, leitmotif upload and description, three highlight slots). Lane B: the Chronicles grid (three across, face up and face down, pulse, order), earning on completion and the afterglow line, the turn-over and the 95% enlarged card, the ♪ button, highlights (heard replay; unheard title, grove and teaser), Replay on completed map markers, **the story bubble on the map** (ADR 0007 decision 7; MOBILE_HOME_STANDARDS §5.4; it opens a met character's card), Reduce Motion behavior and the two analytics events. **Follow-up (Lane A):** a publish-checklist warning when a fragment links more than three characters with Chronicles cards. The leitmotifs come from the M7 grove music.
**Accept when:** `CHRONICLES_SPEC.md` §13 passes after the GPX walk.

**Follow-on (ADR 0015):** story **history** — primary character per fragment, Earlier rows under moments, pack metadata and pinned downloads for prior Contingency audio (after the current version is completed on site). Schema/publish on Lane A; Chronicles UI and downloads on Lane B. ADR 0014 (story logic) lands via Lane B's STORY-LOGIC PR.

## M9 — Journal (ADR 0016)
**Build per ADR 0016 (the place listens), after legal review (ADR 0016 decision 14):** calling points and questions; the place's voice; on-device speech-to-text (typing allowed); anonymous answers (receipts, no device link to staff); Journal screen and share card; map marks only after answering; sprouts / place acknowledgement when ideas grow; care checks on device; admin inbox and care view. **Blocked on counsel** for children/age, retention, care policy and share terms before launch.
**Accept when:** acceptance criteria in the M9 brief (derived from ADR 0016) pass; under-13 / legal gates hold; staff see words without identity.

## M10 — *(removed)*
Crossroads and attestation were removed by ADR 0004. The number is kept so later milestones keep their names.

## M11 — Analytics and dashboard
**Build:** the event queue and `ingest-events`; every event in TECH_SPEC §8; dashboard views and pages (TECH_SPEC §9) with CSV; `delete-device-data`; `export-archive`.
**Accept when:** dashboard numbers match a fixture dataset, including the contribution-return comparison; delete removes every server row and voice file for the device.

## M12 — Hardening, accessibility and field test
**Build:** Sentry scrubbing; the accessibility checklist (DESIGN §6); privacy policy and Journal terms (from counsel); store assets; the final brand animation; a field-test script per Grove (day and night).
**Accept when:** restoring a phone from its iCloud or Google backup brings InTell progress back (ADR 0005 §1); field tests at the demo site and one real Grove pass on iOS and Android, by day and by night (phone in pocket: triggers, unlocks, a physical-marker scan, music, Hush, a voice Journal entry); TestFlight and Play internal builds are distributed.

---

## Definition of done (every PR)
- Strict types; pure logic in `packages/shared` with tests
- No location, free text or audio in telemetry; no new data-collecting SDKs
- Strings in i18n; accessibility labels and alt text; reduced motion respected; distances in feet and miles
- Docs updated when behavior changes
