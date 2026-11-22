import json
import unittest
from unittest.mock import patch

from RenalPlate.backend.functions.goal_plan_builder import (
    GoalReferenceUnavailable,
    build_goal_plan,
)
from goal_schemas import CareTeamGoalInput, CustomGoalInput
from schemas import ProfileInput


class GoalPlanBuilderTests(unittest.TestCase):
    def make_profile(self, **changes):
        data = {
            "age": 40,
            "heightCm": 160.0,
            "weightKg": 60.0,
            "weightMeasuredOn": "2026-11-20",
            "ckdStage": "G3a",
            "dialysis": "no",
            "transplant": "no",
            "pregnantOrBreastfeeding": "no",
            "diabetes": "no",
            "weightLoss": "no",
            "appetiteReduced": "no",
            "swellingOrFluid": "no",
            "frailtyTold": "no",
            "recentIllness": "no",
        }
        data.update(changes)
        return ProfileInput.model_validate(data)

    def test_calculated_plan_contains_recomputed_values(self):
        plan = build_goal_plan("plan-1", self.make_profile())

        self.assertEqual(plan["sourceType"], "calculated")
        self.assertEqual(
            plan["energy"],
            {"kind": "range", "min": 1500.0, "max": 2100.0},
        )
        self.assertEqual(
            plan["protein"],
            {"kind": "value", "value": 48.0},
        )
        self.assertEqual(plan["computedBy"], "server")
        self.assertEqual(
            plan["calculation"]["formulaVersion"],
            "renalplate-reference-v1.2",
        )

    def test_g1_and_g2_keep_protein_target_unset(self):
        for stage in ("G1", "G2"):
            with self.subTest(stage=stage):
                plan = build_goal_plan(
                    "plan-1",
                    self.make_profile(ckdStage=stage),
                )

                self.assertEqual(plan["energy"]["kind"], "range")
                self.assertEqual(plan["protein"], {"kind": "none"})
                self.assertIsNone(
                    plan["nutrientSources"]["protein"]
                )
                self.assertTrue(
                    any(
                        message["code"] == "protein-reference-not-set"
                        for message in plan["calculation"]["messages"]
                    )
                )

    def test_blocked_profiles_cannot_produce_a_plan(self):
        cases = (
            ({"heightCm": None}, "incomplete"),
            ({"age": 17}, "outside-v1-scope"),
            ({"swellingOrFluid": "yes"}, "review-needed"),
        )

        for changes, expected_status in cases:
            with self.subTest(status=expected_status):
                with self.assertRaises(
                    GoalReferenceUnavailable
                ) as context:
                    build_goal_plan(
                        "plan-1",
                        self.make_profile(**changes),
                    )

                self.assertEqual(
                    context.exception.result["status"],
                    expected_status,
                )

    def test_profile_snapshot_is_independent_of_later_changes(self):
        profile = self.make_profile()
        plan = build_goal_plan("plan-1", profile)

        profile.weightKg = 65.0

        self.assertEqual(
            plan["calculation"]["profileSnapshot"]["weightKg"],
            60.0,
        )
        self.assertEqual(
            plan["protein"],
            {"kind": "value", "value": 48.0},
        )

    def test_care_team_plan_preserves_missing_energy(self):
        recommendation = CareTeamGoalInput(
            source="care_team",
            proteinG=45.0,
            recommendedOn="2026-11-20",
            note="  Care team advice  ",
        )

        with patch(
            "functions.goal_plan_builder.calculate_reference"
        ) as calculator:
            plan = build_goal_plan(
                "plan-2",
                recommendation,
                care_team_id="recommendation-1",
            )

            calculator.assert_not_called()

        self.assertEqual(plan["energy"], {"kind": "none"})
        self.assertEqual(
            plan["protein"],
            {"kind": "value", "value": 45.0},
        )
        self.assertIsNone(plan["nutrientSources"]["energy"])
        self.assertIsNone(plan["calculation"])
        self.assertEqual(plan["note"], "Care team advice")
        self.assertEqual(
            plan["sourceRef"],
            {
                "careTeamRecommendationId": "recommendation-1",
                "recommendedOn": "2026-11-20",
            },
        )
        self.assertEqual(
            plan["sourceSnapshot"]["proteinG"],
            45.0,
        )

    def test_care_team_plan_requires_recommendation_id(self):
        recommendation = CareTeamGoalInput(
            source="care_team",
            proteinG=45.0,
            recommendedOn="2026-11-20",
        )

        with self.assertRaises(ValueError):
            build_goal_plan("plan-2", recommendation)

    def test_custom_plan_preserves_values_and_note(self):
        goal = CustomGoalInput(
            source="custom",
            energyKcal=1800,
            proteinG=48.5,
            note="  My own goal  ",
        )

        with patch(
            "functions.goal_plan_builder.calculate_reference"
        ) as calculator:
            plan = build_goal_plan("plan-3", goal)

            calculator.assert_not_called()

        self.assertEqual(plan["sourceType"], "custom")
        self.assertEqual(
            plan["energy"],
            {"kind": "value", "value": 1800},
        )
        self.assertEqual(
            plan["protein"],
            {"kind": "value", "value": 48.5},
        )
        self.assertEqual(plan["note"], "My own goal")
        self.assertIsNone(plan["calculation"])
        self.assertIsNone(plan["sourceRef"])
        self.assertEqual(
            plan["sourceSnapshot"]["energyKcal"],
            1800,
        )

    def test_plan_can_be_serialized_to_json(self):
        plan = build_goal_plan("plan-1", self.make_profile())

        restored = json.loads(json.dumps(plan))

        self.assertEqual(restored, plan)
        self.assertEqual(plan["createdAt"], plan["effectiveAt"])
        self.assertEqual(plan["updatedAt"], plan["createdAt"])


if __name__ == "__main__":
    unittest.main()