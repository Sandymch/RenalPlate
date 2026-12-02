"""
Recipe workbook -> Explore Food importer (DQ-RECIPE-001; DH-REC-001 §7, §8, §14; D-143).

Reads a recipe workbook in the DQ-RECIPE-001 format (sheets "Recipes" and "Ingredient calculation")
and writes:
  1. src/services/explore/recipeItems.json: ONLY recipes that are format-valid AND released:
     review_status = approved, reviewer and review_date filled, publication = Authorised,
     evidence_status = checked, recipe_origin team-authored or adapted-from, reuse permission known,
     and not an example record (RCP-EXAMPLE-…).
  2. a report (Markdown, --report) with every row's outcome: invalid (format errors), held (valid
     but not released, with the reasons) or imported.

Nothing is inferred: blank stays blank, nothing is translated, no allergens are derived from
ingredients, and calculated nutrition must add up from the ingredient rows.

Usage:  pip install openpyxl
        python3 scripts/recipes_to_explore.py <recipes.xlsx> [--report out.md] [--check]
        [--require-calculation]   (refuse source-published nutrition; every recipe must be calculated)
Exit code 1 when any row has format errors (so --check can be used before handing a file over).
"""
import argparse, json, math, re, sys
from decimal import Decimal, ROUND_HALF_UP
from pathlib import Path

try:
    import openpyxl
except ImportError:  # pragma: no cover
    sys.exit('openpyxl is needed: pip install openpyxl')

ROOT = Path(__file__).resolve().parent.parent
OUT_JSON = ROOT / 'src' / 'services' / 'explore' / 'recipeItems.json'

ALLERGENS = ['crustaceans', 'mango', 'peanuts', 'milk', 'egg', 'tree-nuts', 'sesame', 'gluten', 'soy', 'fish', 'sulphites']
NONE_FOUND = 'none-found'
CATEGORIES = ['main', 'light', 'snack']
ORIGINS = ['team-authored', 'adapted-from', 'reference-only']
BASES = ['calculated', 'source-published']
BANNED = re.compile(r'kidney[- ]?(friendly|safe)|ckd[- ]?(approved|friendly|safe)|renal diet|\bsafe\b|recommended|suitable for|allergy[- ]?safe'
                    r'|healthy for you|good for your|\b(low|high)[- ](protein|sodium|salt|potassium|phosphorus|sugar|fat|carb)', re.I)
# per-serving nutrient columns -> app field, rounding step, tolerance for the calculation check.
# Every nutrient is checked (D-159): a value stated for a calculated recipe must be backed by the
# ingredient rows; otherwise it has to stay blank (unknown), and the recipe is rejected until then.
NUTRIENTS = {
    'energy_kcal': ('energyKcal', '1', 1.0), 'protein_g': ('proteinG', '0.1', 0.15),
    'sodium_mg': ('sodiumMg', '1', 1.0), 'carbohydrate_g': ('carbohydratesG', '0.1', 0.15),
    'total_sugars_g': ('totalSugarsG', '0.1', 0.15), 'saturated_fat_g': ('saturatedFatG', '0.1', 0.15),
    'added_sugars_g': ('addedSugarsG', '0.1', 0.15), 'trans_fat_g': ('transFatG', '0.1', 0.15),
    'potassium_mg': ('potassiumMg', '1', 1.0), 'phosphorus_mg': ('phosphorusMg', '1', 1.0),
}
# recipe units whose grams can be checked against quantity_g in the calculation sheet
GRAMS_PER_UNIT = {'g': 1.0, 'kg': 1000.0}
REQUIRED_TEXT = ['recipe_id', 'english_name', 'category', 'serving_description', 'ingredients', 'steps',
                 'nutrition_basis', 'nutrition_method', 'recipe_origin', 'reuse_permission', 'evidence_status', 'research_date']
DATE = re.compile(r'^\d{4}-\d{2}-\d{2}$')
URL = re.compile(r'^https?://\S+$')


