# Meal photo recognition

[Back to RenalPlate](../README.md)

## Live and sample modes

`VITE_RECOGNITION_MODE=sample|live` defaults to `sample` in development. Production uses `live` for personal accounts. Demo always uses sample. Live requires `VITE_AUTH_MODE=firebase`
and an HTTP(S) `VITE_API_BASE_URL`. The browser sends one multipart file named
`photo` per authenticated `POST /recognize`. It uses a generic filename and
does not send images with meal saves. Demo and local sample mode may save a thumbnail in browser storage when a meal is saved.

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
and `photoIndex: 0`. The browser links it to its own photo. Users confirm amounts. Supported foods can use the [TFDA lookup](nutrition.md#tfda-nutrition-lookup). Users can also enter values manually. Before review, live drafts must contain no more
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
| `VITE_RECOGNITION_TIMEOUT_MS` | Browser per-photo total budget from token acquisition through response parsing. Defaults to 180,000 ms in development. Production sets 960,000 ms. Backend and infrastructure timeouts apply independently. |

### Cloud Run

The [model service](../infra/model-service/README.md) runs Qwen3-VL-4B-Instruct on an NVIDIA L4 GPU in Singapore. The backend uses IAM to invoke it.

When deploying a new instance, configure the model service to require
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
Emulator for the local demo project. Use a separate terminal for each process.

```powershell
firebase emulators:start --only auth --config firebase.emulator.json --project demo-renalplate
```

Start the CPU fixture in a second terminal.

```powershell
python -m uvicorn recognition_fixture:app --app-dir model-service/tests --host 127.0.0.1 --port 8080
```

Run the backend in a third terminal.

```powershell
$env:RENALPLATE_FIREBASE_EMULATORS = 'local'
$env:MODEL_SERVICE_AUTH_MODE = 'loopback'
$env:MODEL_SERVICE_URL = 'http://127.0.0.1:8080'
$env:GOAL_CORS_ORIGINS = 'http://localhost:5173,http://127.0.0.1:5173'
python -m uvicorn main:app --app-dir backend --host 127.0.0.1 --port 8000
```

In a fourth terminal, enable live recognition and keep other features in their
default modes. The command below supplies the recognition settings directly.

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
has no photo preview. Demo should still show the sample flow. Run the integration and model tests in another terminal with the services still running.

```powershell
$env:RECOGNITION_EMULATOR_E2E = '1'
node --test --test-isolation=none tests/recognitionEmulator.test.js
python -B -m unittest discover -s model-service/tests
```

The fixture identifies itself as `cpu-recognition-test-double` and returns
fixed test data. It loads neither Qwen nor model weights.
