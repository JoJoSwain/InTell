# ADR 0013: Map compass — the map turns with the phone

**Status:** Accepted, 2026-12-02 (Jordan)  
**Amends:** MOBILE_HOME_STANDARDS §2.1 / §3.1 (camera and compass); PRODUCT_SPEC §4 (map home controls); clarifies interaction with ADR 0010 (progressive reveal) and ADR 0009 / AUDIO_SPEC (foundation wobble via shared heading). Does not change Embark privacy or ADR 0012 pack download rules.

## Context

Listeners walking a place often want the map to face the way they face. InTell already has pieces of this from M5f-B: a shared `HeadingService`, smoothed camera heading in an opt-in compass path, a recenter control that can enter compass mode, and foundation wobble on the soundtrack that consumes the same heading watch without logging it.

What was missing as product law was a clear **three-mode** model (north-up / follow / compass), what stays upright on a rotating map, how story bubble and Chronicles cards interact with follow, how mode is remembered without storing heading, and how Lane B should finish the work alongside M8-B bubble cards.

**What the map does today (code + MOBILE_HOME_STANDARDS §3.1), before this ADR’s implementation:**
- Default camera is **tilted at 45° pitch** (ADR 0007); listeners cannot change pitch (`pitchEnabled` false).
- Default orientation is **north-up** (`heading` 0). `rotateEnabled` is false; rotation is programmatic only.
- Recenter: pan-away → first tap north-up + armed → second tap compass → third tap / needle / finger pan → north-up. Compass mode is **not** remembered across launches.
- Compass mode centers on the listener, keeps pitch 45° and zoom, and follows phone heading via `HeadingService` (`trueHeading` else `magHeading`), with smoothing (5° / 250 ms / ≤5 Hz; Reduce Motion 15° / 1 Hz).
- Foundation wobble (exploring) shares `HeadingService`, uses heading **deltas** only, never logs heading; GPS `courseDeg` is null at runtime and scrubbed on persist.
- Story bubble (M8-B) is specified but not fully in tree yet; beacon tap still uses an interim teaser sheet.

---

## Options considered

### 1. Modes and switching

**(a) Two states only (north-up ↔ compass)** — matches today’s recenter cycle; no explicit “follow” mode.  
**(b) Three modes on one cycling map button:** north-up → follow → compass → north-up.  
**(c) Separate follow and compass buttons** — clearer, denser chrome.

**Trade-offs:** (a) under-serves “stay centered, still north-up.” (c) crowds the top chrome with Settings and the needle. (b) matches common map apps and can evolve the existing recenter control.

**Chosen:** **(b)**.

### 2. Heading source and quality

**(a) Magnetometer / `watchHeadingAsync` only** (today).  
**(b) GPS course when walking, magnetometer when still.**  
**(c) Fused always.**

**Trade-offs:** (b)/(c) can help outdoors when the magnetometer is noisy, but course is unused today, can be null or lag, and must never be logged. More surface area for privacy and battery.

**Smoothing:** keep map limits (5° min turn, 250 ms ease, ≤5 Hz ingest; Reduce Motion 15° / 1 Hz). Do not apply map easing to the wobble path.

**Accuracy / calibration:** forward real OS accuracy from the watch (today the service drops it). Hold last good heading when unreliable. Calibration UI follows the platform standard (Decision 15); never a blocking sheet; never in north-up or follow.

**Chosen:** **(a)** for v1; GPS course fusion deferred to a later brief. Fix accuracy forwarding.

### 3. What rotates and what does not

**(a) Everything including chrome** — rejected (unreadable).  
**(b) Map + geo layers rotate; chrome, bubble, cards, labels stay upright; puck gains a direction cone.**  
**(c) Counter-rotate every marker sprite** — expensive; PNG beacons already ride the map.

**Chosen:** **(b)**. ADR 0010 reveal rules unchanged (only revealed pool/beacons are drawn; they rotate with the camera).

### 4. Interaction with gestures and overlays

**(a) Gestures keep compass mode** — fights user intent.  
**(b) Finger pan/pinch exits compass to north-up at the gesture’s camera; button returns to follow/compass.**  
**(c) Exit to follow instead of north-up.**

