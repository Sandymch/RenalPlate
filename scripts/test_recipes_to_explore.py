"""Tests for scripts/recipes_to_explore.py (python3 -m unittest scripts/test_recipes_to_explore.py). Builds workbooks in a temp folder."""
import json, subprocess, sys, tempfile, unittest
from pathlib import Path
import openpyxl

sys.path.insert(0, str(Path(__file__).resolve().parent))
import recipes_to_explore as imp  # noqa: E402

COLS = ['recipe_id', 'english_name', 'chinese_name', 'category', 'serving_description', 'servings_produced', 'energy_kcal', 'protein_g', 'sodium_mg',
        'carbohydrate_g', 'total_sugars_g', 'saturated_fat_g', 'nutrition_basis', 'nutrition_database', 'nutrition_database_url', 'nutrition_source_title',
        'nutrition_source_url', 'nutrition_method', 'ingredients', 'ingredient_changes', 'allergens', 'allergen_check_note', 'steps', 'recipe_origin',
        'source_title', 'source_url', 'reuse_permission', 'evidence_status', 'research_date', 'review_status', 'reviewer', 'review_date', 'publication']
CALC = ['recipe_id', 'ingredient', 'quantity_g', 'raw_or_cooked', 'database_item_code', 'database_item_name', 'energy_kcal', 'protein_g', 'sodium_mg',
        'carbohydrate_g', 'total_sugars_g', 'saturated_fat_g']
BASE = {
    'recipe_id': 'RCP-001', 'english_name': 'Fictional test stir-fry', 'category': 'light', 'serving_description': '1 portion', 'servings_produced': 2,
    'energy_kcal': 96, 'protein_g': 2.0, 'sodium_mg': 218, 'carbohydrate_g': 8.6, 'total_sugars_g': 4.9, 'saturated_fat_g': 0.6,
    'nutrition_basis': 'calculated', 'nutrition_database': 'Test DB v1', 'nutrition_database_url': 'https://example.org/db', 'nutrition_method': 'Sum ÷ 2',
    'ingredients': '300 | g | Cabbage | cut\n6 | g | Garlic\n13 | g | Canola oil |\n1 | g | Salt |',
    'allergens': 'none-found', 'allergen_check_note': 'All 4 ingredients checked',
    'steps': '1. Cut.\n2. Heat.\n3. Cook.', 'recipe_origin': 'team-authored', 'reuse_permission': 'own work', 'evidence_status': 'checked',
    'research_date': '2026-11-29', 'review_status': 'approved', 'reviewer': 'Test reviewer', 'review_date': '2026-11-29', 'publication': 'Authorised',
}
ROWS = [('Cabbage', 300, 'raw', 'T1', 'Cabbage', 69, 3.6, 48, 15.6, 9.6, 0.1), ('Garlic', 6, 'raw', 'T2', 'Garlic', 7.6, 0.4, 1, 1.6, 0.1, 0),
        ('Canola oil', 13, 'as sold', 'T3', 'Oil', 115, 0, 0, 0, 0, 1.0), ('Salt', 1, 'as sold', 'T4', 'Salt', 0, 0, 387, 0, 0, 0)]


def book(tmp, rows, calc=ROWS, rid='RCP-001'):
    wb = openpyxl.Workbook(); ws = wb.active; ws.title = 'Recipes'; ws.append(COLS)
    for r in rows:
        ws.append([r.get(c) for c in COLS])
    wc = wb.create_sheet('Ingredient calculation'); wc.append(CALC)
    for r in calc:
        wc.append([rid, *r])
    p = Path(tmp) / 'r.xlsx'; wb.save(p); return p


def outcome(tmp, **changes):
    r = imp.run(book(tmp, [{**BASE, **changes}]))[0]
    return r


