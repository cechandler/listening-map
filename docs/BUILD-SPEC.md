# Listening Map build spec

Dec 21, 2026. Source of truth: the Claude Doc "Listening Map build spec"; this is an export for the build.

## Overview

This release rebuilds the Listening Map editor around three modes, Present, Edit and Discuss, in two new primary themes. It is a build brief for Codex working in `cechandler/listening-map` (branch from `main` at b918ecb). The visual reference is the [clickable mockup](https://claude.ai/artifact/2A6ztPZL15t4GHZRaU7twj); where this spec and the mockup differ, this spec wins.

**Goals**

- Present mode is built for a projector: the section now playing is large, the room always sees the clock, and the instructor can put a question on screen without leaving the music.
- Edit mode keeps every current editing tool and shortcut, with a cleaner lane order that works with or without a waveform.
- Discuss mode opens with the instructor’s prompt questions, and students answer by pinning threaded comments to moments.
- Two primary themes: **Program** for music theory courses and **Console** for music technology courses.

**In scope**

- Mode switcher (Present, Edit, Discuss) replacing the current Present checkbox.
- New lane order with the waveform on top and a no-audio fallback.
- Present: now-playing band, running order, running commentary, prompt overlay with Live Prompt, clock.
- Discuss: prompt questions, threaded replies, post-first gate (already in `classView`).
- Program and Console themes, and the two course presets pointed at them.

**Out of scope for this build**

- Students following the playhead on their own devices (the “18 students following” chip in the mockup). It needs realtime sync and comes later.
- Any new harmony editing. The chord and melody grid under the timeline is removed from the default Edit screen (see Harmony lane).
- Compare-maps view and boundary charts.
- Changes to LTI launch, grading, or grade passback.

**Ground rules for the build**

- No regressions: all existing shortcuts (Space, S, G, J, M, T, C, F, E, X, 1 to 9, arrows, zoom keys, undo and redo) keep working in Edit.
- Existing saved maps open unchanged. New map fields are optional and default safely in `cleanMap`.
- `npm run typecheck`, `npm test`, `npm run e2e` and `npm run test:ui` pass, and `test:ui` saves screenshots of both new themes in all three modes, light and dark.

## Data model changes

The map JSON keeps its current shape (`tiers`, `tierNames`, `markers`, `instruments`, `grid`, `harmony`, `source`, `meta`). It gains one optional \`view\` object and a relabelled grid setting; everything else new lives in D1.

**Map JSON (validated in `src/app/rules.ts`)**

| Field | Type | Default | Meaning |
| --- | --- | --- | --- |
| `grid.on` | boolean | existing | Already the map’s “Measure grid” setting. It now also decides whether bars and beats show on every clock, including the prompt overlay. Relabel it “Show bars and beats (steady tempo or tapped beats)”. |
| `view.harmonyLane` | boolean | `false` | Shows the Harmony lane in the timeline. |
| `view.commentary` | `"rail"` \| `"band"` \| `"off"` | `"rail"` | Where Present shows running commentary. |

**D1: migration `0003_discuss.sql`**

- New table `listening_prompts`: `id`, `course_id`, `assignment_id`, `map_id` (blank means every map in the assignment), `user_id` (author), `body` (max 600 chars), `t` (seconds, nullable: a prompt can point at a moment), `source` (`'set'` written ahead, `'live'` asked in Present), `position` (sort order), `archived`, `created_at`.
- `listening_comments` gains `parent_id TEXT NOT NULL DEFAULT ''` (a reply points at its thread’s first comment; one level of replies only) and `prompt_id TEXT NOT NULL DEFAULT ''` (the prompt a comment answers).
- `classView` applies to thread starters. Replies are visible whenever their thread is.

**Course and activity settings**

- Activity settings (`ListeningSettings`) need no new field; prompts are rows in `listening_prompts`, edited from the assignment set-up screen and from Discuss by staff.
- Presets in `src/app/presets.ts`: Music theory defaults to theme `program`; Music technology defaults to `console`. The five current themes stay available as alternates.

## Timeline and Edit mode

The waveform moves to the top of the timeline, above the ruler, so that when there is no waveform the lane simply disappears and nothing else shifts meaning.

**Lane order, top to bottom (all modes)**

1. **Audio** (waveform). Shown only when peaks exist.
2. **Bars** ruler (labelled “Time” when `grid.on` is false, as today).
3. **Markers.**
4. **Section lanes**, largest level first (today’s `tiers`, drawn from the highest index down).
5. A thin **divider row** labelled with the add buttons: “+ Section” and “+ Track”. These buttons live on the Audio lane label today and must move here, because the Audio lane can now be absent.
6. **Tracks** (today’s `instruments`), with their 1 to 9 shortcuts.
7. **Harmony** (only when `view.harmonyLane` is on; see next section).
8. **Comments** pin lane (Present and Discuss; in Edit only when the map has class comments).

**When there is no waveform**

The Audio lane is removed, not left empty. This covers YouTube, Spotify and SoundCloud sources, a local file not yet loaded, and formats the browser can’t decode. Instead:

- The ruler gets a 4 px progress strip along its top edge (played portion in the accent colour), so the top of the timeline still shows where the playhead is at a glance.
- The short status that `waveMsg` holds today (“Audio not loaded”, “No waveform for YouTube sources”) moves into the transport, beside the clock, as small muted text. The existing “Choose audio file” banner is unchanged.
- The lane gutter label width and every other lane stay the same, so block positions do not jump when audio loads later.

**Edit screen layout** (mockup “Edit” tab)

- Transport and tools bar on top: play, clock (time plus bar and beat when `grid.on`), back and forward 10 s, Split, Group, Join, Marker, Tap beats, undo, redo, Snap to beat, zoom. Each button shows its shortcut key.
- Timeline in the lane order above.
- Under the timeline, two cards side by side: the **Inspector** for the selection (name, lane, colour, “What you hear” commentary, Play from here) and the **Commentary** list with lane filter chips (today’s `renderComments`).
- Removed: the full-width “Chords and melody” card. Do not render the per-bar chord inputs on this screen.
- Header shows save status and **Hand in**, as today.

## Harmony lane (low priority)

Harmony becomes one optional lane inside the timeline, off by default, and the chord grid with its text boxes below the timeline goes away. This build only needs the lane to display what a map already holds; editing harmony in the lane is future work.

- **Off by default.** A “Harmony lane” checkbox in the map’s Piece and grid settings sets `view.harmonyLane`. Maps that already have `harmony.chords` keep their data; the lane just isn’t shown until it is switched on.
- **What it shows now:** one compact label per bar from `harmony.chords`, set inside the bar’s width at the lane’s height, truncated with an ellipsis when the bar is too narrow at the current zoom. Empty bars show nothing (no dashed “?” boxes).
- **Read-only in this build.** Clicking a chord label seeks to that bar. No inputs, no per-bar text boxes, no lines connecting chords to bars or blocks.
- **Keep the engine.** `harmony.js` and `harmony-engine.js` stay in the bundle and their tests keep passing; only the grid UI (`renderHarmony` card) is removed from the Edit screen.
- **Later (not this build):** typing a chord directly on the lane, key areas as spans, Roman-numeral checks from the harmony engine shown as lane annotations.

## Discuss mode

Discuss opens on the instructor’s prompt questions, and every student comment is a thread pinned to a moment that can answer one of them.

**Layout** (mockup “Discuss” tab)

- Left: now-playing line (large section name, phrase and bars), transport with Previous and Next comment, the timeline with the Comments pin lane, and “Maps you can open” (only where `classMap` is `each` or `published`, following `mayOpenPeer`).
- Right rail: prompt cards on top, then threads in time order, then the compose box pinned to the bottom of the window.

**Prompt questions**

- Staff write up to 5 prompts per assignment in the assignment set-up screen, and can add, edit, reorder or archive them from Discuss. Each prompt can point at a moment (`t`); clicking that prompt seeks there.
- One prompt shows expanded at a time; the others collapse to one line. Each card shows the author, the due date from the assignment’s `closesAt`, and how many comments answer it.
- Live prompts asked in Present (see below) appear here too, marked “Asked live” with the time they were asked at.
- Students cannot create prompts.

**Threads and the compose box**

- The compose box says where the comment will pin: time, bar (when `grid.on`), and the block at the playhead. A “Answers” dropdown picks the prompt (defaults to the expanded prompt).
- A thread shows avatar initials, name, an Instructor badge for staff, time and bar, the text, and a tag naming the block it refers to. Clicking it seeks there and expands its replies.
- Replies are one level deep, with a single-line reply box under the open thread.
- Post-first gate: until a student has pinned one comment, classmates’ threads are hidden, the pin lane shows only their own pins, and a card says “N classmates have pinned comments. They open after you pin your own.” This is the existing `classView` rule; keep it server-side.
- Comment length limit stays `COMMENT_MAX` (2,000 chars). Grade comments (`kind = 'grade'`) are unchanged and never appear in Discuss.

**API** (extend `src/app/listening.ts`)

- `GET` prompts for an assignment; `POST`, `PATCH`, `DELETE` for staff.
- Comment `POST` accepts optional `parent_id` and `prompt_id`. Reject a `parent_id` that is itself a reply, or that belongs to another map.

## Present mode

Present is read-only and built for the back row: the section now playing is large, its commentary runs beside it, the clock is always visible, and a question can go on screen in two keystrokes without stopping the music.

**Layout** (mockup “Present” tab)

- **Now band (top, about 40% of the window).** Largest level’s block name very large (display font), the current lower-level block beside it in a lighter weight, then bars and times, the section commentary (see Running commentary), and a “Then **S** at bar 13, 0:23” line for what comes next.
- **Right rail (inside the now band, 260 to 380 px).** Running order like a concert program: top-level sections with start times, the current one expanded to its subsections, past items dimmed. Below it, the running commentary stack when `view.commentary` is `rail`.
- **Timeline.** Same lane order as Edit. Blocks not under the playhead fade to about 45% opacity. Levels are told apart by fill (solid, hatched, dotted) as well as colour so a washed-out projector still reads. Markers show as stems only; the Markers lane row is hidden.
- **Transport.** Play, clock, back and forward 10 s, Fade out (F), Big clock (C), Prompt (P), Previous and Next section.
- No inspector, no edit tools, no editing shortcuts (S, G, J, M, T, Delete do nothing).
- **Clicker support.** PageDown and PageUp (what presentation clickers send) jump to the next and previous section at the lowest visible level, as the Next and Previous buttons do.

**Running commentary** (existing feature: `liveCards` and `renderLive` in `app.js`)

Today’s commentary at the playhead sits in two rows under the timeline. It moves into the now band and rail, keeping its rules: a card changes only when the playhead crosses into another block, a marker’s comment stays up for 8 s (`LIVE_MARK`), long comments scroll through their box as the block plays, and the Commentary filter chips apply.

| `view.commentary` | Now band shows | Right rail shows |
| --- | --- | --- |
| `rail` (default) | Section commentary: the current block’s comment at each section level, largest first | Running order, then marker and track commentary cards for what is sounding now |
| `band` | Section, marker and track commentary as a row of cards under the heading | Running order only |
| `off` | Block name, bars and times only | Running order only |

The presenter switches between these from the settings menu in Present; the choice saves to the map’s `view`.

**Prompt overlay and Live Prompt**

The Prompt button (P) opens a small picker anchored to the transport, not a full-screen dialog, so the music and playhead keep going.

- **Top of the picker: a text field, “Ask something now…”**, already focused. Type and press Enter to put that question on screen. This is the Live Prompt.
- **Below it: quick questions** as one-tap chips, set per course preset. Music theory: “What changed here?”, “Where is the cadence?”, “What key are we in?”, “What comes next?”. Music technology: “What just entered?”, “What changed in the mix?”, “Where is the drop?”, “What comes next?”. Staff can edit the list in course Settings.
- **Then the assignment’s prepared prompts** from Discuss, in order. Choosing one shows it.
- **Save to Discuss** checkbox, on by default. A live or quick prompt is saved to `listening_prompts` with `source = 'live'` and `t` = the playhead time when Enter was pressed, so students can answer it later in Discuss.
- Shift+P re-shows the last prompt. Esc or P hides the overlay.

The overlay covers the now band and rail, and leaves the timeline and transport visible. It shows, in this order:

1. Who asks (“Prof. Lee asks the class”) or “Asked live”.
2. The question, as large as fits on two to three lines.
3. **The clock, always:** running time (m:ss) in large tabular numerals, plus “bar 29 · beat 3” only when the map’s `grid.on` is checked. With tapped beats (`grid.beats`) this is accurate even when the tempo changes; without them it assumes a steady tempo, which is why it stays opt-in.
4. “Answer in Discuss” and the due date, when the prompt is saved.

**Theme notes**

- Program: the now band is white paper with a serif heading; the running order reads like a printed concert program.
- Console: the clock is an LCD-style readout (dark panel, green numerals), and a row of track “lamps” lights up for each track sounding now.

## Themes

Add two theme files following `docs/THEMES.md` (one CSS file in `src/client/themes/`, an entry in `LOOKS` in `looks.js`, light and dark token sets). Copy tokens from the mockup’s `.app[data-skin=theory]` and `.app[data-skin=tech]` rules.

| Theme id | Preset | Fonts | Light tokens | Character |
| --- | --- | --- | --- | --- |
| `program` | Music theory | Schibsted Grotesk (UI), Source Serif 4 (display) | bg `#f3f4f6`, paper `#ffffff`, ink `#15161c`, shell and accent `#1d2c8f`, play `#e0452b`; radius 12 px | Concert program: serif section names, soft corners, large touch targets |
| `console` | Music technology | Archivo (UI, display), JetBrains Mono (numerals) | bg `#d6d8d3`, paper `#eceeea`, ink `#111214`, shell `#16181b`, accent `#e8590c`, LCD `#0b0d09` on `#9ef01a`; radius 6 px | Hardware console: LCD clock, coloured strip on blocks, track lamps |

Dark token sets are in the mockup under `[data-scheme=dark]`. Both themes use six block colours (`--k1` to `--k6`); map them onto the existing ten `--c-*` block colours so old maps keep their colours. Add `quickPrompts` (string list) to each preset in `presets.ts` with the questions listed under Present mode.

## Build order

Each step is one pull request that passes all checks on its own.

1. **Mode switcher and lane order.** Present, Edit, Discuss tabs in the header replace the Present checkbox; waveform moves to the top; no-audio fallback; add buttons move to the divider row; chord grid card removed. Harmony lane setting (display only).
2. **Present mode.** Now band, running order rail, running commentary placement with `view.commentary`, clicker keys, fade and big clock restyled.
3. **Prompts back end.** Migration `0003_discuss.sql`, prompt API, `parent_id` and `prompt_id` on comments, tests in `test/rules.test.ts` for the gate with replies.
4. **Discuss mode.** Prompt cards, threads with replies, compose box with Answers dropdown, prompt editing for staff.
5. **Live Prompt.** Picker, quick questions, Save to Discuss, overlay with clock.
6. **Themes.** `program` and `console`, preset defaults, `test:ui` screenshots for both themes, three modes, light and dark.

## Acceptance checks

- [ ] A map with a YouTube source shows no Audio lane, and the ruler’s progress strip moves with playback.
- [ ] Loading a local audio file into an open map adds the Audio lane at the top without moving any block horizontally.
- [ ] The Edit screen has no per-bar chord inputs; a map saved with `harmony.chords` reopens with its chords intact.
- [ ] In Present, pressing P, typing a question and pressing Enter shows it within one second while playback continues.
- [ ] The prompt overlay always shows the running time; it shows bar and beat only when the map’s measure grid is on.
- [ ] A live prompt saved to Discuss shows there as “Asked live” at the time it was asked.
- [ ] Running commentary appears in the rail by default, in the band when switched, and not at all when off; filters apply in every case.
- [ ] PageDown and PageUp move between sections in Present.
- [ ] A student who has not posted sees no classmates’ threads or replies, from the API as well as the page.
- [ ] A reply to a reply is rejected by the API.
- [ ] Every existing Edit shortcut still works, and `npm run typecheck`, `npm test`, `npm run e2e`, `npm run test:ui` pass.

## Open questions

- Should a live prompt saved to Discuss also drop a marker on the map at that moment, or stay in Discuss only? Spec assumes Discuss only.
- Should students see the instructor’s running commentary in Present when they open the map themselves, or only when the instructor presents? Spec assumes they see it, as today.
