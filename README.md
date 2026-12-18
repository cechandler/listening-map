# Listening Map

Listening Map is an LTI 1.3 course tool for Nexus. Students mark sections, instruments, beats, chords and melody on a recording. Maps save to their account in the course. A hand-in freezes the version classmates and instructors see until the student hands in again.

## Environments
- Setup: course tool
- Local: npm run dev, http://localhost:5140 (launch page http://localhost:5141)
- Test: https://listening-map-test.union-music.workers.dev and [Nexus course 28397](https://nexus.union.edu/course/view.php?id=28397) once deployed and registered
- Live: none yet

## Run locally

Use Node 24 and GitHub access to the private `cechandler/course-tool-lti` repository. From this directory run

```sh
npm ci
cp .dev.vars.example .dev.vars
npm run dev
```

The dev command builds the editor, applies local D1 migrations and starts both services. Keep the fake platform and dev flags in the ignored `.dev.vars` file only.

Open the [launch page](http://localhost:5141) as instructor, set up the activity, then launch as student with the same custom parameters. Use `kind=maps` for an ungraded start screen or `kind=assignment` for a graded activity. Add a second line such as `example=2` to try a different activity. The launch page also shows received scores.

## Teach with Listening Map

In Nexus use **Select content** for each activity. Open each assignment as instructor to choose instructions, dates, a recording link, grading and sharing. You can start from another course you teach. Dates reset and a published map comes across without student work or comments.

Choose **Instructor console** for the assignment list, roster, grading queue, settings and feedback. New courses start with Music theory. Music technology and individual settings are available under Settings. Students can choose an allowed [theme](docs/THEMES.md) and color mode on their device.

Local recordings stay on the listener's device and must be selected again after reopening a map. To share a recording use a YouTube, Spotify, SoundCloud or direct HTTPS audio link. Import and export use Listening Map JSON files. The previous Apps Script build is preserved at the Git tag `apps-script-final`.

## Checks

- `npm run typecheck` builds the client bundle and checks the Worker.
- `npm test` checks map rules and harmony.
- `npm run e2e` runs Wrangler and fake Moodle on 5142 and 5143 with temporary D1 storage.
- `npx playwright install chromium` installs the browser for `npm run test:ui`. The UI suite writes theme screenshots to `dist/listen-screens/`.
- With the dev servers running, `node test/local.mjs` clicks through both roles and creates a sample assignment in the local course.

## Deployment

See [Nexus and Cloudflare setup](docs/NEXUS-SETUP.md). Pull requests run checks. Pushing to `main` deploys the test Worker after checks and migrations. The live workflow requires a manual run on `main`, the confirmation `deploy` and the GitHub environment `production`. Its Worker and D1 database are both named `listening-map`. Configure its separate Nexus registration with dashboard variables `NEXUS_CLIENT_ID` and `NEXUS_DEPLOYMENT_ID`.

The [approved plan](docs/LTI-PLAN.md) records the scope and decisions. This repo owns the editor, harmony engine and course logic. The pinned shared package handles LTI, Access verification, membership and grade delivery.