def text(v):
    if v is None:
        return ''
    if hasattr(v, 'strftime'):
        return v.strftime('%Y-%m-%d')
    return str(v).strip()


def number(v):
    """'' -> None (unknown). A real, finite number -> float. Anything else (n/a, ~5, 5g, nan, inf) -> ValueError."""
    if v is None or text(v) == '':
        return None
    if isinstance(v, bool):
        raise ValueError
    x = float(v) if isinstance(v, (int, float)) else float(text(v))  # raises on '~5', 'n/a', '5 g'
    if not math.isfinite(x):  # float() accepts 'nan' and 'inf'; neither is a measurement (D-159)
        raise ValueError
    return x


def rounded(x, step):
    return float(Decimal(str(x)).quantize(Decimal(step), rounding=ROUND_HALF_UP))


def sheet_rows(wb, name):
    if name not in wb.sheetnames:
        return None
    ws = wb[name]
    head = [text(c.value) for c in ws[1]]
    out = []
    for i, r in enumerate(ws.iter_rows(min_row=2, values_only=True), start=2):
        row = dict(zip(head, r))
        if any(text(v) for v in row.values()):
            row['_row'] = i
            out.append(row)
    return out


def parse_ingredients(raw, errors):
    items = []
    for n, line in enumerate([l for l in str(raw).splitlines() if l.strip()], start=1):
        parts = [p.strip() for p in line.split('|')]
        if len(parts) not in (3, 4):
            errors.append(f'ingredients line {n}: use "quantity | unit | ingredient | note" ({line!r})')
            continue
        qty, unit, name = parts[0], parts[1], parts[2]
        note = parts[3] if len(parts) == 4 else ''
        try:
            q = number(qty)
        except ValueError:
            q = None
        if q is None or q <= 0:
            errors.append(f'ingredients line {n}: quantity must be a number above 0 ({qty!r})')
        if not unit or not name:
            errors.append(f'ingredients line {n}: unit and ingredient are required')
        items.append({'quantity': qty, 'unit': unit, 'name': name, **({'note': note} if note else {})})
    if not items:
        errors.append('ingredients: at least one line')
    return items


def parse_steps(raw, errors, warnings):
    steps = []
    for n, line in enumerate([l for l in str(raw).splitlines() if l.strip()], start=1):
        m = re.match(r'^\s*(\d+)[.)]\s+(.+)$', line)
        if not m or int(m.group(1)) != n:
            errors.append(f'steps line {n}: number each step "1. …", "2. …" in order ({line[:40]!r})')
            continue
        steps.append(m.group(2).strip())
    if not 3 <= len(steps) <= 8:
        warnings.append(f'{len(steps)} steps (3 to 8 recommended)')
    return steps


def parse_allergens(row, errors):
    raw = text(row.get('allergens')).lower()
    note = text(row.get('allergen_check_note'))
    if raw == '':
        if note:
            errors.append('allergen_check_note is filled but allergens is blank (write "none-found" if nothing matched)')
        return None  # not checked -> "Allergens not listed"
    if not note:
        errors.append('allergens filled without allergen_check_note (say what was checked)')
    if raw == NONE_FOUND:
        return []  # checked, nothing matched -> "No allergens declared"
    keys = [k.strip() for k in raw.split(',') if k.strip()]
    bad = [k for k in keys if k not in ALLERGENS]
    if bad or NONE_FOUND in keys:
        errors.append(f'allergens: unknown {bad or [NONE_FOUND]} (use {", ".join(ALLERGENS)}, or "none-found" on its own)')
    return [k for k in keys if k in ALLERGENS]


def same_name(a):
    return re.sub(r'\s+', ' ', str(a or '')).strip().casefold()


def grams(v):
    try:
        return number(v)
    except ValueError:
        return None


