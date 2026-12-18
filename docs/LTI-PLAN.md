# Listening Map as its own course tool (Phase 3b)

Status: approved with Chris's answers of 2026-12-18 (section 10). Implemented locally. Test registration and deployment are pending.
Rules: `launchpad/PROJECT-CONVENTIONS.md`. Shared code: `course-tool-lti` at `v0.1.0`.

## 1. Goal

Listening Map becomes a course tool (LTI 1.3) on Cloudflare: its own repo (this one), Workers `listening-map-test` and `listening-map`, a D1 database for each, and its own Nexus registration. It brings in everything the Theory Lab copy added (saving to the account, handing in, class maps and comments, grading with pinned comments, grades to Nexus, harmony, web links) and keeps everything this repo has that Theory Lab dropped (its five themes and its course settings). After this, this repo is the only source of truth for the Listening Map. Nothing imports from `theory-lab`.

## 2. Where each piece comes from

| Piece | Source | What changes |
|---|---|---|
| Editor (timeline, editing, playback, present mode, big clock, fade) | `listening-map/src/client/app.js` and Theory Lab's `client/listen/app.js` | Start from Theory Lab's copy (it is this repo's app.js plus `setLocked` and `modKeys`). Put back `IN_COURSE_FRAME` and `showCopy` from this repo where they still apply. |
| Themes and look | This repo: `looks.js`, `styles.css`, `themes/*.css` (studio, keycap, tapedeck, score, chalk) | Kept as they are. Theory Lab's design tokens are not needed: the keycap theme already carries the Theory Lab look. Storage keys stay `listeningmap.*`, never `theorylab.*`. |
| Shell | Theory Lab's `client/listen/shell.html` | Merge with this repo's shell: Theory Lab's buttons (Hand in, Publish, Maps, assignment card, comments, tap beats) plus this repo's Settings items (Theme, Light/Dark/System). Back link goes to the course start screen, not Theory Lab. |
| Course connection | Theory Lab's `client/listen/course.js` | Kept. Grading's back link and wording change from "Theory Lab" to this tool. Adds the new instructor screens (section 5). |
| Web links (YouTube, Spotify, SoundCloud, audio URLs), waveform | Theory Lab's `client/listen/links.js` | Copied as is. |
| Uploads | Theory Lab's `client/listen/uploads.js`, `api/files.ts` | Not brought in (decision 7). Recordings come from the student's own audio file or a web link. Remove upload controls and the `fileId` source path from the client. Uploads will be designed later across all of Chris's tools. |
| Harmony (tap beats, chords, melody) | Theory Lab's `client/listen/harmony.js` | Copied. It calls `Theory.KEYS`, `Theory.pn` and `Theory.harmonyLine` from Theory Lab's engine. Those functions and the helpers they need are extracted once into `src/client/harmony-engine.js`, owned by this repo from then on, with unit tests. The rest of the 5,000-line engine is not copied. |
| Server rules | Theory Lab's `app/plan/listening.ts` | Copied to `src/app/rules.ts` with `windowState` (from `plan/policy.ts`) added. Tests from `test/listening.test.ts`. |
| Server handlers | Theory Lab's `app/api/listening.ts`, `listen-page.ts`, `nrps.ts` | Rewritten against this tool's own context (section 4). Theory Lab's assignment system (`asgById`, `courseAsgs`, `planHasActivity`, `planResend`, `requireOpenCourse`, `audit`) is replaced by small local versions. |
| Tests | Theory Lab's `test/listen.mjs` (server, e2e) and `test/listen-ui.mjs` (browser), this repo's `tests/ui/run.mjs` | Ported to this tool's API and launch. The theme screenshots from `tests/ui/run.mjs` are kept. |
| LTI: login, launch, keys, deep linking, grades queue, member names, fake Moodle | `course-tool-lti` | Used, not copied. |
| Apps Script build | `src/server/`, `scripts/build.mjs`, `scripts/deploy.mjs`, `src/client/preview-mock.js`, `docs/DEPLOY.md`, `tests/*.test.js`, `courses/*.json`, `dist/` | Deleted (decision 1), after tagging `apps-script-final`. The settings in `courses/theory-example.json` and `musictech-example.json` become the two presets in `src/app/presets.ts`. |
| Direct sign-in | Theory Lab's `app/admin.ts` (40 lines) and `course-tool-lti/access` | Copied and adapted: `/admin` lists Listening Map courses and opens a course's console as instructor. |

## 3. Files

```
package.json            name listening-map; scripts below; deps course-tool-lti#v0.1.0, hono, jose
wrangler.jsonc          listening-map-test (default) and env.production listening-map; dev port 5140; D1 placeholders
.dev.vars.example       DEV_PLATFORMS for the fake Moodle on 5141, DEV_LOGIN=1 (copied to .dev.vars, gitignored)
migrations/
  0001_lti.sql          course-tool-lti schema.sql, copied as is
  0002_listening.sql    the tables in section 4
scripts/
  gen.mjs               bundles src/client into src/gen (shell with styles and themes inlined, one script, its hash)
  ensure-d1.mjs         CI only: find or create the D1 database, write its id into wrangler.jsonc
src/
  index.ts              Hono app: mountGateway, pages, API, files
  platforms.ts          definePlatforms({ name: "Listening Map", registered: [the test registration once made] }), tokenFor
  app/
    db.ts               small D1 helpers (one, all, run, json)
    auth.ts             app sessions (12 hours), context for each request, requireTeacher
    launch.ts           launch: course, enrollment, activity, grade target, session, redirect
    picker.ts           deep linking items and page
    names.ts            names from Nexus for the request, never stored
    grades.ts           gradeQueue from the package, keyed "asg:<id>"
    rules.ts            map, comment, grade and settings rules (pure, unit tested)
    api.ts              POST /api/<fn>, the handler table
    listening.ts        maps, hand in, class maps, comments, publish, grading
    activities.ts       assignment setup (with copy from another course), course settings, feedback
    console.ts          the instructor console (section 5)
    presets.ts          Music theory and Music technology settings presets
    admin.ts            /admin, direct sign-in behind Cloudflare Access (off until its three variables are set)
    pages.ts            /c/<course> page, /static/<hash>/app.js
  client/
    shell.html, styles.css, looks.js, themes/*.css
    app.js, course.js, console.js, links.js, harmony.js, harmony-engine.js
test/
  rules.test.ts         vitest: rules.ts and harmony-engine.js
  e2e.mjs               wrangler dev plus the package's fake Moodle: launch, save, hand in, class maps, grading, grades to the fake gradebook, refusals
  ui.mjs                Playwright: the editor, the themes, and the course screens against a stand-in server
.github/
  actions/shared-package/action.yml   same as Theory Lab's
  workflows/test.yml                  pull requests: typecheck, unit, e2e
  workflows/deploy-test.yml           main: tests, D1 migrations, deploy listening-map-test
  workflows/deploy-live.yml           by hand only, from main, confirm "deploy": listening-map
docs/
  LTI-PLAN.md           this file
  NEXUS-SETUP.md        registration steps for the test copy (written after the build)
  THEMES.md             kept
README.md               rewritten for the course tool, with the Environments section
```

`npm run dev` is `course-tool-dev --name "Listening Map" --tool 5140 --moodle 5141`, with `predev` running `gen.mjs`. Other scripts: `test`, `e2e`, `test:ui`, `typecheck`, `deploy`.

The Worker lives at the repo root (no `cloudflare/` folder), because Listening Map has no other build once Apps Script is gone.

## 4. Data model

One Nexus course is one Listening Map course. One Nexus activity (resource link) is either an assignment or a maps activity.

| Table | Columns | Notes |
|---|---|---|
| package tables | `tool_keys`, `oidc_state`, `sessions`, `launch_log`, `users`, `kv`, `grade_queue` | From `schema.sql`. `kv` also keeps `nrps` (the member list address) per course. |
| `courses` | `id` (C-hex), `iss`, `context_id`, `title`, `settings` (JSON), `archived`, `created_at` | Made on the first launch from a Nexus course, any role. `UNIQUE (iss, context_id)`. Title from Nexus, editable. |
| `enrollments` | `course_id`, `user_id`, `role`, `first_seen`, `last_seen` | Who has opened the tool here. Used for the work list and for who gets a grade. No names. |
| `activities` | `id` (A-hex), `course_id`, `link_id`, `kind` (`assignment` or `maps`), `title`, `settings` (JSON), `archived`, `created_at`, `updated_at` | `UNIQUE (course_id, link_id)`. Settings for an assignment: intro, opens, closes, grading (points or complete), points, class map (none, each, published), recording link. Same fields Theory Lab uses. |
| `listening_maps` | same as Theory Lab's | `assignment_id` is an `activities.id`. |
| `listening_comments` | same as Theory Lab's | |
| `feedback` | `id`, `course_id`, `user_id`, `kind`, `text`, `page`, `status`, `created_at` | "Question or problem?" messages, shown to the instructor. |
| `audit` | `id`, `course_id`, `user_id`, `at`, `action`, `detail` | Grades given, class maps published, others' comments or recordings deleted. |

Course settings replace the per-course files: today each offering is a file in `courses/` (`theory-fa26.json`, `amu140-fa26.json`) that is built into its own Apps Script project. In the new tool there are no per-course files in the repo. Each Nexus course gets its settings the first time it opens the tool, starting from a preset, and the instructor changes them on the console's Settings tab.

Course settings (JSON in `courses.settings`): `theme`, `themes`, `vocab`, `markerChips`, `levelNames`, `example`, `welcome`. Two presets: Music theory (from `theory-example.json`) and Music technology (from `musictech-example.json`).

Names and emails are never stored. Names come from Nexus (NRPS) per request, as in Theory Lab.

## 5. Launch and screens

Launch:
1. The package verifies the launch.
2. Find or make the course and the enrollment. Note the member list address.
3. Find the activity by resource link. If the launch has a line item, record it as the grade target `asg:<id>` (package `noteTarget`).
4. Make a session and redirect to `/c/<course>#lm=<sid>&r=<route>`. The route is `a/<id>` for an assignment, `/` for a maps activity.
5. A new activity (not yet set up): the instructor gets the setup form; a student gets "Your instructor hasn't set up this activity yet."

Deep linking ("Select content" in Nexus) offers two items: "Listening assignment" (graded, makes a gradebook column) and "Listening maps" (ungraded). Each carries `custom kind=...`, so setup skips the kind question.

Screens, with what is new marked:
- Start screen: start a map, examples, my maps, assignments (from Theory Lab).
- Editor, hand in, class maps, comments, publish, grading (from Theory Lab).
- New: assignment setup and edit (instructor), on the first instructor launch of a new activity and from the console. "Start from an assignment in another course you teach" copies its settings (intro, dates moved to blank, grading, class map, recording link) and, if it had a published class map, a copy of that map.
- New: the instructor console at `/c/<course>/console` (also linked from the start screen and the editor's header), for the course as a whole:
  - Assignments: every assignment with its dates, handed in, graded, waiting to grade, and grades waiting to reach Nexus (with Retry). Includes assignments whose Nexus activity hasn't been launched yet in this course copy.
  - Students: one row per student (names from Nexus), one column per assignment, each cell a status that opens the work to grade. Students in Nexus who haven't opened the tool are listed too.
  - Grading queue: everything handed in and not yet graded, oldest first, across assignments.
  - Settings: the course settings above, with the two presets.
  - Feedback: "Question or problem?" messages, newest first, with a done mark. Kept simple (decision 5).
- Direct sign-in at `/admin` (behind Cloudflare Access) lists courses and opens a console without going through Nexus.
- Settings menu: import, export, examples, theme, light/dark, keyboard shortcuts, question or problem.

## 6. Grades

`gradeQueue` from the package. The grade key is `asg:<activity id>`. Points send `score` of `points`; complete or incomplete sends 1 or 0 of 1. A grade that Nexus doesn't take waits and is retried on the next grade or from the work list. The work list shows anything waiting. The overall comment goes to Nexus (first 1,000 characters).

## 7. Deploying

Same as Theory Lab:
- Repo secrets: `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`, `COURSE_TOOL_LTI_KEY` (the same private key Theory Lab uses; the public half is already the deploy key on `course-tool-lti`).
- `deploy-test.yml`: on push to `main`, runs typecheck, unit tests and e2e, then `ensure-d1.mjs`, `wrangler d1 migrations apply listening-map-test --remote`, `wrangler deploy`.
- `deploy-live.yml`: by hand, from `main`, confirm box "deploy", GitHub environment `production`; database and Worker `listening-map`, `--env production`. Nexus ids for live are dashboard variables `NEXUS_CLIENT_ID` and `NEXUS_DEPLOYMENT_ID`, as in Theory Lab.
- Direct sign-in: `/admin` stays off until `ACCESS_TEAM_DOMAIN`, `ACCESS_AUD` and `ADMIN_EMAILS` are set in the Worker's dashboard variables. Turning it on for the test copy is one Cloudflare Access application on `listening-map-test.union-music.workers.dev/admin`, set up the way Theory Lab's is; `docs/NEXUS-SETUP.md` gets the steps.
- Addresses: `https://listening-map-test.union-music.workers.dev`, `https://listening-map.union-music.workers.dev`.

## 8. Conventions and launchpad

- Ports: 5140 Worker, 5141 fake Moodle. Update the Listening Map row in `PROJECT-CONVENTIONS.md` section 3 to say so.
- README Environments: setup course tool; local `npm run dev`, http://localhost:5140 (launch page http://localhost:5141); test the Worker address and Nexus course 28397 once registered; live none yet.
- `launchpad/projects.js`: same values, ports 5140 and 5141.

## 9. Order of work

1. Tag the last Apps Script commit `apps-script-final` (that is `60b038f` unless something lands first), then delete the Apps Script build.
2. Worker skeleton: package.json, wrangler.jsonc, migrations, index.ts, platforms, launch, sessions. Check: `npm run dev`, both launch buttons open the tool.
3. Rules and harmony engine with unit tests.
4. Server handlers. Check: e2e passes.
5. Client merge (themes kept, Theory Lab features in, uploads out), then assignment setup and the console. Check: `npm run test:ui`, and click through locally as instructor and student.
6. Direct sign-in (`/admin`). Last, so it can be dropped if earlier steps run long. About two to three hours.
7. Workflows, README, NEXUS-SETUP.md, launchpad.
8. Commit locally. Do not push (pushing `main` deploys the test Worker).

Estimate: two days of build time, most of it in steps 4 and 5.

## 10. Decisions (Chris, 2026-12-18)

1. Apps Script build: delete it. The tag `apps-script-final` keeps it in git.
2. One Nexus activity is one assignment, plus an ungraded maps activity, with an instructor console for the course as a whole.
3. Course settings live in the tool, edited by the instructor, starting from a preset. No per-course files.
4. Assignment setup offers "start from an assignment in another course you teach".
5. Keep "Question or problem?" and its list as they are. Chris will revise it later; not a focus now.
6. Direct sign-in through Cloudflare Access: build it, since it is small (the shared package does the check; Theory Lab's page is 40 lines). It is the last build step and can be dropped if time runs short.
7. Uploads: not in this phase. Chris is weighing one upload approach across all his tools (Nexus assignments, Google Drive folders, or Cloudflare storage).
