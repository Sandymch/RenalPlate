# RenalPlate

RenalPlate is a mobile-friendly web app for people with chronic kidney disease (CKD). It helps users record meals, compare their daily energy and protein intake with their goals, and prepare questions for their care team.

[Try RenalPlate on Deployxa](https://renalplate.deployxa.online/)

**Try it without an account.** Select **Try the demo** to explore Sam’s fictional profile. Demo uses a saved recognition result, so uploading a different photo will not change the suggestions. Sign in to analyse your own meal photos.

## How it started

While working in CKD case management in Taiwan, I built a spreadsheet to turn nutrition guidance into calorie estimates and protein portions I could discuss with patients. I wanted to take that conversation beyond the appointment. Sitting down with a meal, how could someone tell where it fits into their day?

That question became RenalPlate. One of the hardest parts was deciding what a photo could tell us. A photo of a bento might show a full bowl of rice, but it cannot tell us that someone shared the rice or left half of it. That is why users review each food and decide how much to record.

## How a meal becomes a record

1. **Start a meal.** Enter foods manually, take a photo or choose one from your device.
2. **Review foods and portions.** AI suggests food names and rough portions, sometimes with an estimated weight range. Separate dishes the model grouped together, add missing sides and adjust amounts for leftovers or second helpings.
3. **Check the nutrition values.** For a supported food and unit, RenalPlate calculates calories and protein from Taiwan Food and Drug Administration (TFDA) food composition data. You can enter or correct values manually.
4. **Review the meal.** Nutrition review shows the meal alongside the day’s recorded intake. It flags incomplete totals and displays relevant reminders before you save.
5. **Save and revisit.** Reopen a meal to review or edit the record. Signed-in users can access saved meals across devices.

**Missing values stay unknown.** If the rice has a recorded protein value but the side dish does not, the app marks the protein total as partial. It does not count the side dish as having zero protein.

## Goals, reminders and learning

- **Goals** — Choose a Calculated Reference, a Care Team Recommendation or Your Own Goal. The [calculation notes](docs/nutrition.md) explain the clinical references, weight assumptions and rounding.
- **Dietary Needs** — Four general food reminders are separate from personalised checks for recorded allergies and foods to avoid. The checks use explicit rules, food names and available ingredient information.
- **Learning** — Read articles and illustrated comics about nutrition concepts and follow links to sources.
- **Explore** — Browse food and recipe items. Each account can save up to five favourites. Demo and local lists have the same limit.

> **Food safety**
>
> A photo can miss a sauce, misidentify a food or hide an ingredient. The absence of a reminder does not establish that a food is safe. RenalPlate supports education and self-monitoring. Discuss individual nutrition targets and dietary decisions with your care team.

## How it works

```mermaid
flowchart LR
    U[User] -->|Photo or manual entry| A[Vue 3 web app]
    A <-->|Sign in| F[Firebase Authentication]
    A -->|Photo and ID token| B[FastAPI on Cloud Run]
    B -->|Photo| M[Qwen3-VL-4B-Instruct]
    M -->|Food and portion suggestions| B
    B -->|Suggestions| A
    A -->|Confirmed food and quantity| T[TFDA lookup in FastAPI]
    T -->|Nutrition values| A
    A <-->|Saved meals and favourites| D[Cloud Firestore]
```

Vue 3 and Vite power the frontend. FastAPI verifies the Firebase ID token before forwarding a photo to a separate, self-hosted model service on an NVIDIA L4 GPU in Singapore. Both services run on Google Cloud Run. Food reminders and Dietary Needs matching run in the browser. The backend confirms goals.

### What the data can support

The [TFDA catalogue](backend/data/tfda_first_batch.json) contains 57 records marked for integration verification. This is a limited selection, and the flag does not establish clinical validation. A food name alone is insufficient for a calculation. The preparation state and unit must also match. For example, a bowl of cooked rice cannot be converted using the weight of raw rice. The app uses food-specific portion references and checks for clear raw-versus-cooked mismatches.

### Photos and privacy

| | Signed-in personal account | Demo |
|---|---|---|
| Photo analysis | Sent to the backend for temporary processing | Saved sample result, no live photo upload |
| Saved meal | Stored in Firestore without the photo | Stored in the browser and may include a thumbnail |
| Favourites and Dietary Needs | Saved to the account | Kept in separate browser storage |

In live mode, the model service can briefly use a temporary upload file. Stopping the browser request may leave an already-started inference running until it finishes. See [photo handling and cancellation](docs/meal-recognition.md).

## Run locally

Use Node.js `^22.18.0 || >=24.12.0` and npm. From the repository root, run the following commands.

```sh
npm ci
npm run dev
```

Without local settings, the development server uses browser storage and sample recognition. See [local development and Firebase Emulators](docs/local-testing.md) for account features and [the CPU test fixture](docs/meal-recognition.md#no-gpu-local-acceptance) to exercise the photo workflow without a GPU.

| Command | Purpose |
|---|---|
| `npm test` | Run the Node test suite. Emulator tests require the setup in the linked guides. |
| `npx eslint .` and `npx oxlint` | Check code without applying fixes. `npm run lint` applies fixes. |
| `npm run build` or `npm run build:release` | Build production assets in `dist` using the public settings for live services. |

**Production builds connect to real services.** Keep private credentials out of both public configuration files. See [release settings and deployment instructions](docs/deployment.md) before publishing.

## Technical guides

| Guide | Contents |
|---|---|
| [Nutrition, goals and reminders](docs/nutrition.md) | Guideline references, calculation assumptions, TFDA units and matching limits |
| [Local development and testing](docs/local-testing.md) | Firebase Emulators, Explore saves, goal confirmation and Dietary Needs |
| [Meal photo recognition](docs/meal-recognition.md) | Upload limits, model API, timeouts, privacy and no-GPU testing |
| [Frontend releases](docs/deployment.md) | Deployxa, Firestore Rules and rollback |
| [Model infrastructure](infra/model-service/README.md) | GPU configuration, service permissions and deployment details |

## What’s next

We want to expand the food catalogue and portion references, improve recognition of mixed meals and reduce the wait for a cold model instance. We also plan to test the app with people living with CKD and seek feedback from renal dietitians.

Longer-term ideas include an appointment calendar, a diary for care-team questions, meal comparisons and a way to review food logs alongside lab results during appointments.

## License

**All rights reserved.** The source code is provided for viewing and evaluation. See [LICENSE](LICENSE) for the terms covering original project materials. Third-party materials remain subject to their respective licenses and terms.

See [Third-party notices](THIRD_PARTY_NOTICES.md) for the Qwen3-VL-4B-Instruct model source, Apache License 2.0 and how RenalPlate uses the model.