def check_calculation(rid, row, calc, errors, servings, ingredients):
    mine = [c for c in calc if text(c.get('recipe_id')) == rid]
    if not mine:
        errors.append('nutrition_basis is calculated but there are no "Ingredient calculation" rows for this recipe')
        return
    for c in mine:
        if not text(c.get('database_item_code')) and not text(c.get('database_item_name')):
            errors.append(f'Ingredient calculation row {c["_row"]}: database_item_code or database_item_name is required')
        if text(c.get('raw_or_cooked')).lower() not in ('raw', 'cooked', 'as sold'):
            errors.append(f'Ingredient calculation row {c["_row"]}: raw_or_cooked must be raw, cooked or as sold')
        g = grams(c.get('quantity_g'))
        if g is None or g <= 0:
            errors.append(f'Ingredient calculation row {c["_row"]}: quantity_g must be a number above 0 ({text(c.get("quantity_g"))!r})')
        for col in NUTRIENTS:
            v = grams(c.get(col))
            if v is not None and v < 0:
                errors.append(f'Ingredient calculation row {c["_row"]}: {col} cannot be negative')
    # the calculation rows must be the recipe's own ingredients, one row each (D-159)
    listed = sorted(same_name(i['name']) for i in ingredients)
    rows = sorted(same_name(c.get('ingredient')) for c in mine)
    if listed != rows:
        missing = sorted(n for n in set(listed) if listed.count(n) > rows.count(n))
        extra = sorted(n for n in set(rows) if rows.count(n) > listed.count(n))
        errors.append('Ingredient calculation rows do not match the recipe ingredients'
                      + (f'; not calculated: {", ".join(missing)}' if missing else '')
                      + (f'; not in the recipe: {", ".join(extra)}' if extra else ''))
    else:
        # where the recipe gives a weight, the calculation must use that weight
        for i in ingredients:
            per = GRAMS_PER_UNIT.get(i['unit'].strip().lower())
            q = grams(i['quantity'])
            if per is None or q is None:
                continue
            for c in mine:
                g = grams(c.get('quantity_g'))
                if same_name(c.get('ingredient')) == same_name(i['name']) and g is not None and abs(g - q * per) > 0.01:
                    errors.append(f'{i["name"]}: the recipe lists {q:g} {i["unit"]} but the calculation uses {g:g} g')
    for col, (_, step, tol) in NUTRIENTS.items():
        try:
            stated = number(row.get(col))
            parts = [number(c.get(col)) for c in mine]
        except ValueError:
            errors.append(f'{col}: not a number in the calculation sheet')
            continue
        if stated is None:
            continue
        if any(p is None for p in parts):
            errors.append(f'{col}: stated per serving, but the ingredient rows do not all give it; leave it blank (unknown) or add the values')
            continue
        expected = rounded(sum(parts) / servings, step)
        if abs(expected - stated) > tol + 1e-9:
            errors.append(f'{col}: stated {stated:g} per serving, ingredient rows give {expected:g} (sum ÷ {servings:g} servings)')


