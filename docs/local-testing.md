# Local development and Firebase Emulators

[Back to RenalPlate](../README.md)

Run commands from the repository root. For the full stack, install the Firebase CLI, Java for the Firestore Emulator, and the [backend dependencies](../backend/requirements.txt) in a Python virtual environment. The backend container uses Python 3.13. Use disposable Emulator accounts. Keep each configuration in a separate terminal session.

## Local settings

The app starts without any settings as the local prototype: data stays in your browser and
there is no sign-in. For sign-in or the backend, copy the template with the command below and fill in the values.

```sh
cp .env.example .env.local
```

`.env.local` is ignored by git. Keep local settings and credentials out of Git. Restart `npm run dev` after changing it.

## Explore saved items

Each Firebase account has five slots in `users/{uid}/settings/savedExploreItems`.
The document contains newest-first unique `itemIds` and a server `updatedAt`.
A transaction adds or removes one ID. Rules enforce the limit, ownership and
single-item changes. Unavailable items still use a slot until removed.
Only IDs are saved, including sample IDs when the catalog offers them.

For local cloud testing set `VITE_AUTH_MODE=firebase`, `VITE_FIREBASE_EMULATORS=local`
and `VITE_EXPLORE_SAVED_MODE=firestore`. For browser testing, start Auth and Firestore as described below and run `npm run dev`. For the isolated Rules test, stop any Firestore Emulator already using port 8085.

```sh
firebase emulators:exec --only firestore --config firebase.emulator.json --project demo-renalplate "node --test tests/firestore-explore-saved.rules.test.js"
```

The release defaults to Firestore. Demo and local mode keep separate browser
lists. No existing favorites are uploaded or trimmed. If more than five were
saved locally, remove items until fewer than five remain before adding another.

## Goal Plans on local emulators

During development, Goal Plans default to mock. For a local-only browser session, start the emulators with
`firebase emulators:start --config firebase.emulator.json --project demo-renalplate`.
Auth uses port 9099 and Firestore uses 8085. Run FastAPI on port 8000 with
`RENALPLATE_FIREBASE_EMULATORS=local` and `GOAL_CORS_ORIGINS=http://localhost:5173,http://127.0.0.1:5173`
set in the backend process. From the repository root, run
`python -m uvicorn main:app --app-dir backend --host 127.0.0.1 --port 8000`
from an environment with the backend requirements installed. Emulator mode uses the demo project
and skips backend dotenv loading.

Set the following variables only in the local frontend process.

- `VITE_FIREBASE_EMULATORS=local`
- `VITE_AUTH_MODE=firebase`
- `VITE_PROFILE_MODE=firestore`
- `VITE_GOAL_PLAN_MODE=firestore`
- `VITE_API_BASE_URL=http://127.0.0.1:8000`
- `VITE_API_MODE=mock` for other prototype features. Food Records and Dietary Needs have independent storage modes.

Start the frontend with `npm run dev`. See [TFDA nutrition lookup](nutrition.md#tfda-nutrition-lookup) for optional food data.

### Goal confirmation contract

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

## Dietary Needs on local emulators

In development, Dietary Needs defaults to `mock`. Personal mock and Demo use separate browser stores.
In Firestore mode, the browser reads `users/{uid}/settings/dietaryNeeds` directly.
FastAPI authenticates and validates saves at `PUT /dietary-needs`, then writes that
same document. Firestore Rules give its owner read access and prohibit client
writes and collection listing. Existing browser answers stay in the browser.
Clearing local data leaves account data intact.

### Run locally

Start the Auth and Firestore Emulators together.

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

Start Vite in a third terminal with these process-local settings.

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
Choose **I'm not sure**, save, and open Nutrition review to see that answer reported.
In two tabs with the same account, start editing before saving either tab.
After saving in the first tab, save in the second. Load the latest saved
version and review it alongside the retained draft. In Demo, fictional
Dietary Needs remain available with the Firestore setting enabled.

With all three local services running, run the integration test with real
Emulator authentication, FastAPI, and the working-tree Rules.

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

## Photo recognition

See the [CPU fixture instructions](meal-recognition.md#no-gpu-local-acceptance) for an end-to-end test without GPU access.
