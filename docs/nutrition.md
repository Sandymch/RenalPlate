# Nutrition, goals and reminders

[Back to RenalPlate](../README.md)

## Personal Dietary Needs reminders in Nutrition review

This feature is separate from the four general food reminders. It uses the current session's saved allergy entries and foods to avoid, or the Demo profile in Demo mode. Restrictions and food preferences never create allergy entries. The check is local to the draft. It adds no fields to saved meals and does not block saving when unavailable.

The matcher uses the displayed name, structured ingredients and declared allergens for unchanged Explore foods, a limited bilingual vocabulary and unambiguous exact TFDA catalogue names and aliases. It ignores search suggestions, possible AI ingredients and alternative candidates. Unconfirmed AI names produce possible matches only. Renaming or removing a food invalidates its earlier matches. Reopened meals have only the saved names available. No result establishes absence of allergens.

## Nutrition reference and goal comparison

The preview and save paths must agree on the formula version. The backend recalculates from the saved profile. Historical goals retain their original values and weight basis.

- [KDOQI 2020, statement 3.1.1, PDF p. 43](https://healthykidneyinc.com/wp-content/uploads/2021/05/PIIS0272638620307265-1.pdf#page=43) gives 25-35 kcal/kg/day for metabolically stable adults with CKD stages 1?5D or after transplantation. Weight selection and energy needs require individual assessment.
- [KDIGO 2024, recommendation 3.3.1.1, S157](https://kdigo.org/wp-content/uploads/2026/05/KDIGO-2024-CKD-Guideline-Summary-Recommendations-and-Practice-Points.pdf#page=10) gives 0.8 g/kg/day for adults with CKD G3-G5. The app leaves G1-G2 protein unset.
- For new calculated goals, `renalplate-reference-v1.3` uses W (kg) = 22 x height (m) squared. BMI 22 is a RenalPlate simplification. Neither cited recommendation mandates this weight basis. Use unrounded W for both 25W-35W kcal/day and 0.8W g/day. For example, 160 cm gives W = 56.32 kg, 1408-1971.2 kcal/day and, for G3a-G5, 45.056 g/day.
- BMI still uses measured kg divided by height in metres squared. Measured weight and its date remain required in the profile. The derived weight has basis `bmi-22` and no measurement date. The age threshold of 18, reported stage and questionnaire gates remain unchanged. The questionnaire does not establish metabolic stability.
- Saved v1.2 goals retain their measured-weight basis and original amounts. Care Team Recommendation and Your Own Goal use supplied values. Changing versions does not migrate goals.
- Keep daily protein in grams. Total protein alone cannot identify food-group exchanges.
- Round the total and each goal endpoint separately to whole kcal or tenths of a gram. Subtract the displayed target or upper endpoint from the displayed total for an excess. A displayed tie produces no excess. Missing items stay unknown.

## TFDA nutrition lookup

The [catalogue](../backend/data/tfda_first_batch.json) contains 57 records with `approvalScope: integration-verification`. The `approved` flag enables lookup within this scope. It does not certify clinical suitability. Some records represent related samples and are hidden from the picker. Check the preparation state and unit before accepting a match.

Authenticated `POST /foods/tfda/nutrition` accepts `foodId` (TFDA integration ID),
`version` (the catalog's `source.version`), positive numeric `quantity`, and
`unit` (`g` or a documented portion unit for that item). Grams are edible weight. The response includes
per-100 g values, scaled values, nutrient statuses, and source provenance.

The server loads a local JSON snapshot from the optional
`TFDA_FOOD_CATALOG` process environment variable. Only individually reviewed
entries with `approved: true` can return calculated values. The [import script](../scripts/import_tfda_foods.py) preserves raw `每單位重` observations for review without inferring unit
names. A catalog `portions` entry specifies the unit code, edible `grams`
per unit, a label, and source evidence with a URL. An `ml` entry uses grams
per millilitre for the specific food in its sampled state.
Missing nutrition stays `null`. Nutrition or metadata conflicts return
`409 FOOD_DATA_CONFLICT`. Restart the backend after replacing the configured
snapshot. With no catalog configured, the lookup returns 404.

The backend container includes the versioned TFDA integration catalog and
sets `TFDA_FOOD_CATALOG=/app/data/tfda_first_batch.json`. For a local backend
outside Docker, set that variable to the absolute path of the same file.
The Food Log picker uses `VITE_TFDA_FOOD_LOG=true` and the backend URL.
The catalog includes source row references and sample
conditions. Each visible item uses one representative source record. Related
samples are recorded internally. A previously supported API item can retain its
original values without appearing as a duplicate in search. Visible labels are
English, with Chinese and English aliases. General terms and related sample
names prompt for confirmation. Food Log matches typed or confirmed AI food names in the original
row. When a match needs confirmation, the row offers catalog candidates.
Documented units and edible grams use the lookup API to fill editable
nutrition values. Food Log records keep the entered amount and nutrition
values at their original nutrition precision, including manual overrides.
The TFDA ID and source digest are part of the catalog and lookup API.

## Local testing

Use the [Goal Plans setup](local-testing.md#goal-plans-on-local-emulators) for the authenticated API. Also set `TFDA_FOOD_CATALOG` in the backend and `VITE_TFDA_FOOD_LOG=true` in the frontend. Demo skips the live lookup.