class RecipeImporter(unittest.TestCase):
    def test_released_complete_recipe_is_imported(self):
        with tempfile.TemporaryDirectory() as t:
            r = outcome(t)
            self.assertEqual((r['errors'], r['holds']), ([], []))
            self.assertEqual(r['item']['allergens'], [])
            self.assertEqual(r['item']['source'], {'label': 'RenalPlate team', 'url': None})
            self.assertEqual(r['item']['recipe']['steps'], ['Cut.', 'Heat.', 'Cook.'])
            out = Path(t) / 'out.json'
            subprocess.run([sys.executable, '-I', str(Path(imp.__file__)), str(book(t, [BASE])), '--out', str(out)], check=True, capture_output=True)
            self.assertEqual(len(json.loads(out.read_text())['items']), 1)

    def test_reference_only_and_unknown_permission_are_held_not_imported(self):
        with tempfile.TemporaryDirectory() as t:
            self.assertIn('reference-only: research record, never imported', outcome(t, recipe_origin='reference-only')['holds'])
            self.assertIn('reuse permission unknown', outcome(t, reuse_permission='unknown')['holds'])
            self.assertIn('evidence not checked', outcome(t, evidence_status='unverified')['holds'])
            self.assertIn('publication is not Authorised', outcome(t, publication=None)['holds'])
            self.assertIn('example record (never imported)', imp.run(book(t, [{**BASE, 'recipe_id': 'RCP-EXAMPLE-001'}], rid='RCP-EXAMPLE-001'))[0]['holds'])

    def test_calculation_must_add_up(self):
        with tempfile.TemporaryDirectory() as t:
            self.assertTrue(any('ingredient rows give 96' in e for e in outcome(t, energy_kcal=120)['errors']))
            self.assertTrue(any('ingredient rows give 218' in e for e in outcome(t, sodium_mg=230)['errors']))
            self.assertTrue(any('no "Ingredient calculation" rows' in e for e in imp.run(book(t, [BASE], calc=[]))[0]['errors']))

    def test_source_published_rules(self):
        with tempfile.TemporaryDirectory() as t:
            ok = dict(nutrition_basis='source-published', nutrition_source_title='Hospital handout', nutrition_source_url='https://example.org/h',
                      recipe_origin='adapted-from', source_title='Hospital handout', source_url='https://example.org/h', ingredient_changes='none')
            r = imp.run(book(t, [{**BASE, **ok}], calc=[]))[0]
            self.assertEqual(r['errors'], [])
            self.assertTrue(any('ingredient_changes = none' in e for e in imp.run(book(t, [{**BASE, **ok, 'ingredient_changes': 'less salt'}], calc=[]))[0]['errors']))
            self.assertTrue(any('--require-calculation' in e for e in imp.run(book(t, [{**BASE, **ok}], calc=[]), require_calculation=True)[0]['errors']))

    def test_format_errors(self):
        with tempfile.TemporaryDirectory() as t:
            self.assertTrue(any('must be a number or blank' in e for e in outcome(t, sodium_mg='n/a')['errors']))
            self.assertTrue(any('without allergen_check_note' in e for e in outcome(t, allergen_check_note=None)['errors']))
            self.assertTrue(any('unknown' in e for e in outcome(t, allergens='nuts')['errors']))
            self.assertTrue(any('claim wording' in e for e in outcome(t, english_name='Kidney-friendly stir-fry')['errors']))
            self.assertTrue(any('number each step' in e for e in outcome(t, steps='Cut.\nHeat.')['errors']))
            self.assertTrue(any('quantity | unit' in e for e in outcome(t, ingredients='300 g cabbage')['errors']))
            self.assertIsNone(outcome(t, allergens=None, allergen_check_note=None)['item']['allergens'])

    def test_not_a_number_and_infinity_are_rejected(self):  # D-159, PR review P2
        with tempfile.TemporaryDirectory() as t:
            for bad in ('nan', 'NaN', 'inf', '-inf', 'Infinity', float('nan'), float('inf')):
                r = outcome(t, energy_kcal=bad)
                self.assertTrue(r['errors'], bad)
                self.assertIsNone(r['item'], bad)
            self.assertTrue(any('servings_produced' in e for e in outcome(t, servings_produced='inf')['errors']))
            self.assertTrue(any('quantity must be a number above 0' in e for e in outcome(t, ingredients='nan | g | Cabbage |')['errors']))
            rows = [(ROWS[0][0], 'nan', *ROWS[0][2:]), *ROWS[1:]]
            self.assertTrue(any('quantity_g must be a number above 0' in e for e in imp.run(book(t, [BASE], calc=rows))[0]['errors']))

    def test_calculation_rows_must_be_the_recipes_own_ingredients(self):  # D-159, PR review P2
        with tempfile.TemporaryDirectory() as t:
            # negative grams in the calculation sheet
            neg = [(a, -g, *rest) for a, g, *rest in ROWS]
            self.assertTrue(any('quantity_g must be a number above 0' in e for e in imp.run(book(t, [BASE], calc=neg))[0]['errors']))
            # the recipe lists only salt, the sheet still has four ingredients
            r = imp.run(book(t, [{**BASE, 'ingredients': '1 | g | Salt |'}]))[0]
            self.assertTrue(any('not in the recipe: cabbage, canola oil, garlic' in e for e in r['errors']))
            self.assertIsNone(r['item'])
            # an ingredient missing from the sheet
            r = imp.run(book(t, [BASE], calc=ROWS[:3]))[0]
            self.assertTrue(any('not calculated: salt' in e for e in r['errors']))
            # the weight in the recipe and the weight in the calculation must agree
            r = outcome(t, ingredients='250 | g | Cabbage | cut\n6 | g | Garlic\n13 | g | Canola oil |\n1 | g | Salt |')
            self.assertTrue(any('lists 250 g but the calculation uses 300 g' in e for e in r['errors']))
            # names match regardless of case and spacing
            self.assertEqual(outcome(t, ingredients='300 | g | cabbage | cut\n6 | g |  Garlic \n13 | g | Canola  oil |\n1 | g | SALT |')['errors'], [])
            # a negative nutrient in a calculation row
            bad = [(*ROWS[0][:5], -69, *ROWS[0][6:]), *ROWS[1:]]
            self.assertTrue(any('energy_kcal cannot be negative' in e for e in imp.run(book(t, [BASE], calc=bad))[0]['errors']))

    def test_every_stated_nutrient_needs_calculation_rows(self):  # D-159, PR review P2
        global COLS
        saved = COLS
        COLS = COLS + ['potassium_mg', 'phosphorus_mg', 'added_sugars_g', 'trans_fat_g']
        try:
            with tempfile.TemporaryDirectory() as t:
                for col in ('potassium_mg', 'phosphorus_mg', 'added_sugars_g', 'trans_fat_g'):
                    r = outcome(t, **{col: 50})
                    self.assertTrue(any(e.startswith(f'{col}: stated per serving, but the ingredient rows do not all give it') for e in r['errors']), col)
                    self.assertIsNone(r['item'], col)
                # left blank, it stays unknown and the recipe still imports
                r = outcome(t)
                self.assertEqual(r['errors'], [])
                self.assertNotIn('phosphorusMg', {k: v for k, v in r['item']['nutrients'].items() if v is not None})
        finally:
            COLS = saved


if __name__ == '__main__':
    unittest.main()
