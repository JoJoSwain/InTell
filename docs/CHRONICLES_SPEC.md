# InTell — Chronicles Spec (M8)

**Status:** decided with Jordan on 2026-11-30; card design amended by **ADR 0011** (Accepted 2026-12-02). This replaces `JOURNAL_SPEC.md` (v2, superseded by ADR 0004) and the Chronicle details left open in ADR 0004 and ADR 0005 §2. Where this file and an older doc disagree about Chronicles, this file wins. **ADR 0011 wins over this file** on card look, content, lengths and pack fields.

Background: the Claude Doc "InTell Chronicles: design research and recommendations" (research, options and reasoning) and the design canvas "InTell Chronicles card mockup" (card front, card back and the turn-over animation). Both are working references; this spec is the source of truth except where ADR 0011 amends it.

---

## 1. What Chronicles is

Chronicles is the listener's deck of character cards. It opens from the Chronicles button on the home screen and shows every primary character who currently exists in the story. A listener earns a character's card by meeting that character on a walk. The goal is emotional investment: listeners return to characters they care about, hear their best moments again, and start imagining what happens to them in parts of the story that haven't been written yet.

The name is **Chronicles** (plural) everywhere: the home button, screen titles, docs and code (`chronicles/`).

Not in Chronicles: a Places tab (dropped), feeds, search, counts, percentages, badges, streaks and push notifications.

## 2. Who gets a card

- **Primary characters only.** Writers mark them with `characters.has_card`. Other characters never get a card.
- **Only characters who can be met.** A carded character appears only when it is published (not draft, retired or unpublished) and at least one published, non-retired fragment introduces it (`fragment_characters.introduces = true`). Otherwise it stays off the grid entirely; the publish checklist warns (`NOT_MEETABLE`).
- **Retired characters leave the grid,** even for listeners who already met them, so the grid always matches the story as it is now.
- The number of cards therefore equals the number of primary characters who currently exist and can be met. It changes as writers add or retire characters. Listeners see it from the grid itself; no count is written anywhere.

## 3. The grid screen

- One grid, **three columns wide**, scrolling vertically. Rows grow with the cast. Cards keep the trading-card proportion **5:7**.
- **Face-up card** (met and turned over): the portrait and the character's name.
- **Face-down card** (not met yet): the standard InTell logo back, identical on every card. No name, silhouette or hint. Tapping it does nothing.
- **New card** (met, not yet turned over): the logo back, **pulsing** on the same one-second beat as the map markers until it is tapped. With Reduce Motion it shows a still ring instead.
- **Grouping:** by the character's writer-set home grove (`home_grove_id`), one section per grove with its key-colour dot and name as a header (ADR 0011). Within a section: new cards first (in the order met), then face-up cards (in the order met), then face-down cards (in the region pack's order). Still no counts.
- **Before the first meeting:** every card is face down, with one line above the grid: "Meet these characters on your walks."
- No search, filters, counts ("4 of 12"), "new" dots on the home button or badges.

## 4. Earning and revealing a card

- **Earning.** When a fragment that introduces a carded character is completed on site (the same completion that unlocks: playback reached the end on site), the phone writes `met_characters` for that character if it has no row yet, with `revealed_at` empty. Any version, Day or Night, counts. If several fragments introduce the same character, the first one completed earns the card. A later Story Contingency never takes an earned card back.
- **Announcing.** In the app only: during the 8-second afterglow the overlay shows "A new character card is available". There is no phone notification, lock-screen text or home-button dot. If a story is waiting in the queue, the line still shows.
- **Revealing.** In Chronicles, the listener taps the pulsing card. It lifts into the enlarged view (§5) logo side up and turns over to its front in about 0.7 s, in silence. The phone then sets `revealed_at`. With Reduce Motion, the card fades from back to front instead of turning.
- Several new cards can pulse at once. Cards survive a phone restore because `met_characters` is in the backed-up database (ADR 0005 §1).

## 5. The card

**Back:** Deep blue, an inner line in white at 75%, the ring motif, and "InTell" (plus "CHRONICLES" on the full-size back). Final art from Ashley. A new card turns over in about 0.7 s, silently, with a light haptic (ADR 0011).

**Front (ADR 0011):** one continuous rounded outline (5:7, beige card, Deep blue outline and offset line). Everything about the character is on the front. There is **no** meeting-date footer, no rarity, no stats, no artist credit, and no scale degrees printed on the card.

