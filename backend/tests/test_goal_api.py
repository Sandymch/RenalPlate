import importlib.util
import os
import sys
import unittest
from pathlib import Path
from types import ModuleType
from unittest.mock import patch
from zoneinfo import ZoneInfoNotFoundError

from fastapi import HTTPException
from fastapi.testclient import TestClient
from google.api_core.exceptions import ServiceUnavailable

from services.goal_service import GoalServiceError


def unauthenticated_user():
    raise HTTPException(
        status_code=401,
        detail="Sign in to continue.",
        headers={"WWW-Authenticate": "Bearer"},
    )


main_path = Path(__file__).resolve().parents[1] / "main.py"
spec = importlib.util.spec_from_file_location("goal_api_test_app", main_path)

if spec is None or spec.loader is None:
    raise ImportError(f"Cannot load the API module from {main_path}")

loader = spec.loader
api_module = importlib.util.module_from_spec(spec)

# Use real module objects as isolated Firebase/auth replacements.
fake_auth = ModuleType("auth")
setattr(fake_auth, "get_current_user", unauthenticated_user)

fake_firebase = ModuleType("firebase_client")
setattr(fake_firebase, "db", object())

test_modules: dict[str, ModuleType] = {
    "auth": fake_auth,
    "firebase_client": fake_firebase,
}
previous_modules = {name: sys.modules.get(name) for name in test_modules}

try:
    sys.modules.update(test_modules)
    with patch.dict(os.environ, {"GOAL_CORS_ORIGINS": "http://localhost:5173,http://127.0.0.1:5173"}):
        loader.exec_module(api_module)
finally:
    for name, previous in previous_modules.items():
        if previous is None:
            sys.modules.pop(name, None)
        else:
            sys.modules[name] = previous

app = getattr(api_module, "app")


class GoalApiTests(unittest.TestCase):
    def setUp(self):
        self.client = TestClient(app)
        self.body = {
            "requestId": "fe091644-fd1b-4cb8-875d-d927c6d49703",
            "sourceType": "calculated",
            "expectedActivePlanId": None,
            "rulesVersion": "renalplate-reference-v1.2",
            "expectedProfileVersion": 1,
            "timeZone": "Australia/Melbourne",
        }
        self.addCleanup(app.dependency_overrides.clear)
        self.addCleanup(self.client.close)

    def test_cors_preflight_and_error_envelopes(self):
        headers = {
            "Origin": "http://localhost:5173",
            "Access-Control-Request-Method": "POST",
            "Access-Control-Request-Headers": "authorization, content-type",
        }
        allowed = self.client.options("/goal-plans", headers=headers)
        self.assertEqual(allowed.status_code, 200)
        self.assertEqual(allowed.headers["access-control-allow-origin"], headers["Origin"])
        denied = self.client.options("/goal-plans", headers=headers | {"Origin": "http://unlisted.example"})
        self.assertEqual(denied.status_code, 400)
        self.assertNotIn("access-control-allow-origin", denied.headers)
        origin = {"Origin": headers["Origin"]}
        unauthorized = self.client.post("/goal-plans", json=self.body, headers=origin)
        self.assertEqual(unauthorized.status_code, 401)
        self.assertEqual(unauthorized.headers["access-control-allow-origin"], headers["Origin"])
        self.authenticate()
        invalid = self.client.post("/goal-plans", json=self.body | {"timeZone": "Invalid/City"}, headers=origin)
        self.assertEqual(invalid.status_code, 422)
        self.assertIn("timeZone", invalid.json()["error"]["fieldErrors"])
        self.assertEqual(invalid.headers["access-control-allow-origin"], headers["Origin"])
        with patch.object(api_module, "confirm_goal_plan", side_effect=GoalServiceError(409, "CONFLICT", "Changed")):
            conflict = self.client.post("/goal-plans", json=self.body, headers=origin)
        self.assertEqual(conflict.status_code, 409)
        self.assertEqual(conflict.headers["access-control-allow-origin"], headers["Origin"])

    def test_missing_timezone_database_has_explicit_error(self):
        self.authenticate()
        with patch("goal_schemas.ZoneInfo", side_effect=ZoneInfoNotFoundError("unavailable")):
            response = self.client.post("/goal-plans", json=self.body)
        self.assertEqual(response.status_code, 503)
        self.assertEqual(response.json()["error"]["message"], "Time zone data is unavailable.")

    def authenticate(self):
        app.dependency_overrides[unauthenticated_user] = lambda: {"uid": "u1"}

    def test_health(self):
        response = self.client.get("/health")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json(), {"status": "ok"})

    def test_missing_login_uses_error_envelope(self):
        response = self.client.post("/goal-plans", json=self.body)

        self.assertEqual(response.status_code, 401)
        self.assertEqual(response.json()["error"]["code"], "UNAUTHORIZED")
        self.assertEqual(response.headers["www-authenticate"], "Bearer")

    def test_invalid_request_uses_field_errors(self):
        self.authenticate()
        response = self.client.post(
            "/goal-plans",
            json=self.body | {"requestId": "bad"},
        )

        self.assertEqual(response.status_code, 422)
        self.assertIn("requestId", response.json()["error"]["fieldErrors"])

    def test_new_plan_returns_201_and_verified_uid(self):
        self.authenticate()

        with patch.object(
            api_module,
            "confirm_goal_plan",
            return_value=({"id": "p1"}, False),
        ) as save:
            response = self.client.post("/goal-plans", json=self.body)
            save.assert_called_once()
            self.assertEqual(save.call_args.args[1], "u1")

        self.assertEqual(response.status_code, 201)
        self.assertEqual(response.json(), {
            "data": {"id": "p1"},
            "meta": {"replayed": False},
        })

    def test_replay_returns_200(self):
        self.authenticate()

        with patch.object(
            api_module,
            "confirm_goal_plan",
            return_value=({"id": "p1"}, True),
        ):
            response = self.client.post("/goal-plans", json=self.body)

        self.assertEqual(response.status_code, 200)
        self.assertTrue(response.json()["meta"]["replayed"])

    def test_conflict_returns_409(self):
        self.authenticate()

        with patch.object(
            api_module,
            "confirm_goal_plan",
            side_effect=GoalServiceError(409, "CONFLICT", "Review again."),
        ):
            response = self.client.post("/goal-plans", json=self.body)

        self.assertEqual(response.status_code, 409)
        self.assertEqual(response.json()["error"]["code"], "CONFLICT")

    def test_database_error_returns_503(self):
        self.authenticate()

        with patch.object(
            api_module,
            "confirm_goal_plan",
            side_effect=ServiceUnavailable("internal database detail"),
        ):
            response = self.client.post("/goal-plans", json=self.body)

        self.assertEqual(response.status_code, 503)
        self.assertNotIn("internal database detail", response.text)


if __name__ == "__main__":
    unittest.main()
