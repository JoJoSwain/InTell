# M8-A checkpoint review (Claude, 2026-11-30, head 818c5e1)

**Verdict:** approved; continue. CI is green.

Checked:
- the migration: columns, `character_highlights` with RLS and grants, `card_line` dropped
- the atomic `fn_set_character_highlights` (shape and slot validation, the 42501 sentinel)
- `fn_snapshot_projection`: correctly based on the A5 version, the last one to redefine it, so nothing from later migrations is lost
- the device-parser widen
- the strict `GrovePack.cardLine` made optional (accepted)

## Continue (the rest of the plan, with the plan review's C1 and C2)

1. **Pack builders:**
   - region `schema: 3` with `chronicles`: meetable carded characters, first-introduction order, highlights carrying `groveId`, `teaser` and `retired`
   - retired highlights kept, marked `retired: true` (C1); draft and unpublished highlights left out
   - portrait and leitmotif shas added to `assets`
   - grove packs stop emitting `cardLine`
2. **Rebuild triggers (C2):** a character change, a change to an introducing fragment's link or status, and a highlighted fragment's teaser, retire or unpublish all rebuild the region pack.
3. **Publish checklist:**
   - errors: `NO_CARD_DESCRIPTION`, `CARD_DESCRIPTION_LONG`, `HIGHLIGHT_NOT_FEATURED`, `NO_HIGHLIGHT_TITLE`, `LEITMOTIF_WRONG_KIND`
   - warnings: `NOT_MEETABLE`, `NO_LEITMOTIF`, `FEW_HIGHLIGHTS`
   - add `LEITMOTIF_WRONG_KIND` to the DATA_MODEL §11 table
   - count code points the same way in SQL and in the admin
4. **Admin character form:**
   - the Has a Chronicles card toggle
   - Card description with a 240-character counter
   - the leitmotif picker (`music_moment` only) and its description
   - three highlight slots: fragments linked to the character, with the grove shown in each label, and the note "Highlights update when this character is included in a release"
   - the save-twice pattern
5. **Analytics:** the two `chronicles_*` event schemas.
6. **Seed:** card the seed characters, reuse the M7 motif as their leitmotif, give them 1–3 highlights, and publish them as the existing pack-integration patterns need.
7. **Tests:**
   - pgTAP for every checklist code
   - pack integration: the meetable filter, order, retired kept, draft omitted, rebuild triggers
   - Playwright: the character form saves once, highlights included

Then STOP with a full report: commits, tests, CI, deviations, anything not wired or not tested, and a **Staging** section listing exactly what Jordan will push and deploy after merge, plus the reminder that nothing schema-3 is published until a Lane B build with the widened parsers is on his phone.

Hard stops are unchanged.
