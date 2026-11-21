import os
from pathlib import Path

import firebase_admin
from firebase_admin import firestore
from dotenv import load_dotenv

# Load local settings without overriding existing environment variables.
load_dotenv(Path(__file__).resolve().parent / ".env")

project_id = os.environ.get("GOOGLE_CLOUD_PROJECT")

if not project_id:
    raise RuntimeError("GOOGLE_CLOUD_PROJECT is not configured.")

firebase_app = firebase_admin.initialize_app(
    options={"projectId": project_id}
)

db = firestore.client(app=firebase_app)