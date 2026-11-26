import os
from pathlib import Path

import firebase_admin
from firebase_admin import firestore
from dotenv import load_dotenv

emulator = os.environ.get("RENALPLATE_FIREBASE_EMULATORS") == "local"
if emulator:
    from google.auth.credentials import AnonymousCredentials
    from google.cloud.firestore import Client

    project_id = "demo-renalplate"
    os.environ["FIRESTORE_EMULATOR_HOST"] = "127.0.0.1:8085"
    os.environ["FIREBASE_AUTH_EMULATOR_HOST"] = "127.0.0.1:9099"
    firebase_app = firebase_admin.initialize_app(options={"projectId": project_id})
    db = Client(project=project_id, credentials=AnonymousCredentials())
else:
    # Load local settings without overriding existing environment variables.
    load_dotenv(Path(__file__).resolve().parent / ".env")
    project_id = os.environ.get("GOOGLE_CLOUD_PROJECT")
    if not project_id:
        raise RuntimeError("GOOGLE_CLOUD_PROJECT is not configured.")
    firebase_app = firebase_admin.initialize_app(options={"projectId": project_id})
    db = firestore.client(app=firebase_app)
