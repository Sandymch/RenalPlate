"""
Food Registry -> Explore Food converter (DH-REC-001 §14 to §15, REC-D4; D-142).

Reads the team's Master Food Registry workbook and writes:
  1. src/services/explore/registryItems.json: ONLY candidates that are authorised for publication
     and pass every gate (G1 to G6). Unauthorised research candidates never enter the app bundle.
  2. a readiness report (Markdown): for every candidate, the gate results and which fields the app
     still needs before it could be listed.

Nothing is inferred: no translated names, no brands split from product names, no allergens from
ingredient text, no per-serving values from per-100 g values. Missing stays missing.

Usage:  pip install openpyxl
        python3 scripts/food_registry_to_explore.py <registry.xlsx> [--report out.md]
"""
import argparse, json, re, sys
from pathlib import Path

try:
    import openpyxl
except ImportError:  # pragma: no cover
    sys.exit('openpyxl is needed: pip install openpyxl')

ROOT = Path(__file__).resolve().parent.parent
OUT_JSON = ROOT / 'src' / 'services' / 'explore' / 'registryItems.json'
GATES = ['G1', 'G2', 'G3', 'G4', 'G5', 'G6']
GATE_NAMES = {'G1': 'identity', 'G2': 'availability', 'G3': 'ingredients & allergens', 'G4': 'nutrition', 'G5': 'clinical', 'G6': 'publication'}
PROVENANCE_RANK = {'Independently checked online': 2, 'Historical conversation claim': 1}


def rows(ws):
    head = [str(c.value).strip() if c.value is not None else '' for c in ws[1]]
    for r in ws.iter_rows(min_row=2, values_only=True):
        if r and r[0]:
            yield dict(zip(head, r))


def num(v):
    return float(v) if isinstance(v, (int, float)) else None


def clean(v):
    return str(v).strip() if v not in (None, '') else None


def load(path):
    wb = openpyxl.load_workbook(path, data_only=True, read_only=True)
    sheet = lambda name: list(rows(wb[name])) if name in wb.sheetnames else []
    return {n: sheet(n) for n in ('Master Registry', 'Six-Gate Matrix', 'Nutrition Data', 'Evidence Sources', 'Evidence Conflicts', 'Clinical Review')}


def gates_for(cid, matrix):
    """Latest framework row for the candidate (v2.0 over v1.0)."""
    mine = [m for m in matrix if m.get('Candidate ID') == cid]
    mine.sort(key=lambda m: (str(m.get('Framework') or ''), str(m.get('Batch') or '')))
    if not mine:
        return {g: 'Not recorded' for g in GATES}, None
    last = mine[-1]
    keys = {g: next((k for k in last if k.startswith(g + ' ')), None) for g in GATES}
    return {g: (clean(last.get(keys[g])) or 'Not recorded') for g in GATES}, last


def best_row(nutrition, cid, basis_prefix):
    """Most trustworthy, latest-batch row whose basis starts with the prefix."""
    mine = [n for n in nutrition if n.get('Candidate ID') == cid and str(n.get('Basis / component') or '').startswith(basis_prefix)]
    mine.sort(key=lambda n: (PROVENANCE_RANK.get(n.get('Provenance'), 0), str(n.get('Batch') or '')))
    return mine[-1] if mine else None


def nutrients(row):
    if not row:
        return None
    return {
        'proteinG': num(row.get('Protein g')), 'energyKcal': num(row.get('Energy kcal')),
        'sodiumMg': num(row.get('Sodium mg')), 'totalSugarsG': num(row.get('Sugars g')),
        'carbohydratesG': num(row.get('Carb g')), 'saturatedFatG': num(row.get('Sat fat g')),
        'transFatG': num(row.get('Trans fat g')), 'potassiumMg': num(row.get('Potassium mg')),
        'phosphorusMg': num(row.get('Phosphorus mg')),
    }


