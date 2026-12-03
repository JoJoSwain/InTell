# ADR 0011: The Chronicles card design

**Status:** Accepted, 2026-12-02 (Jordan)
**Amends:** CHRONICLES_SPEC §3, §5, §6, §7, §9, §11; MOBILE_HOME_STANDARDS §5.4 (character cards in the story bubble); DATA_MODEL (characters, region pack `chronicles`, publish checks).
**Reference:** the "InTell Chronicles card mockup" design canvas, row **"Final: one card, simple and full-detail"**: the prototype, the full-detail card, the simple card states and the **Card anatomy and standards** sheet. Where this ADR and the sheet differ, this ADR wins.

## Context
Chronicles (M8) had a spec but no settled card design. On 2 Dec Jordan reviewed Pokémon, Magic and playing-card precedents and settled one card per character in two versions. It takes the design principles of the Replaceplace logo: one continuous rounded outline, round geometric forms, a soft lift, and the period dot.

## Decisions
1. **One card per character.** It never changes with the time of day. There are no night faces or night portraits.
2. **Two versions of the same card.**
   - **Simple card:** used in the Chronicles grid (110 pt wide) and in the map's story bubble (80 pt wide). Tapping it opens the full-detail card, which grows out of the tapped card.
   - **Full-detail card:** the enlarged card, at 95% of the screen width.
3. **The look** (all sizes in pt at the 360 × 504 design size; everything scales with the card):
   - **Card:** 5:7, corner radius 24, beige `#F7F0E5`. Outline 2.5 Deep blue `#295E7C`, plus a 1 pt offset line 5 inside (radius 19). Lift: `0 6 0 rgba(41,94,124,.16)`, `0 14 28 rgba(20,40,56,.22)`.
   - **♪ button:** top-left, 44 solid circle in the character's key colour (decision 6) with a white note. Raised: `0 3 0 rgba(27,42,51,.28)`, `0 5 10 rgba(20,40,56,.22)`, a light top inner edge and a dark bottom one. It presses down 2 pt.
   - **Name:** Questrial 30, `#1B2A33`, one line (it shrinks to fit).
   - **Art window:** inset 16, 156 tall, **square corners**, 2 pt Deep blue outline. The art is the character in their real place, made by Replaceplace, never AI.
   - **Type line:** Questrial 13/18 **bold**, uppercase, letter-spacing 0.1 em, Deep blue. Role on the left (`card_role`), home grove name on the right. Questrial has a single weight, so the phone needs a real bold for this line (a companion font or a drawn faux-bold; the lane proposes one).
   - **Panel:** `#FFFDF9`, radius 14, padding 10/12. It holds the description, field note, moments and ties (decisions 4–5).
   - **No footer:** no meeting date, no scale degrees, no numbers anywhere.
4. **Card content**
   - **Card description:** Questrial 13/17, up to 3 lines. **Limit 140 characters** (was 240).
   - **Field note:** a line in the character's own words (`card_quote`, at most 50 characters) taken from one story (`card_quote_fragment_id`, a fragment they appear in). It shows only after that story has been completed on site; until then the card shows “ · · · ” in `#8FA4B0`. Questrial 13.5/17, Deep blue, in curly quotes.
   - **Moments** (the highlights): up to 3 rows, **24 pt tall** (meets WCAG 2.2 AA target size), each a full-width tap area.
     - **Sun and moon marks (12 pt):** filled Deep blue once that time window has been heard on site, an outline in `#8FA4B0` until then.
     - **States:** heard → replays. Revealed but unheard → "Not heard yet". Unrevealed (ADR 0010) → "? Not revealed yet". "after dark" when only the Day story has been heard.
   - **Crosses paths with:** up to 3 other carded characters who share a story with this one, worked out at build time from `fragment_characters`. Met: a 22 pt dot in their key colour with their initial, then their name. Not met: a dashed dot with "?". Each chip is 24 pt tall.
