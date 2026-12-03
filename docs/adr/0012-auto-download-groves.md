# ADR 0012: Auto-download groves as the listener approaches

**Status:** Accepted, 2026-12-02 (Jordan)  
**Amends:** PRODUCT_SPEC Downloads / FR-10; TECH_SPEC §3.4 (packs, download and sync); DATA_MODEL §12 (pack index / delivery notes as needed). Supersedes the manual **Install** / **MissingGroveOffer** product path for day-to-day listening.

## Context

Today a listener must tap **Install** (empty state or MissingGroveOffer) before a grove’s stories can play. Sync only **upgrades** packs that are already installed; it never installs a grove that is merely listed in `get_pack_index`. That keeps control with the listener, but it fights the place-first experience: arriving on site with nothing installed means a modal, a wait, or silence.

This ADR designs **invisible** downloads so packs are ready before (or as) the listener approaches, without an install button on the map home.

**Hard constraints already decided elsewhere (this ADR must not weaken them):**
- Location stays on the device except an Embark route origin the listener asks for (never stored or logged). Heading never leaves the device and is never logged (AUDIO_SPEC foundation wobble).
- Progress stays on the phone; packs are excluded from OS backup and re-download after restore (ADR 0005 §1; TECH_SPEC §3.4).
- Playback with the screen locked comes from downloaded packs (PRODUCT_SPEC FR-10). The base map stays online-only (ADR 0002).
- Foreground (“While Using”) location only; no Android `ACCESS_BACKGROUND_LOCATION` for this product (TECH_SPEC §3.3).
- Anonymous clients: `get_pack_index`, public storage, device edge functions — no service role on the phone.

**Measured live pack sizes (local stack, asset-byte totals = index `bytesTotal`; sha-deduped on-disk size is lower when packs share assets):**

| Pack (public name) | Approx size |
|---|---|
| Home Grove | **5.5 MiB** (live grove pack v2) |
| Walk test 1 | 3.2 MiB |
| Walk test 2 | 11.0 MiB |
| Other live groves in the same demo region (combined) | ~2.0 MiB |
| Demo region pack | **8.4 MiB** |
| **Upper bound: region pack + every live grove in that region** (sum of `bytesTotal`, before on-disk dedupe) | **~31 MiB** |

Fetching a **single** grove manifest or its assets by path is a privacy event: Supabase Storage / any CDN in front of it can log IP + object path + time. That path names a grove. Timing relative to a walk can approximate location. The design below treats that surface as first-class.

---

## Options considered

### 1. Privacy — what a fetch reveals

**(a) Download every grove in the region together (with the region pack)**  
When a region becomes the listener’s active download set, the phone fetches the **region pack and all grove packs in that region** as one unit (same policy on Wi‑Fi and cellular).  
- **Server (Postgres RPC):** `get_pack_index` already returns the full published catalogue; it does not learn which grove is nearby. No device_id or coordinates on that call today.  
- **CDN / Storage:** sees a burst of object GETs for that region’s manifests and asset shas. Learns “this IP likely cares about this region,” **not** which grove is being approached.  
- **Logs / telemetry:** keep `pack_downloaded {scope, bytes}` only; never coordinates, heading, or object paths that encode a single approached grove.  
- **Trade-off:** larger first download; simplest threat model; matches ~31 MiB demo upper bound.

**(b) Region metadata + per-grove audio in padded decoy batches**  
Index/metadata first; audio objects requested in batches that include unused groves as decoys.  
- **Server/CDN:** batch membership dilutes which grove is “real,” but timing, repeat fetches, and cache behaviour still leak; decoys waste bandwidth and complicate eviction.  
- **Trade-off:** more engineering for a weak privacy gain vs (a)/(d); only interesting if districts are impractical.

**(c) Per-grove fetch on approach**  
When distance-to-grove crosses a threshold, fetch that grove’s pack.  
- **Server/CDN:** learns approximate location from *which* grove path is requested and *when*. Highest leak. Simplest code.  
- **Trade-off:** rejected for production. Dev deep links that install one grove by id remain a **staff/test** exception and must not ship as the listener path.

**(d) District bundles**  
At **publish** time, staff (or an automated rule) assign groves to fixed geographic **districts** (a few km across; membership is content data, not computed from the listener’s position). The phone downloads a whole district as a unit when that district is needed.  
- **Server/CDN:** learns district interest only (same class of leak as a small region). Does **not** learn the approached grove inside the district.  
- **Trade-off:** new publish/pack bookkeeping; best **scaling** path when a full region set grows large.

**Chosen:** **(a) for v1** while a region set stays under **100 MiB**; **(d) as the scaling path** above that threshold. Keep **(b)** only as a fallback if districts cannot be authored. Reject **(c)** for production.

**Invariant (all network paths):** no production path ever fetches a **single** grove because the listener approached it. Cellular and Wi‑Fi use the **same download unit** (region set, or later a district set). Dev deep-link single-grove install is exempt and stays behind the staff/dev surface.

