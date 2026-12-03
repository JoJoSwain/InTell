# ADR 0015: Story history in Chronicles

**Status:** Accepted, 2026-12-02 (Jordan)  
**Amends:** CHRONICLES_SPEC §7–§8 (moments / replay); DATA_MODEL §4 (`fragment_characters`, revisions in packs) and §14 (device completions / replay); PRODUCT_SPEC FR-5 / FR-12 as they touch Contingency and replay; clarifies ADR 0004 §16 (after a Contingency, the **current** epoch is what plays on site and what highlights track—**earlier** Contingency epochs become history, not discarded silence).  
**Related:** ADR 0010 (reveal); ADR 0011 (card moments); ADR 0012 (set-wide download, storage budget, fixed fetch order); [ADR 0014](./0014-story-logic-decisions.md) (sticky reveal; Day/Night first listen). Does not change Embark privacy or on-site-first first listens for the **current** revision.

## Context

When writers ship a **Story Contingency**, the place must tell the new story. Today the phone treats the old Contingency epoch as done-for-unlock once the new one is finished, and ADR 0004 §16 drops the superseded audio from ordinary Chronicle replay until the new epoch is completed—after which only the new epoch’s heard windows replay. Listeners who missed an earlier telling, or who want to hear how the plot used to go, have nowhere to go.

Jordan’s walk-and-logic review (2 Dec) asked for a clear **history** path: the spot always speaks the newest Contingency; Chronicles keeps earlier Contingency tellings under the story’s **primary character**, unlocked wholesale once the listener completes the **current** version on site—even if they never heard those earlier files at the time. That needs a writer-set primary character per fragment, pack metadata and assets for earlier revisions, and download rules that fit ADR 0012 (set-wide, never proximity-triggered, inside the storage budget).

**Terms (once):** a **Contingency revision** starts a new story epoch (`change_kind = contingency`). A **Correction** fixes audio or text inside an epoch and does not create a separate history beat. **History** means earlier Contingency revisions of the same fragment (each with their Day and/or Night versions), not Corrections and not other fragments.

---

## Decisions

### 1. The place always plays the newest Contingency
On site (proximity, accessible trigger, or physical-marker scan), a fragment always plays its **current** Contingency revision—the newest published Contingency epoch (and within it, any Corrections that define the live files). **Older Contingency revisions never play on site**, never auto-trigger, and never appear as the map’s “playable now” narration.

### 2. Completing the current version unlocks all earlier versions
When the listener **completes the current Contingency revision on site** (heard to the end; same completion that satisfies unlocks and ADR 0014’s Day/Night first-listen rules for the live epoch), the phone unlocks **every earlier Contingency revision** of that fragment—**all** prior Contingency epochs, and for each epoch **every Day and Night version that exists**—whether or not the listener ever heard those files before.

- Unlocking history does **not** require a past completion row for those older revisions.
- History unlock is **per fragment**, granted by completing the **current** epoch on site (either time window that completes that epoch under ADR 0014 still grants the full earlier set for that fragment).
- A later Contingency on the same fragment: after the listener completes the **new** current epoch on site, history grows to include the epoch that just became “earlier,” still in reverse order (Decision 3).

### 3. History lives on the primary character’s card under Moments
History appears in **Chronicles**, on the card of the fragment’s **primary character** (Decision 4), in that card’s **moments** panel, as rows labelled **"Earlier: …"** (writers’ short title or change teaser for that Contingency epoch / version—exact copy in engineering).

- Order: **newest earlier version first** (reverse chronological among unlocked history rows).
- Ordinary highlight moments (CHRONICLES_SPEC §7 / ADR 0011) stay as they are; Earlier rows sit with them as additional moment rows (layout detail is Lane B / Still open).
- Unlocked history rows are replayable from the card under the usual replay rules (Decision 6): exploring player on site / with full audio rules; **narration only** off site.
- If the listener has not yet completed the current version on site, no Earlier rows for that fragment appear (nothing to unlock).

### 4. One primary character per fragment (authoring)
New authoring field: **at most one primary character per fragment**, e.g. `fragment_characters.is_primary` (boolean; enforced ≤ 1 true per `fragment_id`). Writers set it in the admin on the fragment’s character links.

**Publish checks (warnings, not hard failures for v1):**
- **`NO_PRIMARY_CHARACTER`:** the fragment has one or more `fragment_characters` rows but none marked primary—history has no card home.
- **`NO_FRAGMENT_CHARACTERS`:** the fragment has no characters at all—history has nowhere to live.

Narrator-only or “land speaking” history may later use a **"Narrator / The Land"** card; **not in this ADR**.

Primary is independent of `introduces` and of `characters.has_card`, but history UI only shows on a **carded, meetable** character the listener can open. If the primary is uncarded, treat as engineering follow-up (Still open); prefer writers pick a carded primary.

### 5. Audio download for earlier versions (fits ADR 0012)
Once a fragment’s **current** version is completed on site (Decision 2), the phone **downloads and keeps** the narration (and any pack-listed) audio for that fragment’s **earlier Contingency versions**.

- Downloads join the **same set-wide planner** as ADR 0012: fixed order inside the region/district set, **never** proximity-triggered as a single-grove or single-fragment fetch, same Wi‑Fi / cellular policy, counts toward the **storage budget**.
- Assets referenced by history on a **met character’s card** are **never evicted** while that reference remains (extend ADR 0012’s “never evict in-progress / queued story” pin to “pinned by unlocked history on a met card”).
- Packs must **carry** earlier Contingency metadata and asset digests so the phone can fetch them without a special one-off API (Consequences — Lane A).
- Until download finishes, the Earlier row may show as not-yet-ready (quiet; no Install modal)—Still open for exact UX.

