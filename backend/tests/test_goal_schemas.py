import unittest
from datetime import datetime, timedelta, timezone

from pydantic import TypeAdapter, ValidationError

from goal_schemas import (
    CalculatedGoalInput,
    CareTeamGoalInput,
    CustomGoalInput,
    GoalInput,
)


goal_adapter = TypeAdapter(GoalInput)


class GoalSchemaTests(unittest.TestCase):
    def care_team_data(self, **changes):
        data = {
            "source": "care_team",
            "proteinG": 45.0,
            "recommendedOn": "2026-11-20",
        }
        data.update(changes)
        return data

    def custom_data(self, **changes):
        data = {
            "source": "custom",
            "energyKcal": 1800,
            "proteinG": 48.5,
        }
        data.update(changes)
        return data

    def test_calculated_accepts_source_only(self):
        goal = goal_adapter.validate_python({
            "source": "calculated",
        })

        self.assertIsInstance(goal, CalculatedGoalInput)

    def test_calculated_rejects_submitted_nutrition_values(self):
        for field, value in (
            ("energyKcal", 1800),
            ("proteinG", 48.0),
        ):
            with self.subTest(field=field):
                with self.assertRaises(ValidationError):
                    goal_adapter.validate_python({
                        "source": "calculated",
                        field: value,
                    })

    def test_care_team_accepts_protein_only(self):
        goal = goal_adapter.validate_python(
            self.care_team_data()
        )

        self.assertIsInstance(goal, CareTeamGoalInput)
        self.assertEqual(goal.proteinG, 45.0)
        self.assertIsNone(goal.energyKcal)

    def test_care_team_accepts_energy_only(self):
        goal = goal_adapter.validate_python(
            self.care_team_data(
                energyKcal=1800,
                proteinG=None,
            )
        )

        self.assertEqual(goal.energyKcal, 1800)
        self.assertIsNone(goal.proteinG)

    def test_care_team_rejects_note_without_targets(self):
        with self.assertRaises(ValidationError):
            goal_adapter.validate_python(
                self.care_team_data(
                    proteinG=None,
                    note="Advice from my care team",
                )
            )

    def test_care_team_requires_recommendation_date(self):
        data = self.care_team_data()
        del data["recommendedOn"]

        with self.assertRaises(ValidationError):
            goal_adapter.validate_python(data)

    def test_care_team_rejects_invalid_date_formats(self):
        for value in (
            "2026-02-30",
            "2026-1-1",
            "20/11/2026",
            "",
        ):
            with self.subTest(value=value):
                with self.assertRaises(ValidationError):
                    goal_adapter.validate_python(
                        self.care_team_data(recommendedOn=value)
                    )

    def test_care_team_rejects_future_date(self):
        tomorrow = (
            datetime.now(timezone.utc).date()
            + timedelta(days=1)
        ).isoformat()

        with self.assertRaises(ValidationError):
            goal_adapter.validate_python(
                self.care_team_data(recommendedOn=tomorrow)
            )

    def test_care_team_normalizes_optional_note(self):
        for original, expected in (
            ("  Follow-up advice  ", "Follow-up advice"),
            ("   ", None),
        ):
            with self.subTest(original=original):
                goal = goal_adapter.validate_python(
                    self.care_team_data(note=original)
                )

                self.assertEqual(goal.note, expected)

    def test_custom_accepts_both_targets(self):
        goal = goal_adapter.validate_python(
            self.custom_data()
        )

        self.assertIsInstance(goal, CustomGoalInput)
        self.assertEqual(goal.energyKcal, 1800)
        self.assertEqual(goal.proteinG, 48.5)

    def test_custom_requires_both_targets(self):
        for field in ("energyKcal", "proteinG"):
            with self.subTest(field=field):
                data = self.custom_data()
                del data[field]

                with self.assertRaises(ValidationError):
                    goal_adapter.validate_python(data)

    def test_rejects_invalid_energy_values(self):
        for source in ("care_team", "custom"):
            for value in (
                0, -1, 1800.5, "1800", True,
                float("nan"), float("inf"),
            ):
                with self.subTest(source=source, value=value):
                    data = (
                        self.care_team_data(energyKcal=value)
                        if source == "care_team"
                        else self.custom_data(energyKcal=value)
                    )

                    with self.assertRaises(ValidationError):
                        goal_adapter.validate_python(data)

    def test_rejects_invalid_protein_values(self):
        for source in ("care_team", "custom"):
            for value in (
                0, -1, 48.55, "48.5", True,
                float("nan"), float("inf"),
            ):
                with self.subTest(source=source, value=value):
                    data = (
                        self.care_team_data(proteinG=value)
                        if source == "care_team"
                        else self.custom_data(proteinG=value)
                    )

                    with self.assertRaises(ValidationError):
                        goal_adapter.validate_python(data)

    def test_rejects_missing_or_unknown_source(self):
        for data in (
            {},
            {"source": "unknown"},
        ):
            with self.subTest(data=data):
                with self.assertRaises(ValidationError):
                    goal_adapter.validate_python(data)

    def test_rejects_unexpected_fields(self):
        with self.assertRaises(ValidationError):
            goal_adapter.validate_python(
                self.custom_data(userId="another-user")
            )

    def test_accepts_note_with_1000_characters(self):
        for source in ("care_team", "custom"):
            with self.subTest(source=source):
                data = (
                    self.care_team_data(note="a" * 1000)
                    if source == "care_team"
                    else self.custom_data(note="a" * 1000)
                )

                goal = goal_adapter.validate_python(data)

                self.assertEqual(goal.note, "a" * 1000)

    def test_rejects_note_over_1000_characters(self):
        for source in ("care_team", "custom"):
            with self.subTest(source=source):
                data = (
                    self.care_team_data(note="a" * 1001)
                    if source == "care_team"
                    else self.custom_data(note="a" * 1001)
                )

                with self.assertRaises(ValidationError):
                    goal_adapter.validate_python(data)

if __name__ == "__main__":
    unittest.main()