**Also decided for privacy (see Decisions 18–19):** fetch order inside a set is fixed and independent of position (never nearest-first); version upgrades run for the whole installed set together, never by proximity to one grove.

### 2. Triggers — what “nearby” means

**(i) Distance to index `opening` / bbox (on-device)**  
After `get_pack_index`, compute distance to each grove’s opening or bbox centre; expand with a fixed approach margin for *associating* the region (or later district), not for fetching one grove.  
- Pros: uses data already in the index; no pack required; on-device only.  
- Cons: opening ≠ music edge; margin is a product knob (settled at **2 km** — Decision 10).

**(ii) Distance to pack MultiPolygon / music edge after install**  
Precise, but cannot drive the *first* download of that grove.

**(iii) Speed / dwell gates**  
Ignore freeway fly-bys; adds complexity and still must not trigger a single-grove fetch. **Not required for v1** (Decision 11).

**Chosen:** **(i)** for region (or district) **association** on-device. No Always / background-location permission for download discovery. No per-grove download trigger.

**Startup / background (OS reality):**
- **Startup (foreground):** fetch index; if a region/district is already associated (or the product has a single published region), ensure its download set under network policy.
- **While Using / app active:** continue or resume planned set downloads; exploring foreground service stays **location + audio for the session**, not a download pump keyed to each grove.
- **Android:** WorkManager Wi‑Fi constraints for **version upgrades of already-planned/installed sets** only — not location-triggered discovery of a new single grove.
- **iOS:** Background App Refresh / opportunistic networking for the same upgrade class; no always-on location for packs.
- **Do not** request Always location to pre-download.

### 3. Network policy

**(i) Wi‑Fi/ethernet auto; cellular always off until Settings** — under-serves real walks (most walks are cellular).  
**(ii) Cellular “small” per-grove cap** — conflicts with the privacy invariant (tempts single-grove fetches). **Removed.**  
**(iii) One-time cellular consent for the whole set + remembered setting** — see Decisions.

**Offline:** play only installed, verified assets; if the listener arrives and the set is incomplete, stay quiet on story (see Readiness); no install modal.

### 4. Storage

Keep sha256 verify + staging resume (current `installPack`). Soft budget with LRU eviction; never evict the grove the listener is inside or assets required by an in-progress / queued story fragment. Version upgrades via today’s sync (set-wide — Decision 19), then `reloadPacks` when safe (not mid-narration).

### 5. Readiness

**(i) Full grove `assets[]` + region pack assets before that grove may start** — matches FR-10 / current engine.  
**(ii) Priority subset (foundation/texture + first narrations) with the rest following** — risks locked-screen gaps; defer past v1.  
**(iii) Stream narration** — out of scope; would need engine and CDN redesign.

**Chosen:** **(i)** for v1.

### 6. UX

Retire map-home Install / MissingGroveOffer. Quiet status in Settings → Downloads. One quiet non-modal “not ready” line when near an associated grove whose set is incomplete — **no Install button** (Decision 13). Keep `app/dev/data.tsx` deep links for `install` / `sync`.

### 7. Server / API

Phase 1: **no new edge function required** — `get_pack_index` + public-media paths stay. Optional later: published district membership in the index or a static district manifest (still public; same privacy class as downloading the district). Publish continues to enforce AUDIO_SPEC size warnings; region/district **set size** becomes a product gate for the 100 MiB threshold (Decision 14).

### 8. Testing

Unit-test an on-device planner with synthetic fixes / GPX (assert it queues a **region or district set**, never a lone grove on approach; never log coordinates; assert fixed fetch order). Walk acceptance: Wi‑Fi empty cache → set complete before first narration; cellular Ask prompt once; locked-screen continues; no Install UI.

### 9. Phased rollout

See Consequences / Decision 9.

---

## Decisions

### 1. Privacy default: region-wide download sets
Production downloads use a **region set** (region pack + every grove pack in that region) as one unit. The phone must not fetch a single grove pack because of proximity. Dev deep-link single-grove install remains for testing only.

### 2. Scaling path: district bundles at 100 MiB
When the published **region set** upper bound (sum of live `bytesTotal` for the region pack + its groves) exceeds **100 MiB**, publish splits the region into **district bundles** (option **d**). The download unit becomes the district set. Decoy batching (option **b**) is a fallback only if districts cannot be defined.

### 3. Cellular: Ask once, same unit as Wi‑Fi
Most walks happen on cellular. **Decision:**
- Settings **Download on cellular:** `Ask` (default) | `Off` | `Always`.
- There is **no** “small” / per-grove cellular mode.
- The **first** time a region’s (or district’s) set is needed while on cellular, show a **one-time, non-blocking** prompt with the set size (Decision 17 for copy), with **Download** / **Not now** / **Always on cellular**. The choice is remembered on device (`Ask` remains until Always or Off is chosen, or until Download/`Not now` resolves that first need).
- Cellular fetches the **same unit** as Wi‑Fi (whole region set or whole district set) — never a single grove on approach.