### 6. Interactions (sticky reveal, Day/Night, replay, retirement)

**Sticky reveal (ADR 0014).** Map reveal stays sticky as decided there. History does not re-hide beacons. Completing a new Contingency on site still follows ADR 0014 for the live epoch; unlocking Earlier rows does not change map reveal.

**Day/Night first listen (ADR 0014).** The **current** epoch still obeys ADR 0014’s first-listen rules (each window that exists can be first-heard on site as that ADR requires). **Earlier** versions unlocked by Decision 2 are **replay-only** from Chronicles (and never auto on site—Decision 1), including Day and Night files the listener never heard live.

**Replay ownership.** Narration owns the story voice: one story at a time. If a live fragment triggers while an Earlier (or highlight) replay is playing, the live story takes the voice per existing queue rules (replay yields / waits; live narration is not overlapped). Replays started from Chronicles wait while a story narrates. Off site: narration only, as today.

**Retired revisions / fragments.**
- A **retired fragment** stays off the map (as today) but may remain in packs for replay; its Earlier rows stay on the primary character’s card if history was unlocked and assets remain referenced.
- A **retired Contingency revision** that still ships in the pack for history keeps its Earlier row while unlocked and pinned.
- If publish **drops** an earlier revision from the pack entirely, the phone drops that Earlier row on sync (no orphan play buttons). Writers who need history must keep those revisions in the pack payload (Consequences).

**Corrections.** Do not add Earlier rows. Live files update under the current epoch; history remains Contingency-shaped.

---

## Consequences

### Lane A (platform)
- **Schema:** `fragment_characters.is_primary boolean not null default false` with a unique partial index / constraint ensuring at most one primary per fragment.
- **Admin:** fragment character UI — mark primary (radio / single select among linked characters).
- **Publish checklist:** warnings `NO_PRIMARY_CHARACTER`, `NO_FRAGMENT_CHARACTERS` (names may match shared constants).
- **Packs:** grove (and/or region chronicles) payloads include, for each fragment that has prior Contingency revisions, **earlier-version metadata** (revision no / Contingency epoch, per-version titles — not change teaser — time windows, narration asset shas, transcripts as required for a11y) sufficient for Chronicles Earlier rows and downloads. Current revision remains the only on-site playable payload.
- **Pack shape (2026-12-03 engineering):** history lives in optional per-fragment `earlierRevisions[]` and pack-level `historyAssets[]`, **not** in `revisions[]` / installer `assets[]`, so existing story-playing code cannot select history by accident; old phones strip the new keys (no schema bump).
- **Shared logic:** pure helpers for “history unlocked for fragment?”, ordered Earlier rows, and pin-set of asset shas for eviction—unit-tested; no coordinates in telemetry.
- **Docs PR (later):** land this ADR in `docs/adr/`, amend CHRONICLES_SPEC and DATA_MODEL; coordinate with ADR 0014.

### Telling titles and grouping (2026-12-03)

Writers name each **telling**. The title lives on the `fragment_revisions` row that **starts** the epoch: the original first version (`revision_no = 1`) or a later Story Contingency. Corrections leave `telling_title` null and always inherit the epoch-start title. Listeners never see revision numbers.

- **Admin:** original telling title is optional; every later Contingency requires a title. When creating the first Contingency after an untitled original, the form also requires naming that earlier telling (both saved in one action). Published Contingency / original rows allow a **label-only** edit of `telling_title` (no new revision, no audio change); it ships on the next pack publish.
- **Packs:** each `earlierRevisions[]` entry may carry optional `tellingTitle` (1–60) and `publishedAt` (ISO go-live from that Contingency’s `releases.published_at` via `release_id`). Version `title` remains a fallback (telling title when set, else fragment title). Old packs without the keys still load.
- **Phone (Prior Tellings):** row label = `tellingTitle`, else version / fragment title. Rows group under locale month-year headings from `publishedAt` (newest group first; Day before Night within a telling). Missing `publishedAt` → last group with no heading (no “Unknown”).

### Lane B (mobile)
- **Chronicles UI:** Earlier moment rows on the primary character’s full-detail card (“Earlier: …”), reverse order; a11y labels; sun/moon only where a history row is itself a time window (or one row per window—Still open).
- **Downloads:** after current completion, enqueue earlier-version assets via ADR 0012 set planner; pin while met card references them; respect budget.
- **Playback:** wire Earlier taps into the existing replay player; enforce Decision 1 (no on-site auto of old epochs) and Decision 6 queue rules.
- **Map / session:** no change to “playable now” = current epoch only.

### Not chosen
Keeping only the current epoch in Chronicles after Contingency (ADR 0004 §16 as sole replay surface); playing old Contingencies on site; unlocking history only for windows the listener actually heard; putting history on every featuring character; a separate History tab outside Chronicles; Narrator/The Land card (deferred).

---

## Still open (engineering)

- Exact Earlier row typography (Lane D visuals). Day/Night are separate rows with sun/moon marks (Prior Tellings).
- Behaviour when primary is set but the character is not carded / not meetable.
- UX while earlier audio is still downloading.
- How many earlier Contingency epochs to keep in packs (product soft cap vs all of them).
- Analytics event shape for history plays (staff-only; no free text / audio).
- Writers’ guide wording for Telling titles (Lane C local folder / docs PR — not in this repo yet).