**Overlays:** while the story bubble or an enlarged Chronicles card is open, **pause compass follow** (preserve current heading; do not fight the glide). Resume the prior mode on dismiss. Glide preserves heading.

**Reduce Motion:** stepped rotation (15° / 1 Hz), no easing; needle may still update quietly.

**Chosen:** **(b)** for gestures; pause-follow while bubble/cards open.

### 5. Privacy

Hard rule already in AUDIO_SPEC / AGENTS.md: **heading never leaves the device** and is never logged, stored, or sent — display (and wobble input) only.

Options are about enforcement: comments alone vs scrub tests vs forbidding heading fields in schemas. **Chosen:** all three — HeadingService/map/audio only; **kv stores mode name only**; privacy tests cover the kv entry and session/director/analytics payloads for absence of heading.

### 6. Accessibility

Mode button labels/hints per mode; announce mode changes to VoiceOver/TalkBack; ≥44 pt hit target; needle/button contrast via existing chrome tokens.

### 7. Audio

**(a) Separate heading watches for map and wobble** — doubles battery.  
**(b) Shared `HeadingService`; map smoothing does not alter wobble deltas/gates.**

**Chosen:** **(b)** — no intentional audio behavior change.

### 8. Testing

Simulated heading in dev (never printed); unit tests for smoothing, rate limits, mode FSM, accuracy hold; privacy tests for kv + payloads; walk acceptance for cycle, pan exit, Reduce Motion, bubble pause, wobble still works.

### 9. Pitch

**(a) Flat map (pitch 0) in all modes.**  
**(b) Keep today’s 45° (`DEFAULT_MAP_PITCH`) in northUp, follow and compass.**

**Chosen:** **(b)** — one pitch for all modes. Listeners still cannot change pitch (`pitchEnabled` false).

### 10. Phasing / ownership

Lane B owns the map. Coordinate with M8-B bubble/cards (upright overlays + pause follow). No new dependencies unless a puck cone forces one — flag first; recommend MapView + existing UI primitives only.

---

## Decisions

### 1. Three modes on one cycling map button
- **northUp** — map heading 0; after a free pan the camera may leave the listener (recenter appears).  
- **follow** — centered on the listener, **north-up** (heading 0); zoom unchanged.  
- **compass** — centered on the listener; map rotates with phone heading; zoom unchanged.  

One branded control (evolve today’s recenter) cycles **northUp → follow → compass → northUp**. Compass state is visible on the button (e.g. ✦). Brand tokens only (Deep blue / beige chrome).

### 2. Gesture exit
Finger pan or pinch exits **compass** (and ends forced follow centering): mode becomes **northUp** at the gesture’s camera. Programmatic heading/follow updates never count as gestures. The mode button returns the listener to follow or compass.

### 3. Mode persistence (name only) and cold start
Between sessions, persist **only the mode name** (`northUp` | `follow` | `compass`) in on-device kv. **Heading values are never stored** in that entry or anywhere else, and are never restored. Cold start restores the last mode name from kv. Privacy tests must assert the kv payload contains the mode enum alone and that session/director/analytics stores have no heading fields.

### 4. Heading source and quality (v1)
- Shared `HeadingService` via `watchHeadingAsync` (`trueHeading` else `magHeading`).  
- **No GPS course** for map rotation in v1 (see Decision 17 for later revisit).  
- Keep map smoothing/rate limits; Reduce Motion 15° / 1 Hz.  
- Forward real accuracy from the watch; hold when unreliable.  
- Flat/unreliable phone: hold last good camera heading; do not spin.  
- One shared watch; stop when the app is inactive (today’s battery rule).

### 5. What rotates / what stays upright
- **Rotates:** base map, revealed grove pool, beacons/ripples, Embark route (geo layers). ADR 0010 still gates *what* is drawn.  
- **Upright:** Settings, bottom chrome, grove chip, story bubble, Chronicles cards, mode button, needle glyph (counter-rotated).  
- **Puck:** direction cone in **follow** and **compass** (on-device heading only).

