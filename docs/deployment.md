# Frontend releases

[Back to RenalPlate](../README.md)

## Production settings

Run commands from the repository root. `npm run build` and `npm run build:release` use the same Vite production configuration. The [validator](../vite-plugins/productionSettings.js) checks the 20 allowed settings. A missing or invalid required value stops the build. If the builder omits `.env.production`, it reads the validated copy in `vite-plugins/public-production.txt`. Both files are public. Keep them identical and never include private credentials. Platform variables and `.env.local` cannot override these production settings.

## Firestore Rules and indexes

Before enabling Explore saves, compare the live Rules with the previous revision
and deploy `firebase deploy --only firestore:rules --project renalplate-ff553`.
Verify the Rules before releasing the frontend. To roll back, restore a compatible frontend version on Deployxa first, then restore the previous Rules if required. Keep the
saved documents. Older clients show the browser's previous local list.

For changes to Goal Plans, review `firestore.rules` and `firestore.indexes.json`,
test them locally, and publish both to the intended Firebase project. The care-team
query uses the composite index on recommendation date and creation time.

## Publish the frontend to Deployxa

[RenalPlate on Deployxa](https://renalplate.deployxa.online/) tracks `main`. Each push can trigger a build using `npm run build` with `dist` as the output directory. To check the production build locally, run the following commands from the reviewed commit.

```sh
npm ci
npm run build:release
```

After deployment, check that the source commit matches `git rev-parse HEAD`. Open `/meal-records` directly, sign in with a test account and reload to verify the session persists. Test camera access over HTTPS. When changing domains, check the new origin in the FastAPI CORS allowlist and the hostname in Firebase Authentication.

## Optional Docker snapshot

This separate workflow updates `deploy/frontend`. The Vue site tracking `main` does not use it. The [Dockerfile template](../scripts/frontend_release/Dockerfile) defaults to port 3000. Check the actual branch Dockerfile before choosing a port. Earlier prebuilt snapshots used port 80.

Commit frontend changes before generating a snapshot.

```powershell
python scripts/publish_frontend.py
python scripts/publish_frontend.py --push
```

The first command previews the source commit and release branch. The second
creates a frontend-only release commit on the remote branch and triggers any
deployment linked to that branch. Use `--source <commit-or-branch>` to select another
committed snapshot containing the required production files. The release keeps the TFDA JSON used by the frontend,
and records the source commit at `/release.json`. It does not include
`.env.local`, infrastructure state, or the backend Dockerfile. If a change
introduces new TFDA items or units, release the matching backend first.