def validate(row, calc, require_calculation):
    errors, warnings, holds = [], [], []
    rid = text(row.get('recipe_id'))
    for col in REQUIRED_TEXT:
        if not text(row.get(col)):
            errors.append(f'{col} is required')
    if rid and not re.match(r'^RCP-(\d{3}|EXAMPLE-\d{3})$', rid):
        errors.append('recipe_id must look like RCP-001')
    name = text(row.get('english_name'))
    for col in ('english_name', 'chinese_name', 'serving_description', 'steps', 'ingredients'):
        m = BANNED.search(text(row.get(col)))
        if m:
            errors.append(f'{col}: remove claim wording "{m.group(0)}"')
    if text(row.get('category')) and text(row.get('category')) not in CATEGORIES:
        errors.append(f'category must be one of {CATEGORIES}')
    try:
        servings = number(row.get('servings_produced'))
    except ValueError:
        servings = None
    if not servings or servings <= 0:
        errors.append('servings_produced must be a number above 0')
    values = {}
    for col, (field, _, _) in NUTRIENTS.items():
        try:
            v = number(row.get(col))
        except ValueError:
            errors.append(f'{col}: must be a number or blank ({text(row.get(col))!r})')
            continue
        if v is not None and v < 0:
            errors.append(f'{col}: cannot be negative')
        values[field] = v
    if values.get('energyKcal') is None or values.get('proteinG') is None:
        errors.append('energy_kcal and protein_g are required per serving')

    basis = text(row.get('nutrition_basis'))
    if basis and basis not in BASES:
        errors.append(f'nutrition_basis must be one of {BASES}')
    if basis == 'calculated':
        if not text(row.get('nutrition_database')):
            errors.append('nutrition_database is required for calculated nutrition')
        if not URL.match(text(row.get('nutrition_database_url'))):
            errors.append('nutrition_database_url (http/https) is required for calculated nutrition')
        if servings:
            check_calculation(rid, row, calc, errors, servings, parse_ingredients(row.get('ingredients') or '', []))
    if basis == 'source-published':
        if require_calculation:
            errors.append('this import requires calculated nutrition (source-published refused by --require-calculation)')
        if not text(row.get('nutrition_source_title')) or not URL.match(text(row.get('nutrition_source_url'))):
            errors.append('nutrition_source_title and nutrition_source_url are required for source-published nutrition')
        if text(row.get('recipe_origin')) != 'adapted-from' or text(row.get('ingredient_changes')).lower() not in ('none',):
            errors.append('source-published nutrition needs recipe_origin = adapted-from and ingredient_changes = none (same recipe, same serving)')

    origin = text(row.get('recipe_origin'))
    if origin and origin not in ORIGINS:
        errors.append(f'recipe_origin must be one of {ORIGINS}')
    if origin == 'adapted-from' and (not text(row.get('source_title')) or not URL.match(text(row.get('source_url')))):
        errors.append('adapted-from needs source_title and source_url')
    perm = text(row.get('reuse_permission'))
    if perm and not (perm in ('own work', 'permission obtained', 'unknown') or perm.startswith('licence:')):
        errors.append('reuse_permission must be "own work", "licence: …", "permission obtained" or "unknown"')
    if text(row.get('evidence_status')) not in ('checked', 'unverified'):
        errors.append('evidence_status must be checked or unverified')
    for col in ('research_date', 'review_date'):
        if text(row.get(col)) and not DATE.match(text(row.get(col))):
            errors.append(f'{col} must be YYYY-MM-DD')

    ingredients = parse_ingredients(row.get('ingredients') or '', errors)
    steps = parse_steps(row.get('steps') or '', errors, warnings)
    allergens = parse_allergens(row, errors)
    if allergens is None:
        warnings.append('allergens not checked (shown as "Allergens not listed")')

    # valid but not released
    if rid.startswith('RCP-EXAMPLE'):
        holds.append('example record (never imported)')
    if origin == 'reference-only':
        holds.append('reference-only: research record, never imported')
    if perm == 'unknown':
        holds.append('reuse permission unknown')
    if text(row.get('evidence_status')) != 'checked':
        holds.append('evidence not checked')
    if text(row.get('review_status')).lower() != 'approved' or not text(row.get('reviewer')) or not text(row.get('review_date')):
        holds.append('team review not recorded (review_status = approved, reviewer, review_date)')
    if text(row.get('publication')) != 'Authorised':
        holds.append('publication is not Authorised')

    item = None
    if not errors:
        src = ({'label': text(row.get('source_title')), 'url': text(row.get('source_url'))} if origin == 'adapted-from'
               else {'label': 'RenalPlate team', 'url': None})
        nsrc = ({'label': text(row.get('nutrition_database')), 'url': text(row.get('nutrition_database_url')), 'method': text(row.get('nutrition_method'))}
                if basis == 'calculated' else
                {'label': text(row.get('nutrition_source_title')), 'url': text(row.get('nutrition_source_url')), 'method': text(row.get('nutrition_method'))})
        item = {
            'id': rid.lower(), 'type': 'recipe', 'status': 'published', 'publishApproved': True,
            'title': name, 'originalName': text(row.get('chinese_name')) or None, 'category': text(row.get('category')),
            'servingDescription': text(row.get('serving_description')),
            'proteinG': values['proteinG'], 'energyKcal': values['energyKcal'],
            'nutrients': {f: v for f, v in values.items() if f not in ('proteinG', 'energyKcal')},
            'allergens': allergens, 'ingredients': ingredients,
            'ingredientNote': text(row.get('nutrition_limitations')) or None,
            'nutritionSource': nsrc, 'source': src, 'version': text(row.get('research_date')),
            'lastVerified': text(row.get('research_date')),
            'review': {'reviewer': text(row.get('reviewer')), 'scope': 'team content and clinical review', 'date': text(row.get('review_date'))},
            'recipe': {'servingsProduced': servings, 'steps': steps, 'cookingMethod': text(row.get('cooking_method')) or None,
                       'attribution': 'RenalPlate team' if origin == 'team-authored' else f"Adapted from {text(row.get('source_title'))}",
                       'reusePermission': perm, 'origin': origin},
        }
    return {'id': rid or f'row {row["_row"]}', 'name': name, 'errors': errors, 'warnings': warnings, 'holds': holds, 'item': item}


