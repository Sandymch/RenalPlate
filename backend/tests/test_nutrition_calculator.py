import unittest

from functions.nutrition_calculator import calculate_reference
from schemas import ProfileInput


class NutritionCalculatorTests(unittest.TestCase):
    def make_profile(self, stage: str) -> ProfileInput:
        return ProfileInput(
            age=40,
            heightCm=160.0,
            weightKg=60.0,
            weightMeasuredOn="2026-11-20",
            ckdStage=stage,
            dialysis="no",
            transplant="no",
            pregnantOrBreastfeeding="no",
            diabetes="no",
            weightLoss="no",
            appetiteReduced="no",
            swellingOrFluid="no",
            frailtyTold="no",
            recentIllness="no",
        )

    def test_fractional_height_and_measured_weight_have_distinct_roles(self):
        for stage in ("G3a", "G3b", "G4", "G5"):
            for kg in (60, 83.5):
                with self.subTest(stage=stage, weight=kg):
                    profile = self.make_profile(stage).model_copy(
                        update={"age": 18, "heightCm": 165.5, "weightKg": kg}
                    )
                    result = calculate_reference(profile)
                    self.assertEqual(result["calculationWeight"], {
                        "basis": "bmi-22", "valueKg": 60.25855, "measurementDate": None,
                    })
                    self.assertEqual(result["energyReference"], {
                        "min": 1506.46375, "max": 2109.04925, "unit": "kcal/day",
                    })
                    self.assertEqual(result["proteinReference"]["value"], 48.20684)
                    self.assertAlmostEqual(result["bmi"], kg / 1.655 ** 2)

    def test_g1_provides_energy_without_protein_target(self):
        result = calculate_reference(self.make_profile("G1"))

        self.assertEqual(result["status"], "reference-available")
        self.assertEqual(
            result["energyReference"],
            {"min": 1408.0, "max": 1971.2, "unit": "kcal/day"},
        )
        self.assertIsNone(result["proteinReference"])
        self.assertIsNone(result["sources"]["protein"])
        self.assertEqual(result["fieldErrors"], {})
        self.assertEqual(
            result["messages"][0]["code"],
            "protein-reference-not-set",
        )

    def test_g3a_provides_protein_reference(self):
        result = calculate_reference(self.make_profile("G3a"))

        self.assertEqual(result["status"], "reference-available")
        self.assertEqual(
            result["proteinReference"],
            {"value": 45.056, "unit": "g/day"},
        )
        self.assertEqual(result["messages"], [])

    def calculate_with_changes(self, **changes):
        data = self.make_profile("G3a").model_dump()
        data.update(changes)

        # Revalidate changed data rather than bypassing the schema.
        profile = ProfileInput.model_validate(data)
        return calculate_reference(profile)

    def assert_no_references(self, result):
        self.assertIsNone(result["energyReference"])
        self.assertIsNone(result["proteinReference"])
        self.assertEqual(
            result["sources"],
            {"energy": None, "protein": None},
        )

    def test_g2_provides_energy_without_protein_target(self):
        result = self.calculate_with_changes(ckdStage="G2")

        self.assertEqual(result["status"], "reference-available")
        self.assertEqual(
            result["energyReference"],
            {"min": 1408.0, "max": 1971.2, "unit": "kcal/day"},
        )
        self.assertIsNone(result["proteinReference"])
        self.assertIsNone(result["sources"]["protein"])
        self.assertEqual(result["fieldErrors"], {})

    def test_missing_required_answers_are_incomplete(self):
        for field in ("heightCm", "weightMeasuredOn", "diabetes"):
            with self.subTest(field=field):
                result = self.calculate_with_changes(**{field: None})

                self.assertEqual(result["status"], "incomplete")
                self.assert_no_references(result)
                self.assertTrue(
                    any(
                        message["field"] == field
                        and message["code"] == "required-for-reference"
                        for message in result["messages"]
                    )
                )

    def test_unknown_diabetes_does_not_block_calculation(self):
        result = self.calculate_with_changes(diabetes="unknown")

        self.assertEqual(result["status"], "reference-available")
        self.assertEqual(
            result["proteinReference"],
            {"value": 45.056, "unit": "g/day"},
        )

    def test_unknown_critical_answers_are_incomplete(self):
        for field in ("ckdStage", "dialysis", "swellingOrFluid"):
            with self.subTest(field=field):
                result = self.calculate_with_changes(
                    **{field: "unknown"}
                )

                self.assertEqual(result["status"], "incomplete")
                self.assert_no_references(result)
                self.assertTrue(
                    any(
                        message["field"] == field
                        and message["code"] == "answer-needs-confirmation"
                        for message in result["messages"]
                    )
                )

    def test_known_conditions_outside_scope(self):
        cases = (
            {"age": 17},
            {"dialysis": "yes"},
            {"transplant": "yes"},
            {"pregnantOrBreastfeeding": "yes"},
        )

        for changes in cases:
            with self.subTest(changes=changes):
                result = self.calculate_with_changes(**changes)

                self.assertEqual(
                    result["status"], "outside-v1-scope"
                )
                self.assert_no_references(result)

    def test_recent_health_changes_require_review(self):
        fields = (
            "weightLoss",
            "appetiteReduced",
            "swellingOrFluid",
            "frailtyTold",
            "recentIllness",
        )

        for field in fields:
            with self.subTest(field=field):
                result = self.calculate_with_changes(**{field: "yes"})

                self.assertEqual(result["status"], "review-needed")
                self.assert_no_references(result)
                self.assertTrue(
                    any(
                        message["field"] == field
                        and message["code"] == "health-change-needs-review"
                        for message in result["messages"]
                    )
                )

    def test_g1_and_g2_still_require_other_conditions(self):
        for stage in ("G1", "G2"):
            with self.subTest(stage=stage, condition="missing-height"):
                result = self.calculate_with_changes(
                    ckdStage=stage,
                    heightCm=None,
                )

                self.assertEqual(result["status"], "incomplete")
                self.assert_no_references(result)

            with self.subTest(stage=stage, condition="swelling"):
                result = self.calculate_with_changes(
                    ckdStage=stage,
                    swellingOrFluid="yes",
                )

                self.assertEqual(result["status"], "review-needed")
                self.assert_no_references(result)

    def test_dialysis_type_cannot_exist_without_dialysis(self):
        result = self.calculate_with_changes(
            dialysis="no",
            dialysisType="haemodialysis",
        )

        self.assertEqual(result["status"], "invalid-input")
        self.assertIn("dialysisType", result["fieldErrors"])
        self.assertIsNone(result["profileSnapshot"])
        self.assert_no_references(result)

    def test_previous_weight_requires_matching_date(self):
        result = self.calculate_with_changes(
            weightLoss="yes",
            previousWeightKg=65.0,
            previousWeightOn=None,
        )

        self.assertEqual(result["status"], "invalid-input")
        self.assertIn("previousWeightOn", result["fieldErrors"])
        self.assert_no_references(result)

    def test_previous_date_cannot_follow_current_date(self):
        result = self.calculate_with_changes(
            weightLoss="yes",
            previousWeightKg=65.0,
            previousWeightOn="2026-11-20",
            weightMeasuredOn="2026-11-19",
        )

        self.assertEqual(result["status"], "invalid-input")
        self.assertIn("previousWeightOn", result["fieldErrors"])
        self.assert_no_references(result)

    def test_unknown_previous_weight_cannot_have_values(self):
        result = self.calculate_with_changes(
            weightLoss="yes",
            previousWeightUnknown=True,
            previousWeightKg=65.0,
            previousWeightOn="2026-11-01",
        )

        self.assertEqual(result["status"], "invalid-input")
        self.assertIn("previousWeightKg", result["fieldErrors"])
        self.assertIn("previousWeightOn", result["fieldErrors"])

    def test_status_priority_retains_all_messages(self):
        cases = (
            (
                {
                    "dialysisType": "haemodialysis",
                    "age": 17,
                    "swellingOrFluid": "yes",
                    "heightCm": None,
                },
                "invalid-input",
                {
                    "inconsistent-dialysis-type",
                    "adult-reference-only",
                    "health-change-needs-review",
                    "required-for-reference",
                },
            ),
            (
                {
                    "age": 17,
                    "swellingOrFluid": "yes",
                    "heightCm": None,
                },
                "outside-v1-scope",
                {
                    "adult-reference-only",
                    "health-change-needs-review",
                    "required-for-reference",
                },
            ),
            (
                {
                    "swellingOrFluid": "yes",
                    "heightCm": None,
                },
                "review-needed",
                {
                    "health-change-needs-review",
                    "required-for-reference",
                },
            ),
        )

        for changes, expected_status, expected_codes in cases:
            with self.subTest(status=expected_status):
                result = self.calculate_with_changes(**changes)

                self.assertEqual(result["status"], expected_status)
                self.assert_no_references(result)

                actual_codes = {
                    message["code"]
                    for message in result["messages"]
                }
                self.assertTrue(
                    expected_codes.issubset(actual_codes)
                )

    def test_age_65_does_not_change_coefficients(self):
        age_64 = self.calculate_with_changes(age=64)
        age_65 = self.calculate_with_changes(age=65)

        self.assertEqual(age_65["status"], "reference-available")
        self.assertEqual(
            age_64["energyReference"],
            age_65["energyReference"],
        )
        self.assertEqual(
            age_64["proteinReference"],
            age_65["proteinReference"],
        )

    def test_g1_result_does_not_reuse_previous_protein_value(self):
        g3a = self.calculate_with_changes(ckdStage="G3a")
        g1 = self.calculate_with_changes(ckdStage="G1")

        self.assertEqual(
            g3a["proteinReference"],
            {"value": 45.056, "unit": "g/day"},
        )
        self.assertIsNone(g1["proteinReference"])
        self.assertIsNone(g1["sources"]["protein"])

        # Calculating another result must not mutate the earlier result.
        self.assertEqual(
            g3a["proteinReference"],
            {"value": 45.056, "unit": "g/day"},
        )


if __name__ == "__main__":
    unittest.main()