1. **♪ button** (top-left): solid circle in the character's **home-grove key colour** (`homeGroveKey` from `home_grove_id`'s `music_key`).
2. **Name:** the card's title (`public_name`), one line.
3. **Art window:** the character's portrait (`portrait_image_id`) in their real place. Made by Replaceplace, never AI. Square corners inside the card outline.
4. **Type line:** role (`card_role`) on the left, home grove name on the right.
5. **Panel:** card description (`public_intro`, admin label "Card description", at most **140** characters in every language); field note (`card_quote` from `card_quote_fragment_id`, at most 50 characters — shows “ · · · ” until that story is completed on site); **moments** (highlights, §7); **Crosses paths with** (up to 3 other carded characters who share a published story — pack `ties`).
6. **Endings:** after a featuring `is_ending` story is completed on site, every outline on the card turns gold.

No number, rarity mark, stats or artist credit (the data model has no credits).

**Two versions:** the **simple card** (Chronicles grid at 110 pt wide; story bubble at **80 × 112**) and the **full-detail card** (95% of screen width, grows out of the tapped simple card). Full-detail adds a soft iridescent sheen that follows tilt (still at centre with Reduce Motion). Simple cards have no sheen.

**From the map:** tapping a met character's card in a story bubble (MOBILE_HOME_STANDARDS §5.4) opens Chronicles with that card already enlarged. The card flies from the bubble to its enlarged place. Closing it returns to the map, with the bubble still open. In the bubble, characters not met yet show a silhouette with a **?** (not the logo back used in the grid), and no name.

## 6. The leitmotif

