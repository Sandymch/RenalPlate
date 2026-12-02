import unittest
from datetime import datetime, timezone
from unittest.mock import MagicMock, patch

from fastapi.testclient import TestClient
from google.api_core.exceptions import ServiceUnavailable

from dietary_schemas import MAX_REQUEST_BYTES, SaveDietaryNeedsRequest
from services.dietary_service import _save_transaction, save_dietary_needs
from services.goal_service import GoalServiceError
from test_goal_api import api_module, app, unauthenticated_user


BODY = {
    "requestId": "fe091644-fd1b-4cb8-875d-d927c6d49703",
    "expectedVersion": 0,
    "timeZone": "Asia/Taipei",
    "allergies": {"status": "unanswered", "items": []},
    "avoidFoods": [{"label": "  Okra "}],
    "restrictions": [],
}
ROW = {
    "id": None, "item": "Sodium", "type": "limit", "threshold": 1.5,
    "unit": "g/day", "source": "other", "confirmed": False, "effectiveDate": "2026-01-02",
}


class DietaryApiTests(unittest.TestCase):
    def setUp(self):
        self.client = TestClient(app)
        self.addCleanup(app.dependency_overrides.clear)
        self.addCleanup(self.client.close)

    def test_cors_preflight_for_allowed_and_unlisted_origins(self):
        headers = {
            "Origin": "http://localhost:5173",
            "Access-Control-Request-Method": "PUT",
            "Access-Control-Request-Headers": "authorization, content-type",
        }
        allowed = self.client.options("/dietary-needs", headers=headers)
        self.assertEqual(allowed.status_code, 200)
        self.assertEqual(allowed.headers["access-control-allow-origin"], headers["Origin"])
        denied = self.client.options("/dietary-needs", headers=headers | {"Origin": "https://unlisted.example"})
        self.assertEqual(denied.status_code, 400)
        self.assertNotIn("access-control-allow-origin", denied.headers)

    def test_uid_comes_from_auth_and_nested_fields_are_rejected(self):
        unauthorized = self.client.put("/dietary-needs", json=BODY)
        self.assertEqual(unauthorized.status_code, 401)
        app.dependency_overrides[unauthenticated_user] = lambda: {"uid": "from-auth"}
        invalid = [
            ({"uid": "other-user"}, "uid"),
            ({"allergies": {"status": "specified", "items": []}}, "allergies.items"),
            ({"allergies": {"status": "unknown", "items": [{"code": "milk", "label": "Milk"}]}}, "allergies.items"),
            ({"allergies": {"status": "specified", "items": [{"code": "milk", "label": "Milk", "custom": True}]}}, "allergies.items.0.code"),
            ({"restrictions": [ROW | {"id": "bad/id"}]}, "restrictions.0.id"),
            ({"restrictions": [ROW | {"id": "same"}, ROW | {"id": "same"}]}, "restrictions"),
            ({"restrictions": [ROW | {"confirmed": 1}]}, "restrictions.0.confirmed"),
            ({"restrictions": [ROW | {"threshold": "1.5"}]}, "restrictions.0.threshold"),
            ({"restrictions": [ROW | {"unit": None}]}, "restrictions.0.unit"),
            ({"restrictions": [ROW | {"effectiveDate": "2026-02-30"}]}, "restrictions.0.effectiveDate"),
            ({"expectedVersion": True}, "expectedVersion"),
        ]
        with patch.object(api_module, "save_dietary_needs", return_value={"data": {}, "meta": {}}) as save:
            for changes, field in invalid:
                with self.subTest(field=field):
                    error = self.client.put("/dietary-needs", json=BODY | changes)
                    self.assertEqual(error.status_code, 422)
                    self.assertIn(field, error.json()["error"]["fieldErrors"])
            save.assert_not_called()
            self.assertEqual(self.client.put("/dietary-needs", json=BODY).status_code, 200)
            self.assertEqual(save.call_args.args[1], "from-auth")
            self.assertEqual(save.call_args.args[2].avoidFoods[0].label, "Okra")

    def test_body_size_and_malformed_json(self):
        app.dependency_overrides[unauthenticated_user] = lambda: {"uid": "from-auth"}
        with patch.object(api_module, "save_dietary_needs") as save:
            oversize = self.client.put(
                "/dietary-needs",
                content=iter([b" " * (MAX_REQUEST_BYTES // 2)] * 2 + [b" "]),
            )
            self.assertEqual(oversize.status_code, 413)
            self.assertEqual(oversize.json()["error"]["code"], "REQUEST_TOO_LARGE")
            malformed = self.client.put("/dietary-needs", content=b"{")
            self.assertEqual(malformed.status_code, 422)
            self.assertIn("request", malformed.json()["error"]["fieldErrors"])
            save.assert_not_called()


class DietaryServiceTests(unittest.TestCase):
    def test_server_clock_uses_the_users_zone(self):
        now = datetime(2026, 1, 1, 18, tzinfo=timezone.utc)
        ref = MagicMock()
        ref.get.return_value.exists = False
        ref.get.return_value.to_dict.return_value = None
        tx = MagicMock()
        row = BODY | {"restrictions": [ROW]}
        with self.assertRaises(GoalServiceError) as rejected:
            _save_transaction(tx, ref, SaveDietaryNeedsRequest.model_validate(row | {
                "timeZone": "America/Los_Angeles",
            }), "fingerprint", now)
        self.assertEqual(rejected.exception.status_code, 422)
        self.assertIn("restrictions.0.effectiveDate", rejected.exception.field_errors)
        tx.set.assert_not_called()
        result, replayed = _save_transaction(tx, ref, SaveDietaryNeedsRequest.model_validate(row), "fingerprint", now)
        self.assertFalse(replayed)
        self.assertEqual(result["restrictions"][0]["effectiveDate"], "2026-01-02")
        tx.set.assert_called_once()

    def test_transaction_ack_survives_post_commit_refresh_error(self):
        db = MagicMock()
        ref = db.collection.return_value.document.return_value.collection.return_value.document.return_value
        ref.get.side_effect = ServiceUnavailable("offline")
        stored = BODY | {"version": 1, "updatedAt": None}
        with patch("services.dietary_service.firestore.transactional") as transactional:
            run = transactional.return_value
            run.return_value = (stored, False)
            result = save_dietary_needs(db, "uid", SaveDietaryNeedsRequest.model_validate(BODY))
            run.assert_called_once()
        self.assertIsNone(result["data"]["updatedAt"])
        self.assertEqual(result["meta"]["dietaryNeedsVersion"], 1)
        self.assertTrue(result["meta"]["refreshPending"])
