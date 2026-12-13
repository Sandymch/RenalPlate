import copy
from datetime import datetime, timezone
from zoneinfo import ZoneInfo
import unittest
from unittest.mock import patch

from google.api_core.exceptions import Aborted
from goal_schemas import ConfirmGoalRequest
from services.goal_service import GoalServiceError, confirm_goal_plan


class FakeSnapshot:
    def __init__(self, data):
        self.data = copy.deepcopy(data)
        self.exists = data is not None

    def to_dict(self):
        return copy.deepcopy(self.data)


class FakeReference:
    def __init__(self, db, path):
        self.db, self.path = db, path

    def collection(self, name):
        return FakeReference(self.db, self.path + "/" + name)

    def document(self, name):
        return FakeReference(self.db, self.path + "/" + name)

    def get(self, *, transaction):
        if transaction.operations:
            raise AssertionError("A read occurred after a write")
        self.db.read_paths.append(self.path)
        return FakeSnapshot(self.db.documents.get(self.path))


class FakeTransaction:
    def __init__(self, db):
        self.db = db
        self.operations = []

    def create(self, ref, data):
        self.operations.append(("create", ref.path, data))

    def set(self, ref, data, merge):
        assert merge is True
        self.operations.append(("merge", ref.path, data))

    def commit(self):
        pending = copy.deepcopy(self.db.documents)
        for operation, path, data in self.operations:
            if operation == "create":
                assert path not in pending
                pending[path] = copy.deepcopy(data)
            else:
                pending.setdefault(path, {}).update(copy.deepcopy(data))
        if self.db.fail_commit:
            raise RuntimeError("Simulated commit failure")
        self.db.documents = pending

class FakeDatabase:
    def __init__(self):
        self.documents = {}
        self.read_paths = []
        self.fail_commit = False

    def collection(self, name):
        return FakeReference(self, name)

    def transaction(self):
        return FakeTransaction(self)


def fake_transactional(function):
    def run(transaction, *args):
        result = function(transaction, *args)
        transaction.commit()
        return result
    return run