- A primary character's leitmotif **lives on their card** (ADR 0009). It is a short melody, about 4 to 12 seconds, stored as an `audio_assets` row of kind `music_moment` under the short-cue loudness rules (AUDIO_SPEC §6) and linked from `characters.leitmotif_asset_id`. It is also written down in scale degrees (for example 5-6-5-3) in the Sound Bible / ADR 0009 production notes, so it can sound in any grove's key — scale degrees are **not** printed on the card (ADR 0011).
- **Fragment music is built from it:** wherever the character appears, that fragment's music (its arpeggios, figures, chords and melody) is shaped from their leitmotif, in that grove's key (AUDIO_SPEC §4.5). Listeners hear the character in the places they belong to before and after the card turns over. The earlier rule (the leitmotif is the melody of the home grove's soundtrack) is retired: ADR 0008 dropped melody stems.
- **The ♪ button is the only way the card plays it.** It plays once and doesn't loop. Turning a card over is silent, browsing is silent, and nothing plays by itself.
- During a story the ♪ button waits (one voice at a time). Inside a grove the soundtrack ducks under it like other cues. It also plays off site.
- **Accessibility:** a one-line description of the melody (`leitmotif_description`, such as "a rising three-note horn call, warm and hopeful") sits under the ♪ button and is read by screen readers.
- A missing leitmotif is a publish warning (`NO_LEITMOTIF`), not an error, at launch; the card then shows no ♪ button.

## 7. Highlights

- Writers choose **up to three** highlight fragments per carded character, in slots 1–3 (`character_highlights`), each with a short title. Every highlight must be a fragment the character appears in (`fragment_characters`).
- The buttons appear as soon as the card is face up (ADR 0011: **moments**, 24 pt tall rows with sun/moon marks per time window). **Only revealed highlights** show title/grove/teaser (ADR 0010 / sticky reveal ADR 0014); unrevealed highlight slots appear as **"?"** / "Not revealed yet" until a prerequisite is completed. Map teasers for **revealed-but-locked** stops (AND chains) should hint that another path is still closed.
- **Heard highlight** (replayable by the existing rule, DATA_MODEL §14: an on-site completion of the current revision's contingency epoch in that time window): tapping plays the fragment in the exploring player (pause, back 10 seconds, transcript). Off site, narration only. If only one of Day/Night has been heard, the button plays that one and the writers' other-time hint for the other shows under it (ADR 0005 §4); sun/moon marks fill once that window has been heard on site.
- **Unheard but revealed highlight:** the button shows the highlight's title and "Not heard yet". Tapping it shows the fragment's teaser text and a "Show on map" link. **No audio plays** until the fragment is completed on site.
- After a Story Contingency, a highlight tracks the **current** Contingency epoch: it shows as unheard until the new version is completed on site (ADR 0015). Earlier Contingency tellings unlock as **Earlier** history (below), not as the live highlight.
- A **retired** highlight fragment still replays if the listener heard it (retired fragments stay in packs for replay); otherwise its button is hidden. A highlight whose fragment isn't published never reaches the phone.
- Replays keep one voice at a time: a story that triggers during a replay waits in the queue of one, as today.
- Fewer than three highlights is a publish warning (`FEW_HIGHLIGHTS`).

### 7.1 Story history — "Earlier" (ADR 0015)
- On site, a fragment always plays its **newest** Contingency revision; older Contingency revisions never auto-play there.
- Completing the **current** version on site unlocks **every earlier Contingency revision** of that fragment (Day and Night where they exist), whether or not the listener heard them before.
- History rows live on the card of the fragment's **primary character** (`fragment_characters.is_primary`), under moments, labelled **"Earlier: …"**, newest earlier first. Grove packs carry earlier Contingency epochs in per-fragment `earlierRevisions` (not `revisions[]`) with `historyAssets` separate from the installer `assets[]` (ADR 0015 / ADR 0012); region chronicles may list `historyFragmentIds` on the primary's card entry.
- Replay of Earlier rows follows the usual rules (narration only off site; live narration owns the voice). Pack/download rules for earlier audio: ADR 0015 + ADR 0012.

## 8. Replaying other fragments

Completed fragments that aren't highlights replay from the map: a completed marker's sheet shows **Replay** for the **current** Contingency epoch (replacing "Open in Chronicle"), under the same replay rules (completed on site, per time version, narration only off site). Earlier Contingency versions replay from the primary character's **Earlier** rows (ADR 0015), not from the map marker.

## 9. Accessibility and motion

- Screen readers: a face-down card reads "Not met yet"; a new card reads "New card, double-tap to turn over"; an enlarged card reads top to bottom. ♪ is a real button ("Play [name]'s melody"); highlights read "Replay: [title]" or "[title], not heard yet".
- Every portrait has alt text (already required). Text on the front always sits on a solid or near-solid panel, never directly on the art, and meets 4.5:1 contrast.
- Motion: the turn-over (about 0.7 s) and the enlarge/close transitions are short and can be interrupted. With Reduce Motion (iOS) or Remove animations (Android), the turn and the enlarge become fades, and the pulse becomes a still ring. A light haptic marks the turn-over either way.

## 10. Privacy and analytics

- Cards, meeting dates and reveal state live only on the phone (`met_characters`), travel with the phone's own backup and are never sent to Replaceplace.
- Analytics (M11, staff dashboards only): `chronicles_card_revealed {character_id}` and `chronicles_highlight_played {character_id, fragment_id, time_window}`. These replace TECH_SPEC's earlier Chronicle event list in the M8 brief.

## 11. Data (summary; DATA_MODEL is authoritative)

- `characters`: `has_card`, `leitmotif_asset_id`, `leitmotif_description`; `public_intro` is the card description (≤ **140** code points); ADR 0011 adds `card_role` (≤ 28), `card_quote` (≤ 50) and `card_quote_fragment_id`.
- Table `character_highlights (character_id, slot 1–3, fragment_id, title)`.
- `fragment_characters.card_line`: retired; card lines no longer appear on the card.
- Phone `met_characters`: add `revealed_at`. Meeting dates stay on the phone only and are **not** shown on the card (ADR 0011).
- Region pack schema **3** `chronicles` lists every carded, meetable character (card fields, highlights, optional `role` / `fieldNote` / `fieldNoteFragmentId` / `homeGroveKey` / `ties`), so the grid and unheard highlights work even for groves not installed yet. Device parsers strip unknown keys. Grove packs stay at schema 4 without `cardLine` on character links.
- Publish checklist: `NO_CARD_DESCRIPTION`, `CARD_DESCRIPTION_LONG`, `CARD_ROLE_LONG`, `FIELD_NOTE_LONG`, `FIELD_NOTE_NOT_FEATURED`, `FIELD_NOTE_INCOMPLETE`, `HIGHLIGHT_NOT_FEATURED`, `NO_HIGHLIGHT_TITLE` (errors); `NO_CARD_ROLE`, `NOT_MEETABLE`, `NO_LEITMOTIF`, `FEW_HIGHLIGHTS` (warnings).

## 12. Not now

- A Journal question on the card: deferred to the Journal screen design (M9). The schema already supports entries tied to a character (`journal_entries.character_id`) and questions about a character (`questions.anchor_character_id`).
- Melody versions that change as the story develops.
- Sharing a picture of a card outside the app.
- Animated ("immersive") card art.
- A visit history (previously listed under M8 in BUILD_PLAN).

## 13. Accept when

- After the GPX walk, Chronicles shows exactly the published, meetable primary characters: met ones face up, unmet ones face down; retiring a character removes its card.
- Completing an introducing fragment on site shows "A new character card is available" in the afterglow and leaves a pulsing card that turns over on tap, silently, and stays face up afterwards (also after an app restart).
- The ♪ button plays the card melody once, waits during a story and never plays by itself.
- Heard highlights replay only the time versions completed on site (narration only off site); unheard highlights show title, grove and teaser text and never play audio; a contingency makes a heard highlight unheard until the new version is completed on site.
- Reduce Motion replaces the turn, enlarge and pulse as described in §9.