### 6. Overlays pause compass follow
While the story bubble or an enlarged Chronicles card is open: pause centering/rotation follow; preserve current heading; glide keeps heading. On dismiss, resume the prior mode.

### 7. Reduce Motion
In compass mode with Reduce Motion: stepped updates (15° / ≤1 Hz), no easing. Wobble remains gated off by existing `foundationWobbleAllowed` when Reduce Motion is on.

### 8. Privacy (hard)
Heading never leaves the device and is never logged, stored, or sent — including Sentry, telemetry, Embark, Journal, and pack APIs. Display and foundation-wobble input only. Enforce with shared HeadingService boundaries, mode-only kv, scrub tests, and CI/unit checks that kv + analytics + director persist payloads contain no heading.

### 9. Accessibility
Per-mode `accessibilityLabel` / hint; announce mode changes; ≥44 pt targets; contrast via existing home chrome.

### 10. Audio unchanged in intent
Compass and foundation wobble share `HeadingService`. Map smoothing must not feed the wobble path. Wobble keeps delta / deadband / speaker + Reduce Motion gates. No intentional audio behavior change in this ADR.

### 11. No new dependencies in the first ship
Puck cone and UI use existing map/React Native primitives. Any new module needs a brief flag first.

### 12. Lane B ownership and M8-B coordination
Lane B implements on the map. Coordinate with in-flight M8-B bubble / ADR 0011 cards so upright overlays and Decision 6 hold. Lane A: this ADR + later docs sync only.

### 13. One pitch for all modes
Keep today’s **45°** (`DEFAULT_MAP_PITCH`) in **northUp**, **follow** and **compass**. Pitch stays non-user-editable (`pitchEnabled` false).

### 14. Compass needle
Keep the needle **in compass mode only** (exit affordance + orientation cue). Hidden in northUp and follow. Tap exits toward north-up (as today).

### 15. Calibration (platform standard)
- **iOS:** let the system’s own magnetometer calibration screen appear; no custom calibration UI.  
- **Android:** a small **non-blocking** hint with the figure-eight motion when accuracy stays low, **in compass mode only** (as Google Maps does).  
Never a blocking sheet. Never calibrate-prompt in north-up or follow.

### 16. Google map labels under rotation
Accept Google’s label behaviour under rotation for v1 (MOBILE_HOME_STANDARDS §8.4). Revisit only if walk tests find labels unreadable.

### 17. GPS course fusion (later brief)
Revisit later as a **separate brief** once compass mode has been seen outdoors. Still **never** log course or heading.

### 18. PRODUCT_SPEC update
Add the three modes under map home controls in PRODUCT_SPEC in the **same docs PR** that lands this ADR in `docs/adr/`.

---

## Consequences

- **Lane B (mobile):** extend recenter into a three-mode cycle; persist mode name only (cold-start restore); forward heading accuracy; platform-standard calibration (Decision 15); puck direction cone; needle in compass only; pause follow when bubble/cards open; a11y announces; tests (FSM, smoothing, privacy kv). Likely files: `HomeScreen.tsx`, `HomeMap.tsx`, `compassHeading.ts`, `HeadingService.ts`, `CompassNeedle.tsx`, `beaconArt.ts`, `strings.ts`, Settings/kv helpers, exploring unchanged except shared service.  
- **Conflicts:** M8-B story bubble / character cards — upright UI + Decision 6; do not reintroduce Install/MissingGroveOffer.  
- **Lane A:** docs-only when synced to `docs/` (ADR into `docs/adr/`, standards §2.1/§3.1, PRODUCT_SPEC §4 per Decision 18). No platform/API change. This file stays under `local/` next to ADR 0012 until the docs-only PR after M8-B slice 1 merges.  
- **Audio:** no intentional change; confirm shared `HeadingService` in walk tests.  
- **Privacy:** mode-name kv + heading never stored; tests mandatory.  
- **Does not change:** ADR 0010 reveal rules, ADR 0012 download privacy, Embark origin rules, Always-location ban.

## Still open (engineering, after Accept)

- Exact mode-button artwork and i18n strings.  
- Whether the puck cone is a custom overlay or an enhanced Google location layer.