class GoalServiceTests(unittest.TestCase):
    def setUp(self):
        self.db = FakeDatabase()
        self.profile = {
            "version": 1, "age": 40, "heightCm": 160.0,
            "weightKg": 60.0, "weightMeasuredOn": "2026-11-20",
            "ckdStage": "G3a", "dialysis": "no", "transplant": "no",
            "pregnantOrBreastfeeding": "no", "diabetes": "no",
            "weightLoss": "no", "appetiteReduced": "no",
            "swellingOrFluid": "no", "frailtyTold": "no",
            "recentIllness": "no", "updatedAt": "metadata-only",
        }
        self.db.documents["users/u1"] = {
            "displayName": "Test", "activePlanId": None, "version": 1,
        }
        self.db.documents["users/u1/settings/profile"] = self.profile
        self.request = {
            "requestId": "fe091644-fd1b-4cb8-875d-d927c6d49703",
            "sourceType": "calculated", "expectedActivePlanId": None, "timeZone": "UTC",
            "rulesVersion": "renalplate-reference-v1.3",
            "expectedProfileVersion": 1,
        }
        self.patcher = patch(
            "services.goal_service.firestore.transactional", fake_transactional
        )
        self.patcher.start()
        self.addCleanup(self.patcher.stop)

    def confirm(self, payload=None, uid="u1"):
        request = ConfirmGoalRequest.model_validate(payload or self.request)
        return confirm_goal_plan(self.db, uid, request)

    def test_calculated_plan_and_active_pointer_saved_together(self):
        plan, replayed = self.confirm()
        self.assertFalse(replayed)
        self.assertEqual(plan["protein"], {"kind": "value", "value": 45.056})
        self.assertEqual(plan["sourceVersion"], 1)
        self.assertNotIn("version", plan["calculation"]["profileSnapshot"])
        self.assertNotIn("requestFingerprint", plan)
        user = self.db.documents["users/u1"]
        self.assertEqual(user["activePlanId"], self.request["requestId"])
        self.assertEqual(user["displayName"], "Test")
        self.assertEqual(user["version"], 2)
        self.assertIn("users/u1/goalPlans/" + plan["id"], self.db.documents)

    def test_g1_preserves_unset_protein(self):
        self.profile["ckdStage"] = "G1"
        plan, _ = self.confirm()
        self.assertEqual(plan["protein"], {"kind": "none"})
        self.assertIsNone(plan["nutrientSources"]["protein"])

    def test_care_team_partial_values_not_recalculated(self):
        self.db.documents["users/u1/careTeamRecommendations/r1"] = {
            "version": 1, "proteinG": 45.0,
            "recommendedOn": "2026-11-20", "note": "advice",
        }
        payload = {k: self.request[k] for k in (
            "requestId", "expectedActivePlanId", "timeZone"
        )}
        payload.update(sourceType="care_team", expectedSourceVersion=1,
                       sourceRef={"careTeamRecommendationId": "r1"})
        plan, _ = self.confirm(payload)
        self.assertEqual(plan["energy"], {"kind": "none"})
        self.assertEqual(plan["protein"]["value"], 45.0)
        self.assertIsNone(plan["calculation"])

    def test_custom_note_and_values_saved(self):
        self.db.documents["users/u1/settings/customGoal"] = {
            "version": 1, "energyKcal": 1800, "proteinG": 48.5,
            "note": "x" * 1000,
        }
        payload = {k: self.request[k] for k in (
            "requestId", "expectedActivePlanId", "timeZone"
        )}
        payload.update(sourceType="custom", expectedSourceVersion=1)
        plan, _ = self.confirm(payload)
        self.assertEqual(plan["note"], "x" * 1000)
        self.assertEqual(plan["energy"]["value"], 1800)

    def test_replay_does_not_reactivate_old_goal(self):
        original, _ = self.confirm()
        self.db.documents["users/u1"]["activePlanId"] = "newer-plan"
        del self.db.documents["users/u1/settings/profile"]
        self.db.read_paths.clear()
        replayed_plan, replayed = self.confirm()
        self.assertTrue(replayed)
        self.assertEqual(replayed_plan, original)
        self.assertEqual(self.db.documents["users/u1"]["activePlanId"], "newer-plan")
        self.assertEqual(len(self.db.read_paths), 1)

    def test_missing_zone_requires_review_unless_replaying_a_legacy_request(self):
        from services.goal_service import _request_fingerprint

        legacy = {key: value for key, value in self.request.items() if key != "timeZone"}
        with self.assertRaises(GoalServiceError) as error:
            self.confirm(legacy)
        self.assertEqual(error.exception.status_code, 422)
        self.assertIn("timeZone", error.exception.field_errors)

        plan, _ = self.confirm()
        stored = self.db.documents["users/u1/goalPlans/" + plan["id"]]
        stored["requestFingerprint"] = _request_fingerprint(ConfirmGoalRequest.model_validate(legacy))
        self.assertEqual(self.confirm(legacy), (plan, True))

    def test_zone_is_part_of_fingerprint(self):
        self.confirm()
        with self.assertRaises(GoalServiceError) as error:
            self.confirm(self.request | {"timeZone": "Asia/Taipei"})
        self.assertEqual(error.exception.status_code, 409)

    def test_profile_date_near_midnight_is_checked_in_review_zone(self):
        self.profile["weightMeasuredOn"] = "2026-11-26"
        instant = datetime(2026, 11, 25, 19, tzinfo=timezone.utc)
        with patch("services.goal_service.datetime") as clock:
            clock.now.side_effect = lambda zone: instant.astimezone(zone)
            with self.assertRaises(GoalServiceError) as error:
                self.confirm(self.request | {"timeZone": "America/Los_Angeles"})
            self.assertIn("weightMeasuredOn", error.exception.field_errors)
            self.confirm(self.request | {"timeZone": "Asia/Taipei"})
        self.assertEqual(self.profile["weightMeasuredOn"], "2026-11-26")

    def test_melbourne_dst_and_invalid_source_dates(self):
        from pydantic import ValidationError
        from goal_schemas import CareTeamGoalInput

        source = {"source": "care_team", "energyKcal": 1800, "recommendedOn": "2026-01-02"}
        melbourne = ZoneInfo("Australia/Melbourne")
        summer = datetime(2026, 1, 1, 13, 30, tzinfo=timezone.utc).astimezone(melbourne)
        winter = datetime(2026, 7, 1, 13, 30, tzinfo=timezone.utc).astimezone(melbourne)
        self.assertEqual(summer.day, 2)
        self.assertEqual(winter.day, 1)
        saved = CareTeamGoalInput.model_validate(source, context={"today": summer.date()})
        self.assertEqual(saved.recommendedOn, "2026-01-02")
        with self.assertRaises(ValidationError):
            CareTeamGoalInput.model_validate(source | {"recommendedOn": "2026-02-30"}, context={"today": summer.date()})
        with self.assertRaises(ValidationError):
            CareTeamGoalInput.model_validate(source | {"recommendedOn": "2026-07-02"}, context={"today": winter.date()})

    def test_same_request_id_different_payload_rejected(self):
        self.confirm()
        with self.assertRaises(GoalServiceError) as error:
            self.confirm(self.request | {"expectedProfileVersion": 2})
        self.assertEqual(error.exception.status_code, 409)

    def test_profile_version_conflict_has_no_writes(self):
        self.profile["version"] = 2
        before = copy.deepcopy(self.db.documents)
        with self.assertRaises(GoalServiceError) as error:
            self.confirm()
        self.assertEqual(error.exception.status_code, 409)
        self.assertEqual(self.db.documents, before)

    def test_active_goal_conflict_has_no_writes(self):
        self.db.documents["users/u1"]["activePlanId"] = "another-plan"
        with self.assertRaises(GoalServiceError) as error:
            self.confirm()
        self.assertEqual(error.exception.status_code, 409)

    def test_rule_version_conflict(self):
        with self.assertRaises(GoalServiceError) as error:
            self.confirm(self.request | {"rulesVersion": "renalplate-reference-v1.2"})
        self.assertEqual(error.exception.status_code, 409)

    def test_invalid_saved_profile_returns_field_errors(self):
        self.profile["weightKg"] = "60kg"
        with self.assertRaises(GoalServiceError) as error:
            self.confirm()
        self.assertEqual(error.exception.status_code, 422)
        self.assertIn("weightKg", error.exception.field_errors)

    def test_unavailable_calculation_not_saved(self):
        self.profile["swellingOrFluid"] = "yes"
        with self.assertRaises(GoalServiceError) as error:
            self.confirm()
        self.assertEqual(error.exception.code, "REFERENCE_UNAVAILABLE")
        self.assertEqual(error.exception.details["calculation"]["status"], "review-needed")
        self.assertIsNone(self.db.documents["users/u1"]["activePlanId"])

    def test_missing_source_not_found(self):
        del self.db.documents["users/u1/settings/profile"]
        with self.assertRaises(GoalServiceError) as error:
            self.confirm()
        self.assertEqual(error.exception.status_code, 404)

    def test_cross_field_errors_are_preserved(self):
        self.profile["dialysisType"] = "haemodialysis"
        with self.assertRaises(GoalServiceError) as error:
            self.confirm()
        self.assertEqual(error.exception.status_code, 422)
        self.assertIn("dialysisType", error.exception.field_errors)

    def test_source_version_required_in_saved_document(self):
        del self.profile["version"]
        with self.assertRaises(GoalServiceError) as error:
            self.confirm()
        self.assertEqual(error.exception.status_code, 409)

    def test_uid_isolation(self):
        with self.assertRaises(GoalServiceError) as error:
            self.confirm(uid="u2")
        self.assertEqual(error.exception.status_code, 404)
        self.assertTrue(all(path.startswith("users/u2/") or path == "users/u2"
                            for path in self.db.read_paths))

    def test_commit_failure_leaves_no_partial_plan_or_pointer(self):
        before = copy.deepcopy(self.db.documents)
        self.db.fail_commit = True
        with self.assertRaises(RuntimeError):
            self.confirm()
        self.assertEqual(self.db.documents, before)

    def test_retry_exhaustion_returns_conflict(self):
        def exhausted(*args):
            raise ValueError("Attempts exhausted") from Aborted("Concurrent write")
        with patch("services.goal_service.firestore.transactional", return_value=exhausted):
            with self.assertRaises(GoalServiceError) as error:
                self.confirm()
        self.assertEqual(error.exception.status_code, 409)


if __name__ == "__main__":
    unittest.main()