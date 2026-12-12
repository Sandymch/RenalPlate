import json
import os
import unittest
from pathlib import Path
from unittest.mock import patch

from fastapi.testclient import TestClient

from services.tfda_food_service import load_catalog
from test_goal_api import app, unauthenticated_user


URL = "/foods/tfda/nutrition"
BODY = {"foodId": "FIXTURE", "version": "fixture-v1", "quantity": 150, "unit": "g"}
SOURCE = {
    "version": "fixture-v1", "publisher": "Test publisher", "dataset": "Test dataset",
    "inputFile": "test.zip", "csvMember": "test.csv", "inputSha256": "fixture",
}
FOOD = {
    "id": "FIXTURE", "approved": True, "metadataConflict": False,
    "per100g": {"energyKcal": 120, "crudeProteinG": None},
    "nutritionStatus": {"energyKcal": "available", "crudeProteinG": "missing"},
}


class TfdaFoodApiTests(unittest.TestCase):
    def setUp(self):
        self.client = TestClient(app)
        self.addCleanup(self.client.close)
        self.addCleanup(app.dependency_overrides.clear)
        self.addCleanup(load_catalog.cache_clear)
        self.read_catalog = self.enterContext(patch("services.tfda_food_service.Path")).return_value.read_bytes
        self.enterContext(patch.dict(os.environ, {"TFDA_FOOD_CATALOG": "fixture.json"}))
        app.dependency_overrides[unauthenticated_user] = lambda: {"uid": "test-user"}
        self.write_catalog(FOOD)

    def write_catalog(self, *items):
        self.read_catalog.return_value = json.dumps({"source": SOURCE, "items": items}).encode("utf-8")
        load_catalog.cache_clear()

    def test_grams_preserve_missing_value_and_source(self):
        response = self.client.post(URL, json=BODY)
        self.assertEqual(response.status_code, 200)
        data = response.json()["data"]
        self.assertEqual(data["edibleGrams"], 150)
        self.assertEqual(data["nutrition"], {"energyKcal": 180, "crudeProteinG": None})
        self.assertEqual(data["nutritionStatus"], FOOD["nutritionStatus"])
        self.assertEqual(data["source"], SOURCE)
        self.assertEqual(data["version"], BODY["version"])

    def test_serving_requires_documented_grams(self):
        request = BODY | {"quantity": 1.5, "unit": "serving"}
        response = self.client.post(URL, json=request)
        self.assertEqual(response.status_code, 422)
        self.assertEqual(response.json()["error"]["code"], "SERVING_UNAVAILABLE")
        self.write_catalog(FOOD | {"serving": {"grams": 40, "evidence": "Fixture label, 40 g per serving"}})
        response = self.client.post(URL, json=request)
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()["data"]["edibleGrams"], 60)
        self.assertEqual(response.json()["data"]["nutrition"]["energyKcal"], 72)

    def test_exact_version_and_approval_are_required(self):
        self.assertEqual(self.client.post(URL, json=BODY | {"version": "fixture-v2"}).status_code, 404)
        pending = {key: value for key, value in FOOD.items() if key != "approved"}
        self.write_catalog(pending)
        self.assertEqual(self.client.post(URL, json=BODY).status_code, 404)
        with patch.dict(os.environ, {"TFDA_FOOD_CATALOG": ""}):
            self.assertEqual(self.client.post(URL, json=BODY).status_code, 404)

    def test_conflicts_block_even_an_approved_food(self):
        self.write_catalog(FOOD | {"nutritionStatus": {"energyKcal": "available", "crudeProteinG": "conflict"}})
        response = self.client.post(URL, json=BODY)
        self.assertEqual(response.status_code, 409)
        error = response.json()["error"]
        self.assertEqual(error["code"], "FOOD_DATA_CONFLICT")
        self.assertEqual(error["nutritionStatus"]["crudeProteinG"], "conflict")
        self.assertEqual(error["source"], SOURCE)
        self.write_catalog(FOOD | {"metadataConflict": True})
        self.assertEqual(self.client.post(URL, json=BODY).status_code, 409)

    def test_invalid_request_and_access(self):
        for fields in ({"quantity": 0}, {"quantity": -1}, {"quantity": True}, {"quantity": "10"},
                       {"unit": "kg"}, {"version": ""}):
            with self.subTest(fields=fields):
                self.assertEqual(self.client.post(URL, json=BODY | fields).status_code, 422)
        app.dependency_overrides.clear()
        self.assertEqual(self.client.post(URL, json=BODY).status_code, 401)

    def test_invalid_catalog_fails_closed(self):
        self.write_catalog(FOOD, FOOD)
        self.assertEqual(self.client.post(URL, json=BODY).status_code, 503)

    def test_ml_requires_a_food_specific_density(self):
        request = BODY | {"unit": "ml", "quantity": 100}
        self.assertEqual(self.client.post(URL, json=request).json()["error"]["code"], "PORTION_UNAVAILABLE")
        density = {"grams": 1.2, "label": "mL", "sourceUrl": "https://example.com/density",
                   "evidence": "Fixture: 1.2 grams per mL in the sampled liquid state."}
        self.write_catalog(FOOD | {"portions": {"ml": density}})
        response = self.client.post(URL, json=request)
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()["data"]["edibleGrams"], 120)
        self.assertEqual(response.json()["data"]["nutrition"], {"energyKcal": 144, "crudeProteinG": None})
        self.assertEqual(response.json()["data"]["portion"], density)