### 4. Triggers stay on-device; While Using only
Associate a region/district using index openings/bboxes and the approach margin in Decision 10, computed only on the phone. No Always location for packs. Background work upgrades planned/installed sets on Wi‑Fi (or per cellular setting); it does not discover single groves from background location.

### 5. Full pack readiness before story start
A grove may start narration only when its full pack assets and the region pack assets for that region are installed and sha256-verified. If the listener arrives early: no story start; quiet status; no blocking install UI.

### 6. Retire MissingGroveOffer on the map home
Replace EmptyGroveState / MissingGroveOffer install lists with auto-download + Settings → Downloads (progress, set sizes, cellular policy). Quiet “not ready” line per Decision 13. Dev deep links stay.

### 7. Storage budget and eviction
Soft cap **1 GiB** of pack assets (Settings-visible). LRU by last visit / last session enter; never evict the current grove or assets for an in-progress or queued story fragment; integrity via sha256; resume via staging; upgrades then `reloadPacks` when idle.

### 8. Telemetry and logging
`pack_downloaded {scope, bytes}` (and similar) only. No coordinates, heading, manifest paths that identify an approached grove, or more than 8 characters of a `device_id` in logs. Treat Storage/CDN access logs (IP + path) as the residual risk that region/district units are meant to bound.

### 9. Rollout phases
1. **Phase 1:** Region-set auto-download on Wi‑Fi; cellular Ask prompt; retire MissingGroveOffer; `reloadPacks` after silent installs. No new download modules (Decision 16).  
2. **Phase 2:** Harden caps, quiet failure UX, Settings polish.  
3. **Phase 3:** 1 GiB budget + LRU eviction rules.  
4. **Phase 4:** **Districts** when a region set exceeds 100 MiB; decoys only if districts are blocked.

### 10. Association margin: 2 km
A region (or later district) is associated when the listener is within **2 km** of any grove opening in that set (on-device only). Tune after a walk test if needed; never use Always location.

### 11. No dwell for v1
Do not require dwell or low speed before associating a region in v1. Revisit only if car-pass false associations waste cellular Ask prompts.

### 12. Multi-region: nearest until a second ships
While only one region is published, associate the nearest region by openings. When a second region ships, add an explicit region pick.

### 13. Quiet “not ready” line; no Install button
When near an associated grove whose download set is incomplete, show **one** quiet non-modal map line. There is no Install button on the map home.

### 14. 100 MiB → districts (warn, then gate)
At **100 MiB** region-set upper bound: publish emits a **warning** first; once districts ship, it becomes a **hard gate** (region must be split before launch).

### 15. District authoring
Districts are **automated cells** at publish time, with **staff-named overrides**. Membership is never derived from the listener’s position.

### 16. No new modules in Phase 1
Phase 1 reuses existing `fetch` + staging. Any later dedicated download manager or new Expo/npm dependency needs a brief flag before it is added.

### 17. Cellular Ask prompt copy
Wording uses the set size in **MB**, the phrase **“this area”**, and no place names or coordinates. Example shape: “This area’s stories are N MB. Download now?”

### 18. Fetch order independent of position
Inside a region or district set, fetch order is **fixed** and independent of the listener’s position (e.g. grove id ascending, then asset sha). Never nearest-first.

### 19. Version upgrades are set-wide
When new pack versions exist, upgrade the **whole installed set** together, triggered by new versions on Wi‑Fi (or per the cellular setting). Never triggered by proximity to one grove.

---

## Consequences

- **Lane B (mobile):** replace MissingGroveOffer / empty Install UX; on-device planner (region/district sets); fixed fetch order; set-wide upgrades; wire auto-install to existing `installPack` / sync; cellular Ask + Settings; `reloadPacks` after silent success; keep dev deep links; tests for “never single-grove on approach” and fixed order.
- **Lane A (platform):** Phase 1 likely **doc + checklist only** (index already lists sizes). Phase 4: district membership in publish/index (migration + pack builder), set-size publish warning then gate at 100 MiB. No requirement that Storage stop logging IP+path (out of app control); privacy is bounded by what paths we choose to fetch and in what order.
- **Publish / writers:** region set size becomes visible product data; oversized regions need districts before launch in that region.
- **PRODUCT_SPEC:** Downloads section changes from “downloaded before a walk” via explicit install to invisible set download with cellular Ask.
- **Does not change:** Embark privacy, marker codes, pack schema literals for Phase 1, exploring FGS purpose, or the ban on Always location.
- **Docs:** this Accepted ADR moves into `docs/adr/` in a docs-only PR after Lane A Primary’s M8-B slice 1 PR merges (shared folder).

## Still open (engineering, after Accept)

- Exact Settings strings and i18n keys.  
- Whether district manifests are separate JSON objects or fields on the region pack.  
- How `get_pack_index` exposes district id without encouraging clients to fetch one grove at a time.
