# ADR 0016: The Journal: the place listens

**Status:** Accepted, 2026-12-02 (Jordan). Parked: built with M9, after the legal review in decision 14.
**Supersedes:** PARTICIPATION_SPEC (background only since ADR 0004) as the basis for the Journal (M9). JOURNAL_SPEC stays superseded by CHRONICLES_SPEC.
**Amends (when Accepted):** PRODUCT_SPEC §1 vocabulary and §3 scope (Journal), DATA_MODEL (new tables), AUDIO_SPEC (the place's voice), MOBILE_HOME_STANDARDS (Journal button, map marks), BUILD_PLAN M9.
**Related:** ADR 0004 (the Journal is listener contribution), ADR 0005 (anonymous, progress on the phone), ADR 0009 (sound production), ADR 0010 and ADR 0014 (reveal, story rules), ADR 0011 and ADR 0015 (Chronicles), ADR 0012 (downloads and privacy).

## Context

InTell rests on Indigeny: the embodied struggle between earth (the physical place) and world (the story, its meaning and characters), which meet in a person's body, standing there. Most of InTell is the place speaking to the person: stories, music, surroundings. Since ADR 0004, the Journal has been named as the way listeners contribute thoughts that Replaceplace's writers draw on, but its design was never settled.

On 2 December 2026 Jordan set out the Journal's purpose, and the design was worked through question by question. This ADR records the result.

## Decisions

### 1. Purpose: the place listens
The Journal gives listeners the chance to put their thoughts about what they experienced into words, and those words help shape the future of the whole story: what characters do, how they feel and relate, which places would suit future stories, and anything else a listener forms a view on. It is framed as **the place listening to the person**, not a company collecting feedback. Every design choice is tested against one question: does this feel like talking to the place, or like filling in a form?

### 2. Calling points
A **calling point** is a new kind of authored point, separate from story fragments. Writers place it at a substantial feature of the landscape: a statue, a tree, a rock, a historic building, a shop, a station. Like fragments, it must be approachable from public ground; no point sits inside a building or on private land. A calling point has a radius, a set of questions (decision 5), and optional time windows.

### 3. The place calls in its own voice
At a calling point, the place summons the listener aloud, so the phone can stay in a pocket.
- **The voice:** one recognisable "voice of the place", distinct from the narrator and used for every place, so listeners learn that this voice is the place itself. Each call opens with a short musical gesture in that grove's key (ADR 0008/0009), so each place announces itself in its own music. Giving special groves voices of their own is a possible later extension.
- **Writing is human:** every word the place says is written by Replaceplace's writers. Voice production follows ADR 0009 (recorded or generated, provenance recorded, every file checked).

### 4. Answers only when called
A listener can answer **only when a place calls**, and only inside the grove, during or straight after the call. There is no way to start a Journal entry on your own: the place always speaks first. A call the listener doesn't answer can come again on a later visit.

### 5. The questions
- Each calling point holds a small set of writer-authored questions, mixing three kinds: fixed (rooted in the landmark), story-aware (about characters met or stories heard nearby), and time-aware (season, Day/Night, a new chapter).
- The phone picks one that fits the listener now (their progress, the time window) and never asks a listener the same question twice.
- **The rule for every question:**
  - It is spoken by the place, about the story or the world. Never about the app, the walk, the "experience" or Replaceplace.
  - It is open-ended: no yes/no, no ratings, no "how did you like…".
  - It is grounded in the landmark, the senses, a character or a moment, so it could only be asked here.
  - It is something a poet might ask, not a researcher. (Illustration of tone only, not for use: "The trains don't stop for the oak. What does it wait for?")
  - Product feedback, if Replaceplace ever wants it, lives elsewhere (e.g. Settings → Contact) and never in the place's voice.

### 6. Answering: voice becomes text
The listener answers by speaking; the phone turns speech into text **on the device**, and the listener can type instead (accessibility, quiet or crowded places).
- Before sending, the listener sees the text and can correct it, change it or cancel.
- **Only the text is kept.** The voice recording never leaves the phone and is discarded once transcribed.
- Length: up to about a minute of speech, or a few short paragraphs (the exact limit is an engineering detail).

### 7. On the map
Calling points are **never drawn on the map** until they have called the listener, and a point is **marked on that listener's map only once they have answered it**. Hearing a call and walking on leaves no mark. The mark is private to the listener's phone.

### 8. The Journal screen
The Journal button on the map opens **the listener's answers, readable anywhere**, inside or outside the grove. Each entry shows the place, the question and the listener's words. Only answering is tied to the place; rereading is not. Before a listener's first call, the screen holds a short line explaining that places call to those who walk them (writer-composed).

### 9. Sharing
From the Journal screen, a listener can share any of their answers as a simple branded card through the phone's standard share sheet (WhatsApp, Instagram, Facebook and so on).
- **The card shows:** the question, the listener's answer, the grove's name and the InTell mark. Never a map or an exact location.
- **Only on purpose:** nothing is ever shared automatically.
- **Children:** sharing is subject to the legal review in decision 14.

### 10. Closing the loop
When writers publish a story that grew partly from listeners' answers, two things happen:
- **The place says so.** It acknowledges this, anonymously, before the story plays on site ("Some who stood here wondered…"; writer-composed). No one is ever named or credited publicly (ADR 0004).
- **A private sprout.** A sprout appears beside each answer that helped, visible only on that listener's phone.

### 11. Deleting
A listener can delete any answer at any time. It is removed from their Journal and from what staff can see.

### 12. Anonymity: staff see words, not people
Replaceplace staff see Journal answers only, and each answer arrives with no identity attached: no device ID, no account (there are none), no exact time.
- **What staff see per answer:** the question, the calling point and grove, Day or Night, the date (not the time), and the text.
- **Deleting** works by a private receipt the phone keeps for each answer; the server checks the receipt, never the sender.
- **Sprouts** work the same way: writers mark answers that helped, and the phone checks its own receipts.
- **Floods and spam** are slowed by short-lived counters that store nothing about who sent what.
- **Deliberate consequence:** no one at Replaceplace can ever see "all the answers from one person", so no profile of a listener can be built from their words, even by accident.

### 13. Care for the person
Because listeners are anonymous and can't be contacted, care happens on the phone at the moment of writing:
- **Personal details:** if the text appears to contain a phone number, email address or street address, a gentle note offers to remove it ("The place doesn't need anyone's contact details"). The listener decides.
- **Signs of distress:** if the words suggest someone may be in crisis or in danger, the phone quietly offers support resources alongside the send button (in the US, the 988 Suicide & Crisis Lifeline; the appropriate resources elsewhere). It never blocks, judges or lectures, and the check runs on the phone; nothing about it is reported.
- **A care inbox:** on Replaceplace's side, answers that trip those checks, or are abusive, are set aside into a separate view handled by one or two trained staff, not the whole writing team.
- **Never quoted:** writers let answers inform the story and never lift a listener's words into it.
- **A written care policy** covers what staff do with a worrying answer, how long answers are kept, and any legal duties (decision 14).

### 14. Legal review before launch
Before the Journal launches, legal review must produce the language and policy for: children and age (consent, what's collected, sharing), retention of answers, the care policy and any duty to act, and the share card terms. **This blocks the Journal's launch, not the rest of the app.**

### 15. How often places call
Writers set call frequency per grove. App-wide limits keep it special:
- never during a story, its afterglow, or just before a story triggers;
- never twice within a few minutes;
- a sensible maximum per visit.

Writers should place enough calling points that a listener who walks a grove a few times will be called, since answering is only possible when called.

## Consequences

- **Lane A (platform):**
  - Schema: calling points (grove, point, radius, time windows, status) and their questions (kind, text in L10n, conditions, order).
  - Journal answers, stored with no device link: answer id, receipt hash, calling point, question, window, date, text, care flags, sprout marks.
  - Pack fields so phones can run calls offline.
  - Publish checks: calling point placement rules, questions present, the voice-of-place audio present.
  - Admin:
    - authoring calling points and questions, with a preview of the place's call;
    - a writers' reading view sorted by place, calling point, character and question, with sprout marking;
    - the care inbox (restricted role);
    - deletion by receipt.
  - The submit endpoint: anonymous, receipt-based, rate-limited without identity.
- **Lane B (mobile):**
  - The call trigger and its priority below stories (decisions 4, 15), playback of the place's voice with its musical gesture, and on-device speech-to-text.
    - It may need a new speech-recognition dependency. **Flag before adding**; prefer the platforms' on-device recognisers.
  - The answer sheet: transcript, edit, the personal-detail and distress checks, send and cancel. An offline queue sends later if there's no signal.
  - The Journal screen, the share card and share sheet, and private map marks for answered points.
  - Receipts and sprout checks stored on the phone. The phone also keeps its own copy of each answer, so rereading works anywhere and offline.
- **Sound (ADR 0009):** the voice of the place (casting or voice design) and a per-grove musical gesture in the grove's key, added to the Grove Sound Sheet.
- **Writing:** a style guide for calling questions (decision 5's rule), plus the place's acknowledgement lines (decision 10) and the Journal's empty-state line.
- **Privacy:** consistent with ADR 0005 and ADR 0012: no location leaves the phone (the calling point id is enough), no voice leaves the phone, no identity reaches staff.

## Still open (engineering and production)

- The exact answer length limit, and how often a missed call returns.
- Speech-to-text options on iOS and Android, on-device only, and any dependency they need.
- How the phone picks among a point's questions (story-aware conditions).
- Retention period (pending legal review).
- The share card's design (with Ashley).
- Whether calls need a Day/Night version of the place's voice.