5. **Endings:** once a story marked `is_ending` that features the character has been completed on site, every outline on the card turns **gold `#B98A2E`**: the edge, the offset line, the art outline, and the simple card's outlines too.
6. **Key colour.** Colour comes from the musical key, around the circle of fifths, starting with C at hue 20° and adding 30° for each step: majors at HSL(h, 42%, 60%), relative minors at the same hue, HSL(h, 40%, 36%). The brand blue is never a key colour. The ♪ button and the ties dots use the character's **home grove's key** (`groves.music_key`). Home Grove, E minor, is `#817437`.
7. **Sheen:** a soft iridescent band (overlay blend) on the full-detail card only. It **follows the phone's tilt** through Reanimated's sensor support, which is already a dependency. With Reduce Motion it stays still at the centre. Simple cards have no sheen.
8. **Simple card:** the full card's standards scaled to its width w (height 1.4 w):
   - **Shape:** radius 6.7% of w. Outline 0.7% of w (at least 1.25). Offset line 0.28% of w (at least 0.75), inset 2.8% of w (at least 3).
   - **Art:** inset = the offset inset + 2% of w, with its corner radius = the card radius minus the art inset (concentric, at least 1.5).
   - **Grove dot:** 20% of w at the bottom-right, like the logo's period, with a beige ring.
   - **Name:** below the card, system font 13/16 medium.
   - **States:**
     - **Met:** the front.
     - **New:** the back, with a brick `#763329` ring pulsing once a second (a still ring with Reduce Motion).
     - **Not met, grid:** the plain back, with no name and no tap.
     - **Not met, bubble:** the back with a silhouette and "?", the label "Not yet met", and a wiggle only.
9. **Back:** Deep blue, an inner line in white at 75%, the ring motif, and "InTell" on cards at least 100 pt wide. The full-size back adds "CHRONICLES". A new card turns over in 700 ms, silently, with a light haptic.
10. **Grid:** grouped by home grove, one section per grove with its key-colour dot and name as a header. Three across, 12 apart, 16 margins. Still no counts.
11. **Story bubble cards:** the simple card at **80 × 112** (it was 72 × 101). The bubble stays 300 wide, with up to 3 cards 12 apart.

## Consequences
- **Data (Lane A):**
  - **New columns:** `characters.card_role` (L10n, ≤ 28 characters), `characters.card_quote` (L10n, ≤ 50) and `characters.card_quote_fragment_id` (it must be a fragment the character appears in).
  - **Publish checks:** `CARD_DESCRIPTION_LONG` now triggers at 140. New: `NO_CARD_ROLE` (warning), `CARD_ROLE_LONG` (error), `FIELD_NOTE_LONG` (error), `FIELD_NOTE_NOT_FEATURED` (error), `FIELD_NOTE_INCOMPLETE` (error: quote XOR fragment id).
  - **Lengths:** admin, shared helpers and publish SQL all use Unicode **code-point** length (`[...text].length` / Postgres `char_length`). Limits 140 / 28 / 50 live as shared constants; SQL keeps matching literals with a comment pointing at those constants so admin and publish never disagree.
  - **Length rule (2 Dec 2026 audit):** limits count Unicode code points; Postgres `char_length` and JS `[...s].length` agree. Stated once here and in DATA_MODEL; SQL and TS comments point at this rule.
  - **Home grove:** grid grouping, pack `homeGroveId` and pack `homeGroveKey` all use the writer-set `characters.home_grove_id`. `homeGroveKey` is that grove's `music_key` (omitted when unset). They always agree; there is no separate “most fragments” compute.
  - **The region pack's `chronicles` characters add (optional on schema 3):** `role`, `fieldNote`, `fieldNoteFragmentId`, `homeGroveKey`, and `ties` (character ids from published, non-retired shared featuring fragments, most shared first, then English name, then id; exclude self and uncarded; at most 3). Device parsers strip unknown keys, so schema stays at 3.
  - **Admin:** the new fields on the character form.
- **Phone (M8-B):**
  - The card components (simple and full-detail), the grid, the enlarge and turn-over, and the sheen.
  - The ♪ button in key colour, the moments marks, the field-note reveal, the ties, and gold for endings.
  - The story bubble's character cards.
  - Earning a card, plus the afterglow line, as in CHRONICLES_SPEC.
- **Retired from earlier drafts:** botanical frames, a frame that grows, night faces, the meeting-date footer, written scale degrees on the card, and the grove seal in the card header.
