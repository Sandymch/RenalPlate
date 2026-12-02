# RenalPlate

This template should help get you started developing with Vue 3 in Vite.

## Recommended IDE Setup

[VS Code](https://code.visualstudio.com/) + [Vue (Official)](https://marketplace.visualstudio.com/items?itemName=Vue.volar) (and disable Vetur).

## Recommended Browser Setup

- Chromium-based browsers (Chrome, Edge, Brave, etc.):
  - [Vue.js devtools](https://chromewebstore.google.com/detail/vuejs-devtools/nhdogjmejiglipccpnnnanhbledajbpd)
  - [Turn on Custom Object Formatter in Chrome DevTools](http://bit.ly/object-formatters)
- Firefox:
  - [Vue.js devtools](https://addons.mozilla.org/en-US/firefox/addon/vue-js-devtools/)
  - [Turn on Custom Object Formatter in Firefox DevTools](https://fxdx.dev/firefox-devtools-custom-object-formatters/)

## Customize configuration

See [Vite Configuration Reference](https://vite.dev/config/).

## Project Setup

```sh
npm install
```

### Local settings (optional)

The app starts without any settings as the local prototype: data stays in your browser and
there is no sign-in. For sign-in or the backend, copy the template and fill in the values:

```sh
cp .env.example .env.local
```

`.env.local` is ignored by git. Never commit real values. Restart `npm run dev` after changing it.

### Compile and Hot-Reload for Development

```sh
npm run dev
```

### Compile and Minify for Production

```sh
npm run build
```

### Lint with [ESLint](https://eslint.org/)

```sh
npm run lint
```

`npm run lint` also fixes files automatically. To only check, run `npx eslint .` and `npx oxlint`.

## Goal Plans on local emulators

Goal Plans default to mock. For a local-only browser session, start the emulators with
`firebase emulators:start --config firebase.emulator.json --project demo-renalplate`.
Auth uses port 9099 and Firestore uses 8085. Run FastAPI on port 8000 with
`RENALPLATE_FIREBASE_EMULATORS=local` and `GOAL_CORS_ORIGINS=http://localhost:5173,http://127.0.0.1:5173`
set in the backend process. From the repository root, run
`python -m uvicorn main:app --app-dir backend --host 127.0.0.1 --port 8000`
from an environment with the backend requirements installed. Emulator mode uses the demo project
and skips backend dotenv loading.

Set these only for the local frontend process:

- `VITE_FIREBASE_EMULATORS=local`
- `VITE_AUTH_MODE=firebase`
- `VITE_PROFILE_MODE=firestore`
- `VITE_GOAL_PLAN_MODE=firestore`
- `VITE_API_BASE_URL=http://127.0.0.1:8000`
- `VITE_API_MODE=mock` for other prototype features. Food Records and Dietary Needs have independent storage modes.

Ordinary goal reads and source writes use Firestore. The confirmation request is
`POST /goal-plans` with the Firebase Bearer credential. All requests carry `requestId`,
`sourceType`, `expectedActivePlanId` (explicitly null when unset), and `timeZone` (the
IANA identifier captured during Review). Calculated adds `rulesVersion` and
`expectedProfileVersion`. Care team adds `sourceRef.careTeamRecommendationId` and
`expectedSourceVersion`. Custom adds `expectedSourceVersion`.

The server derives the local calendar day from its clock in the supplied zone. The
request carries no client-provided date for today. Saved calendar dates remain
YYYY-MM-DD. Missing zones reject new confirmations with 422, and an unknown zone
also returns 422. Unavailable server time-zone data returns 503. The zone is included
in the request fingerprint. A legacy request without a zone can still replay a
matching previously committed result. Retries with an unknown outcome reuse the same
body only while the Review remains in memory. After an acknowledged save, refreshing
the list only reads Firestore. The current goal always comes from the Firestore pointer.

For a later approved Rules release, review `firestore.rules` and `firestore.indexes.json`,
test them locally, and publish both to the intended Firebase project. The care-team
query uses the composite index on recommendation date and creation time.

## Dietary Needs on local emulators

Dietary Needs defaults to `mock`. Personal mock and Demo use separate browser stores.
In Firestore mode, the browser reads `users/{uid}/settings/dietaryNeeds` directly.
FastAPI authenticates and validates saves at `PUT /dietary-needs`, then writes that
same document. Firestore Rules give its owner read access and prohibit client
writes and collection listing. Existing browser answers stay in the browser.
Clearing local data leaves account data intact.

### Run locally

Start the Auth and Firestore Emulators:

```powershell
firebase emulators:start --only auth,firestore --config firebase.emulator.json --project demo-renalplate
```

In a second terminal start FastAPI. Emulator mode skips backend dotenv loading.
Use the Python environment with the backend requirements installed.

```powershell
$env:RENALPLATE_FIREBASE_EMULATORS = 'local'
$env:GOAL_CORS_ORIGINS = 'http://localhost:5173,http://127.0.0.1:5173'
python -m uvicorn main:app --app-dir backend --host 127.0.0.1 --port 8000
```

In a third terminal set process-local values and start Vite with env file loading disabled:

```powershell
$env:VITE_FIREBASE_EMULATORS = 'local'
$env:VITE_AUTH_MODE = 'firebase'
$env:VITE_DIETARY_NEEDS_MODE = 'firestore'
$env:VITE_API_BASE_URL = 'http://127.0.0.1:8000'
$env:VITE_PROFILE_MODE = 'mock'
$env:VITE_GOAL_PLAN_MODE = 'mock'
$env:VITE_FOOD_RECORD_MODE = 'mock'
$env:VITE_API_MODE = 'mock'
node --input-type=module -e "import { createServer } from 'vite'; const server = await createServer({ envDir: false, server: { host: '127.0.0.1', port: 5173, strictPort: true } }); await server.listen(); server.printUrls()"
```

Register a disposable Emulator account and complete Welcome. In My Nutrition,
the new account shows **Not provided yet**. Save one avoided food, then reload
the page. The food should persist while the allergy answer stays unanswered.
Choose **I'm not sure**, save, and open Food Review to see that answer reported.
In two tabs with the same account, start editing before saving either tab.
After saving in the first tab, save in the second. Load the latest saved
version and review it alongside the retained draft. In Demo, fictional
Dietary Needs remain available with the Firestore setting enabled.

With all three local services running, run the integration test with real
Emulator authentication, FastAPI, and the working-tree Rules:

```powershell
$env:FIRESTORE_EMULATOR_HOST = '127.0.0.1:8085'
$env:DIETARY_EMULATOR_E2E = '1'
node --test --test-isolation=none tests/firestore-dietary.rules.test.js
```

### Save contract

The JSON body includes `requestId` (UUID), `expectedVersion`, `timeZone` (IANA),
`allergies`, `avoidFoods`, and `restrictions`. The server derives the UID from
the Firebase Bearer token and validates the complete payload. It uses its own
clock in the submitted zone to validate dates. The 128 KiB request size limit
bounds payload processing. The lists have no fixed per-list item limits.

A successful save returns `{ data, meta }`. The metadata includes `uid`,
`dietaryNeedsVersion`, `requestId` and `replayed`. A missing document reads as
version 0. A save creates version 1 or advances the current version by one.
Validation failures return 422 with `error.fieldErrors`, stale versions return
409, and oversize requests return 413.

The latest request ID and a fingerprint of the validated body are committed
alongside the settings. A retry with the same request returns the previously
committed result while it remains the latest save. If a later save has
superseded it, the original expected version prevents another write and the
client must review the current document. The browser keeps retries in the
current editing session. When the save is confirmed and the refresh fails, it
shows the acknowledged data and offers a read-only refresh.

Document timestamps are server-owned Firestore timestamps. The adapter
exposes the update time as ISO text. Restriction row times are ISO text from the
backend clock because Firestore timestamp transforms are unavailable inside
arrays. In legacy mock data an unversioned `unknown` could mean an untouched
form or a deliberate uncertainty answer. Reads display this ambiguous value as
unanswered and leave the original browser data intact.
