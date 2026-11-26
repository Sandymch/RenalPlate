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
- `VITE_API_MODE=mock` to retain browser storage for food records and dietary needs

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