def run(path, require_calculation=False):
    wb = openpyxl.load_workbook(path, data_only=True)
    recipes = sheet_rows(wb, 'Recipes')
    if recipes is None:
        raise SystemExit('the workbook needs a sheet named "Recipes"')
    calc = sheet_rows(wb, 'Ingredient calculation') or []
    results = [validate(r, calc, require_calculation) for r in recipes]
    ids = [r['id'] for r in results]
    for r in results:
        if ids.count(r['id']) > 1:
            r['errors'].append('recipe_id is used more than once')
    return results


def report(results, name):
    imported = [r for r in results if not r['errors'] and not r['holds']]
    lines = ['# Recipe import report', '', f'Source: {name}. Generated by scripts/recipes_to_explore.py.', '',
             f'Imported into the app: **{len(imported)}** of {len(results)}.', '',
             '| Recipe | Outcome | Details |', '|---|---|---|']
    for r in results:
        outcome = 'invalid' if r['errors'] else 'held' if r['holds'] else 'imported'
        detail = '; '.join(r['errors'] or r['holds'] or ['ready']) + (f" (note: {'; '.join(r['warnings'])})" if r['warnings'] else '')
        lines.append(f"| {r['id']} {r['name']} | {outcome} | {detail.replace('|', '/')} |")
    return '\n'.join(lines) + '\n'


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('workbook')
    ap.add_argument('--report')
    ap.add_argument('--out', default=str(OUT_JSON))
    ap.add_argument('--check', action='store_true', help='validate only, write nothing')
    ap.add_argument('--require-calculation', action='store_true')
    a = ap.parse_args()
    results = run(a.workbook, a.require_calculation)
    name = re.sub(r'^[0-9a-f]{8}-', '', Path(a.workbook).name)
    for r in results:
        outcome = 'INVALID' if r['errors'] else 'HELD' if r['holds'] else 'IMPORT'
        print(f"{outcome:8} {r['id']}: " + '; '.join(r['errors'] or r['holds'] or ['ready']))
        for w in r['warnings']:
            print(f"         note: {w}")
    if a.report:
        Path(a.report).write_text(report(results, name), encoding='utf-8')
    if not a.check:
        items = [r['item'] for r in results if not r['errors'] and not r['holds']]
        Path(a.out).write_text(json.dumps({'generatedFrom': name, 'items': items}, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
        print(f'{len(items)} of {len(results)} recipes written to {a.out}')
    sys.exit(1 if any(r['errors'] for r in results) else 0)


if __name__ == '__main__':
    main()
