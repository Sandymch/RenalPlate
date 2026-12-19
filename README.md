# RenalPlate

This template should help get you started developing with Vue 3 in Vite.

## Personal Dietary Needs reminders in Food Review

This feature is separate from the four general food reminders. It uses the current session's saved allergy entries and foods to avoid, or the Demo profile in Demo mode. Restrictions and food preferences never create allergy entries. The check is local to the draft. It adds no fields to saved meals and does not block saving when unavailable.

The matcher uses the displayed name, structured ingredients and declared allergens for unchanged Explore foods, a limited bilingual vocabulary and unambiguous exact TFDA catalogue names and aliases. It ignores search suggestions, possible AI ingredients and alternative candidates. Unconfirmed AI names produce possible matches only. Renaming or removing a food invalidates its earlier matches. Reopened meals have only the saved names available. No result establishes absence of allergens.

## Nutrition reference and goal comparison

The preview and save paths must agree on the formula version. The backend recalculates from the saved profile. Historical goals retain their original values and weight basis.

- [KDOQI 2020, statement 3.1.1, PDF p. 43](https://healthykidneyinc.com/wp-content/uploads/2021/05/PIIS0272638620307265-1.pdf#page=43) gives 25-35 kcal/kg/day for metabolically stable adults. Weight selection and energy needs require individual assessment.
- [KDIGO 2024, recommendation 3.3.1.1, S157](https://kdigo.org/wp-content/uploads/2026/05/KDIGO-2024-CKD-Guideline-Summary-Recommendations-and-Practice-Points.pdf#page=10) gives 0.8 g/kg/day for adults with CKD G3-G5. The app leaves G1-G2 protein unset.
- For new calculated goals, `renalplate-reference-v1.3` uses W (kg) = 22 x height (m) squared. BMI 22 is a RenalPlate simplification. Neither cited recommendation mandates this weight basis. Use unrounded W for both 25W-35W kcal/day and 0.8W g/day. For example, 160 cm gives W = 56.32 kg, 1408-1971.2 kcal/day and, for G3a-G5, 45.056 g/day.
- BMI still uses measured kg divided by height in metres squared. Measured weight and its date remain required in the profile. The derived weight has basis `bmi-22` and no measurement date. The age threshold of 18, reported stage and questionnaire gates remain unchanged. The questionnaire does not establish metabolic stability.
- Saved v1.2 goals retain their measured-weight basis and original amounts. Care team and custom goals use supplied values. Changing versions does not migrate goals.
- Keep daily protein in grams. Total protein alone cannot identify food-group exchanges.
- Round the total and each goal endpoint separately to whole kcal or tenths of a gram. Subtract the displayed target or upper endpoint from the displayed total for an excess. A displayed tie produces no excess. Missing items stay unknown.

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

### Explore saved items

Each Firebase account has five slots in `users/{uid}/settings/savedExploreItems`.
The document contains newest-first unique `itemIds` and a server `updatedAt`.
A transaction adds or removes one ID. Rules enforce the limit, ownership and
single-item changes. Unavailable items still use a slot until removed.
Only IDs are saved, including sample IDs when the catalog offers them.

For local cloud testing set `VITE_AUTH_MODE=firebase`, `VITE_FIREBASE_EMULATORS=local`
and `VITE_EXPLORE_SAVED_MODE=firestore`. Run the following from the repository root.

```sh
firebase emulators:exec --only firestore --config firebase.emulator.json --project demo-renalplate "node --test tests/firestore-explore-saved.rules.test.js"
```

The release defaults to Firestore. Demo and local mode keep separate browser
lists. No existing favorites are uploaded or trimmed. If more than five were
saved locally, remove items until fewer than five remain before adding another.

Before enabling the release, compare the live Rules with the previous revision
and deploy `firebase deploy --only firestore:rules --project renalplate-ff553`.
Verify the Rules before deploying Hosting. To roll back, restore the previous
Hosting version first, then restore the previous Rules if required. Keep the
saved documents. Older clients show the browser's previous local list.

### Publish the frontend to Firebase Hosting

Use a Firebase CLI account that can deploy Hosting in `renalplate-ff553`.
Firebase Hosting is the primary production site. Both production build commands
validate the public settings in `.env.production`. Platform variables and
`.env.local` cannot override them. Never put private credentials in this file.
Development still uses local settings. Keep `vite-plugins/public-production.txt`
in sync with `.env.production`. Deployxa may omit dotfiles, so the build validates
this public copy too and rejects any mismatch when both files are present.
Build from the reviewed source commit, then deploy:

```powershell
npm ci
node scripts/build_frontend_release.mjs --firebase-hosting
firebase deploy --only hosting --project renalplate-ff553
```

Hosting uploads `dist` and serves Vue routes via `index.html`. Verify the
HTTPS URL, direct navigation to `/meal-records`, sign-in and camera access.
Check that the Hosting origin is allowed by FastAPI CORS and its hostname is
authorized by Firebase Authentication before testing live recognition.

### Publish the frontend to Deployxa

The secondary Vue site tracks `main` with `npm run build` and output directory
`dist`. Verify the source commit in Deployxa and test sign-in after deployment.

For the optional Docker snapshot on `deploy/frontend`, the build includes
`.env.production` and serves compiled assets on port 3000 by default.

Commit frontend changes on your development branch, then run:

```powershell
python scripts/publish_frontend.py
python scripts/publish_frontend.py --push
```

The first command previews the source commit and release branch. The second
creates a frontend-only release commit on the remote branch and triggers the
linked deployment. Use `--source <commit-or-branch>` to select another
committed snapshot. The release keeps the TFDA JSON used by the frontend,
and records the source commit at `/release.json`. It does not include
`.env.local`, infrastructure state, or the backend Dockerfile. If a change
introduces new TFDA items or units, release the matching backend first.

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

### TFDA nutrition lookup

Authenticated `POST /foods/tfda/nutrition` accepts `foodId` (TFDA integration ID),
`version` (the catalog's `source.version`), positive numeric `quantity`, and
`unit` (`g` or a documented portion unit for that item). Grams are edible weight. The response includes
per-100 g values, scaled values, nutrient statuses, and source provenance.

The server loads a local `foods.json` snapshot from the optional
`TFDA_FOOD_CATALOG` process environment variable. Only individually reviewed
entries with `approved: true` can return calculated values. The import
script preserves raw `每單位重` observations for review without inferring unit
names. A catalog `portions` entry specifies the unit code, edible `grams`
per unit, a label, and source evidence with a URL. An `ml` entry uses grams
per millilitre for the specific food in its sampled state.
Missing nutrition stays `null`. Nutrition or metadata conflicts return
`409 FOOD_DATA_CONFLICT`. Restart the backend after replacing the configured
snapshot. With no catalog configured, the lookup returns 404.

The backend container includes the versioned TFDA integration catalog and
sets `TFDA_FOOD_CATALOG=/app/data/tfda_first_batch.json`. For a local backend
outside Docker, set that variable to the absolute path of the same file.
The Food Log picker uses `VITE_TFDA_FOOD_LOG=true` and the backend URL.
The catalog includes source row references and sample
conditions. Each visible item uses one representative source record; related
samples are recorded internally. A previously supported API item can retain its
original values without appearing as a duplicate in search. Visible labels are
English, with Chinese and English aliases. General terms and related sample
names prompt for confirmation. Food Log matches typed or confirmed AI food names in the original
row. When a match needs confirmation, the row offers catalog candidates.
Documented units and edible grams use the lookup API to fill editable
nutrition values. Food Log records keep the entered amount and nutrition
values at their original nutrition precision, including manual overrides.
The TFDA ID and source digest are part of the catalog and lookup API.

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


## Meal photo recognition

`VITE_RECOGNITION_MODE=sample|live` defaults to `sample` independently of other
data modes. Demo always uses sample. Live requires `VITE_AUTH_MODE=firebase`
and an HTTP(S) `VITE_API_BASE_URL`. The browser sends one multipart file named
`photo` per authenticated `POST /recognize`. It uses a generic filename and
does not send images with meal saves.

FastAPI validates Firebase Auth before reading multipart data. It accepts a
single JPEG, PNG, or WebP still image that decodes successfully, with at most
10 MiB per file, 11 MiB for the entire request and 20 million pixels. FastAPI
parses the bounded upload in memory. The model service's multipart parser can
temporarily spool larger uploads. The service closes the form, its upload and
any spool before inference starts. Neither app writes photos to Firestore,
Storage or permanent files. Live browser previews are scoped to the active
draft, including when Food Records uses mock storage.

Success is `{ data: { items }, meta: { model, inferenceSeconds } }`. Each of
the 1?30 items includes a name, alternative food candidates, a portion
description, an optional positive estimated-grams range, uncertainty details
and `photoIndex: 0`. The browser links it to its own photo. Servings and
nutrition remain user-entered. Before review, live drafts must contain no more
than 10 foods and food names must fit the existing 80-character limit.

Errors use `{ error: { code, message, fieldErrors } }`. A Firebase sign-in
problem returns 401. Upload or pixel limits return 413, unsupported formats
415, unreadable or unsuitable images 422, invalid upstream responses 502,
unavailable or busy upstreams 503, and upstream timeouts 504. Upstream credentials
and error bodies are kept on the server. Each request has a 512 KiB upstream
response cap. There are no automatic retries of the model POST.

### Server configuration

| Setting | Behavior |
| --- | --- |
| `MODEL_SERVICE_AUTH_MODE` | Defaults to `disabled`. Use `iam` for the Cloud Run interface or explicitly select `loopback` for a local test double. |
| `MODEL_SERVICE_URL` | HTTPS model origin for IAM. Local unauthenticated mode requires an explicit HTTP origin and port on literal `127.0.0.1` or `[::1]`. |
| `MODEL_SERVICE_AUDIENCE` | Required HTTPS audience origin in IAM mode. Use the exact audience configured for the model service, ordinarily its Cloud Run service origin. |
| `MODEL_SERVICE_TIMEOUT_SECONDS` | Defaults to 150 seconds for token acquisition, upstream upload, queue/processing and response read in total. |
| `MODEL_SERVICE_CONNECT_SECONDS` | Independent upstream connect budget. Defaults to 5 seconds. |
| `VITE_RECOGNITION_TIMEOUT_MS` | Browser per-photo total budget from token acquisition through response parsing. Defaults to 180,000 ms. |

For a future Cloud Run deployment, configure the model service to require
authentication. Grant Cloud Run invocation permission on that service to the
dedicated backend runtime service account. FastAPI obtains a short-lived ID
token from the runtime metadata identity endpoint using the configured audience.
Cloud Run checks the caller's invocation permission. Network ingress and private
routing are separate deployment decisions. The proxy uses its configured origin
and does not follow redirects.

The model runs one worker with one recognizer. It rejects extra requests
immediately with 503 while a photo is admitted. **Stop waiting** cancels browser
waiting and prevents further photos from starting. Already completed
suggestions remain in the current draft. Inference already running can
continue and retains the admission lock until the worker finishes. A live
timeout also pauses the remaining photos, which the user can retry individually. Production
IAM, network routing, GPU performance and cold start times require deployment
verification.

### No-GPU local acceptance

Use the backend Python environment and its installed requirements. Start Auth
Emulator for the local demo project. Start the labelled CPU fixture:

```powershell
firebase emulators:start --only auth --config firebase.emulator.json --project demo-renalplate
```

In a second terminal:

```powershell
python -m uvicorn recognition_fixture:app --app-dir model-service/tests --host 127.0.0.1 --port 8080
```

In a third terminal:

```powershell
$env:RENALPLATE_FIREBASE_EMULATORS = 'local'
$env:MODEL_SERVICE_AUTH_MODE = 'loopback'
$env:MODEL_SERVICE_URL = 'http://127.0.0.1:8080'
$env:GOAL_CORS_ORIGINS = 'http://localhost:5173,http://127.0.0.1:5173'
python -m uvicorn main:app --app-dir backend --host 127.0.0.1 --port 8000
```

In a fourth terminal, enable live recognition and keep other features in their
default modes. Vite below skips all env files.

```powershell
$env:VITE_AUTH_MODE = 'firebase'
$env:VITE_FIREBASE_EMULATORS = 'local'
$env:VITE_RECOGNITION_MODE = 'live'
$env:VITE_API_BASE_URL = 'http://127.0.0.1:8000'
node --input-type=module -e "import { createServer } from 'vite'; const server = await createServer({ envDir: false, server: { host: '127.0.0.1', port: 5173, strictPort: true } }); await server.listen(); server.printUrls()"
```

Create a disposable local account, add a valid photo and select **Analyse
photos**. Confirm that **Fixture rice** appears with a grams range and empty
amount and nutrition fields. Complete the meal and check that the saved record
has no photo preview. Demo should still show the sample flow. To verify the
same local round trip automatically:

```powershell
$env:RECOGNITION_EMULATOR_E2E = '1'
node --test --test-isolation=none tests/recognitionEmulator.test.js
python -B -m unittest discover -s model-service/tests
```

The fixture identifies itself as `cpu-recognition-test-double` and returns
fixed test data. It loads neither Qwen nor model weights.