class IntegrationCatalogTests(unittest.TestCase):
    def test_verified_catalog_calculation(self):
        path = Path(__file__).resolve().parents[1] / "data/tfda_first_batch.json"
        with TestClient(app) as client, patch.dict(os.environ, {"TFDA_FOOD_CATALOG": str(path)}), patch.dict(
            app.dependency_overrides, {unauthenticated_user: lambda: {"uid": "test-user"}},
        ):
            source, items = load_catalog(str(path))
            gram_only_additions = {
                "R7300501": (285, 18.5), "J0400603": (105, 23), "E1100101": (21, 2.1),
                "B1000301": (146, 4.2), "J2100201": (122, 19.9), "B0900201": (50, 1.1),
                "R7300401": (352, 15.6),
            }
            self.assertEqual(len(items), 57)
            self.assertTrue({
                "A0550601", "K0112101", "K0150301", "B0900202", "E1500301", "I0321201",
            } | gram_only_additions.keys() <= {key[0] for key in items})
            self.assertTrue(all(food.approved for food in items.values()))
            request = BODY | {"foodId": "A0550601", "version": source.version}
            response = client.post(URL, json=request)
            self.assertEqual(response.status_code, 200)
            self.assertEqual(response.json()["data"]["nutrition"], {"energyKcal": 274.5, "crudeProteinG": 4.65})
            poached = client.post(URL, json=request | {"foodId": "K0122101", "quantity": 55})
            self.assertEqual(poached.status_code, 200)
            self.assertEqual(poached.json()["data"]["nutrition"], {"energyKcal": 80.85, "crudeProteinG": 6.38})
            self.assertEqual(client.post(URL, json=request | {"unit": "serving"}).status_code, 422)
            for (food_id, version), food in items.items():
                with self.subTest(food_id=food_id):
                    result = client.post(URL, json=request | {"foodId": food_id, "version": version, "quantity": 100})
                    self.assertEqual(result.status_code, 200)
                    self.assertEqual(result.json()["data"]["nutrition"], food.per100g.model_dump())
            self.assertEqual(items[("E1500301", source.version)].per100g.model_dump(),
                             {"energyKcal": 24, "crudeProteinG": 1.6})
            for food_id, energy, protein in (("D0800401", 84, 1.4), ("E5000101", 18, 2.2)):
                with self.subTest(food_id=food_id):
                    result = client.post(URL, json=request | {"foodId": food_id, "quantity": 100})
                    self.assertEqual(result.json()["data"]["nutrition"], {"energyKcal": energy, "crudeProteinG": protein})
            new_bowls = [
                ("E5000101", 1, 31.7, 5.706, 0.6974),
                ("E30001", 1, 74, 17.02, 0.962),
                ("D0800401", 0.5, 79.25, 66.57, 1.1095),
                ("D3200501", 1, 115.2, 51.84, 0.2304),
                ("D1900301", 1, 160.6, 52.998, 1.4454),
            ]
            for food_id, quantity, grams, energy, protein in new_bowls:
                with self.subTest(food_id=food_id):
                    result = client.post(URL, json=request | {"foodId": food_id, "unit": "bowl", "quantity": quantity})
                    self.assertEqual(result.status_code, 200)
                    data = result.json()["data"]
                    self.assertAlmostEqual(data["edibleGrams"], grams)
                    self.assertAlmostEqual(data["nutrition"]["energyKcal"], energy)
                    self.assertAlmostEqual(data["nutrition"]["crudeProteinG"], protein)
                    self.assertIn("250 mL", data["portion"]["label"])
                    self.assertIn("canada.ca", data["portion"]["sourceUrl"])
            for food_id, (energy, protein) in gram_only_additions.items():
                with self.subTest(food_id=food_id):
                    food_request = request | {"foodId": food_id, "quantity": 100}
                    result = client.post(URL, json=food_request)
                    self.assertEqual(result.status_code, 200)
                    self.assertEqual(result.json()["data"]["nutrition"], {"energyKcal": energy, "crudeProteinG": protein})
                    food = items[(food_id, source.version)]
                    self.assertFalse(food.portions)
                    self.assertIsNone(food.serving)
                    self.assertEqual(client.post(URL, json=food_request | {"unit": "serving"}).status_code, 422)
            cases = [
                ("A0550601", "bowl", 0.5, 100, {"energyKcal": 183, "crudeProteinG": 3.1}),
                ("K0112101", "piece", 1, 50, {"energyKcal": 73.5, "crudeProteinG": 6.75}),
            ]
            for food_id, unit, quantity, grams, nutrition in cases:
                with self.subTest(food_id=food_id, unit=unit):
                    result = client.post(URL, json=request | {"foodId": food_id, "unit": unit, "quantity": quantity})
                    self.assertEqual(result.status_code, 200)
                    self.assertEqual(result.json()["data"]["edibleGrams"], grams)
                    self.assertEqual(result.json()["data"]["nutrition"], nutrition)
            for food_id, unit in (("K0150301", "serving"), ("B0900202", "piece"),
                                  ("E1500301", "bowl"), ("K0112101", "ml"),
                                  ("D15002", "bowl"), ("E3201203", "bowl"), ("E5000101", "plate")):
                with self.subTest(food_id=food_id, unit=unit):
                    self.assertEqual(client.post(URL, json=request | {"foodId": food_id, "unit": unit}).status_code, 422)