def convert(data):
    evidence = {e['Evidence ID']: e for e in data['Evidence Sources']}
    items, report = [], []
    for c in data['Master Registry']:
        cid = c['Candidate ID']
        gates, gate_row = gates_for(cid, data['Six-Gate Matrix'])
        serving = best_row(data['Nutrition Data'], cid, 'Per serving')
        pack = best_row(data['Nutrition Data'], cid, 'Whole pack')
        per100 = best_row(data['Nutrition Data'], cid, 'Per 100 g')
        n = nutrients(serving)
        ev = evidence.get((serving or {}).get('Evidence ID')) if serving else None
        authorised = str(c.get('Publication') or '').strip().lower() == 'authorised'
        all_pass = all(gates[g] == 'Pass' for g in GATES)
        conflicts = [x for x in data['Evidence Conflicts'] if x.get('Candidate ID') == cid and str(x.get('Disposition') or '').lower() not in ('resolved', 'closed')]

        # fields the app needs (catalog.js) that the registry does not provide yet
        missing = []
        if not clean(c.get('English name')):
            missing.append('English name' if c.get('Market') != 'AU' else None)
        if not clean(c.get('Brand')):
            missing.append('brand')
        if not serving or n['proteinG'] is None or n['energyKcal'] is None:
            missing.append('per-serving protein and energy')
        if serving and num(serving.get('Basis g')) is None:
            missing.append('serving size (g)')
        if not clean(c.get('Ingredients')):
            missing.append('ingredient list')
        if not clean(c.get('Allergens')):
            missing.append('allergen categories')
        if not ev or not clean(ev.get('Evidence URL')):
            missing.append('nutrition source link')
        if not clean(c.get('Label version')):
            missing.append('label version')
        missing = [m for m in missing if m]

        report.append({'id': cid, 'market': c.get('Market'), 'name': c.get('Product / source name'), 'gates': gates,
                       'missing': missing, 'conflicts': len(conflicts), 'authorised': authorised,
                       'per100Only': bool(per100 and not serving), 'gap': clean((gate_row or {}).get('Reason / gap')) or clean(c.get('Open issue / SKU match'))})

        if not (authorised and all_pass and not missing and not conflicts):
            continue  # never written into the app bundle
        serves = num(serving.get('Serves / pack'))
        items.append({
            'id': cid.lower(), 'type': 'packaged-snack', 'status': 'published', 'publishApproved': True,
            'title': clean(c.get('English name')) or clean(c.get('Product / source name')),
            'originalName': clean(c.get('Product / source name')) if c.get('Market') == 'TW' else None,
            'category': 'snack',
            'servingDescription': f"1 serving, {num(serving.get('Basis g')):g} g",
            'proteinG': n['proteinG'], 'energyKcal': n['energyKcal'],
            'nutrients': {k: v for k, v in n.items() if k not in ('proteinG', 'energyKcal')},
            'allergens': [a.strip() for a in str(c.get('Allergens')).split(',') if a.strip()],
            'ingredients': [{'name': i.strip()} for i in str(c.get('Ingredients')).split(',') if i.strip()],
            'nutritionSource': {'label': clean(ev.get('Source')), 'url': clean(ev.get('Evidence URL'))},
            'source': {'label': clean(ev.get('Source')), 'url': clean(ev.get('Evidence URL'))},
            'version': clean(c.get('Label version')), 'lastVerified': clean(c.get('Last verified')),
            'review': {'reviewer': clean(c.get('Reviewer')), 'scope': 'clinical content review', 'date': clean(c.get('Review date'))},
            'snack': {
                'brand': clean(c.get('Brand')), 'productName': clean(c.get('Product / source name')),
                'barcode': clean(c.get('GTIN / clue')), 'packageSize': clean(c.get('Pack')), 'market': c.get('Market'),
                'servingsPerPackage': serves,
                'perPackage': {'proteinG': num(pack.get('Protein g')), 'energyKcal': num(pack.get('Energy kcal'))} if pack else None,
                'ingredientsLabel': clean(c.get('Ingredients')), 'allergenLabel': clean(c.get('Allergen statement')),
                'retailer': clean(c.get('Historical channel evidence')), 'retailerCheckedDate': clean(c.get('Retailer checked')),
                'availabilityStatus': 'verified' if clean(c.get('Retailer checked')) else 'historical',
                'productVersion': clean(c.get('Label version')),
            },
        })
    return items, report


def markdown(report, source_name):
    out = [f'# Food Registry → Explore readiness', '', f'Source: {source_name}. Generated by scripts/food_registry_to_explore.py.', '',
           f'Listed in the app: **{sum(1 for r in report if r["authorised"] and not r["missing"])}** of {len(report)} candidates. '
           'Only candidates that are authorised, pass G1 to G6, have no open conflict and have every app field are written into the app.', '',
           '| ID | Market | Product | G1 | G2 | G3 | G4 | G5 | G6 | Open conflicts | App still needs |', '|---|---|---|---|---|---|---|---|---|---|---|']
    for r in report:
        g = r['gates']
        needs = ', '.join(r['missing']) or 'nothing'
        if r['per100Only']:
            needs += ' (only per-100 g values reported)'
        out.append(f"| {r['id']} | {r['market']} | {r['name']} | " + ' | '.join(g[k] for k in GATES) + f" | {r['conflicts'] or ''} | {needs} |")
    out += ['', '"Not recorded" means the current (v2.0) framework has no item-level row yet; see the v1.0 history in the workbook.',
            '', 'Columns the app needs that the registry does not have yet: English name, Brand, Ingredients (comma list), '
            'Allergens (category keys: crustaceans, mango, peanuts, milk, egg, tree-nuts, sesame, gluten, soy, fish, sulphites), '
            'Allergen statement, Label version, Last verified, Retailer checked, Reviewer, Review date, and Publication = Authorised.']
    return '\n'.join(out) + '\n'


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('registry')
    ap.add_argument('--report', default=None)
    ap.add_argument('--out', default=str(OUT_JSON))
    a = ap.parse_args()
    items, report = convert(load(a.registry))
    name = re.sub(r'^[0-9a-f]{8}-', '', Path(a.registry).name)  # drop an upload prefix
    Path(a.out).write_text(json.dumps({'generatedFrom': name, 'items': items}, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
    if a.report:
        Path(a.report).write_text(markdown(report, name), encoding='utf-8')
    print(f'{len(items)} of {len(report)} candidates written to {a.out}')


if __name__ == '__main__':
    main()
