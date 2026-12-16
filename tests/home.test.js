import { test } from 'node:test'
import assert from 'node:assert/strict'
import { recentFoods } from '../src/services/foodHistory.js'
import { nutrientStatusText, goalSourceInfo, goalNutrientText } from '../src/utils/goalDisplay.js'

// Fictional sample foods only.
const item = (id, name) => ({ id, name, quantity: 1, unit: 'bowl', energyKcal: 100, proteinG: 5 })
const rec = (id, date, items, createdAt) => ({ id, date, items, createdAt, updatedAt: createdAt, version: 1 })

test('recentFoods: items, newest date first, latest saved first on a date, order inside a record', () => {
    const records = [
        rec('a', '2026-11-19', [item('a1', 'Toast')], '2026-11-19T22:00:00.000Z'), // saved later, earlier date
        rec('b', '2026-11-20', [item('b1', 'Rice porridge'), item('b2', 'Black tea')], '2026-11-19T21:00:00.000Z'),
        rec('c', '2026-11-20', [item('c1', 'Rice porridge')], '2026-11-19T23:00:00.000Z'),
    ]
    assert.deepEqual(recentFoods(records, 5).map((r) => r.item.id), ['c1', 'b1', 'b2', 'a1'])
    assert.deepEqual(recentFoods(records).map((r) => r.item.id), ['c1', 'b1', 'b2'])
    assert.equal(recentFoods(records, 2).length, 2)
})

test('recentFoods: same names are kept apart; ties are stable; empty input', () => {
    const t = '2026-11-20T01:00:00.000Z'
    const records = [rec('y', '2026-11-20', [item('y1', 'Rice')], t), rec('x', '2026-11-20', [item('x1', 'Rice')], t)]
    assert.deepEqual(recentFoods(records).map((r) => r.item.id), ['x1', 'y1'])
    assert.deepEqual(recentFoods([]), [])
    assert.deepEqual(recentFoods(undefined), [])
    assert.deepEqual(recentFoods([rec('z', 'bad', [item('z1', 'X')], t)]), [])
})

test('goalSourceInfo: same rules as the Food Log goal card', () => {
    assert.equal(goalSourceInfo(null), null)
    const care = goalSourceInfo({ sourceType: 'care_team', sourceRef: { recommendedOn: '2026-11-12' }, effectiveAt: '2026-11-13T01:00:00.000Z' })
    assert.equal(care.title, 'Care Team Recommendation')
    assert.deepEqual(care.dates.map((d) => d.label), ['Recommended on', 'Active since'])
    const calc = goalSourceInfo({ sourceType: 'calculated', effectiveAt: '2026-11-13T01:00:00.000Z' })
    // a goal saved before spec v1 keeps its workbook label; it is never recalculated (DH-SPEC-001 §7.4)
    assert.equal(calc.title, 'Calculated Reference')
    assert.equal(calc.note, 'Reference only, set with the earlier workbook method.')
    const v1 = goalSourceInfo({ sourceType: 'calculated', calculation: { formulaVersion: 'renalplate-reference-v1.2' }, effectiveAt: '2026-11-13T01:00:00.000Z' })
    assert.equal(v1.note, 'Reference only. Check it with your care team.')
    assert.deepEqual(calc.dates.map((d) => d.label), ['Active since'])
    assert.equal(goalSourceInfo({ sourceType: 'custom' }).title, 'Your Own Goal')
})

test('nutrient labels use the same goal titles, including mixed legacy sources', () => {
    const plan = { sourceType: 'legacy', nutrientSources: { energy: 'custom', protein: 'care_team' },
        energy: { kind: 'value' }, protein: { kind: 'value' } }
    assert.equal(nutrientStatusText(plan, 'energy'), 'Your Own Goal')
    assert.equal(nutrientStatusText(plan, 'protein'), 'Care Team Recommendation')
    assert.equal(nutrientStatusText({ sourceType: 'calculated', protein: { kind: 'none' } }, 'protein'), 'Calculated Reference')
})

test('goalNutrientText: values, ranges, and a reason instead of an invented number', () => {
    assert.deepEqual(goalNutrientText({ protein: { kind: 'value', value: 40 } }, 'protein'), { value: '40', unit: 'g', isRange: false })
    assert.deepEqual(goalNutrientText({ energy: { kind: 'range', min: 1557, max: 1669 } }, 'energy'), { value: '1,557–1,669', unit: 'kcal', isRange: true })
    assert.deepEqual(goalNutrientText({ sourceType: 'care_team', protein: { kind: 'none' } }, 'protein'), { missing: 'Not provided by care team' })
    assert.deepEqual(goalNutrientText({ sourceType: 'calculated', protein: { kind: 'pending' } }, 'protein'), { missing: 'Pending confirmation' })
    assert.deepEqual(goalNutrientText({ sourceType: 'custom', energy: null }, 'energy'), { missing: 'No energy goal in your current plan' })
})

test('goalTarget: names the target by source, keeps ranges and single values as they are', async () => {
    const { goalTarget } = await import('../src/utils/goalDisplay.js')
    const calc = { sourceType: 'calculated', energy: { kind: 'range', min: 1500, max: 2100 }, protein: { kind: 'value', value: 48 } }
    assert.equal(goalTarget(calc, 'energy').label, 'Reference range')
    assert.equal(goalTarget(calc, 'energy').text, '1,500–2,100 kcal/day')
    assert.equal(goalTarget(calc, 'protein').text, '48 g/day')
    assert.equal(goalTarget(calc, 'protein').label, 'Reference target')
    const care = { sourceType: 'care_team', energy: { kind: 'value', value: 1800 }, protein: { kind: 'none' } }
    assert.deepEqual(goalTarget(care, 'energy'), { label: 'Selected goal', value: '1,800', unit: 'kcal', text: '1,800 kcal/day', isRange: false, calculated: false })
    assert.deepEqual(goalTarget(care, 'protein'), { missing: 'Not provided by care team' })
    assert.deepEqual(goalTarget(null, 'energy'), { missing: 'No nutrition goal selected.' })
})

test('referenceComparison: neutral words, partial wins, no records means no comparison', async () => {
    const { referenceComparison } = await import('../src/utils/goalDisplay.js')
    const calc = { sourceType: 'calculated', energy: { kind: 'range', min: 1500, max: 2100 }, protein: { kind: 'value', value: 48 } }
    const total = (sum, missingItems = 0, knownItems = 2) => ({ sum, knownItems, missingItems })
    assert.equal(referenceComparison(calc, 'energy', total(1130)).position, 'below')
    assert.equal(referenceComparison(calc, 'energy', total(1500)).position, 'within')
    assert.equal(referenceComparison(calc, 'energy', total(2100.4)).position, 'within') // compared as shown
    assert.equal(referenceComparison(calc, 'energy', total(2101)).position, 'above')
    assert.ok(referenceComparison(calc, 'energy', total(2500)).text.includes('not a safety warning'))
    assert.equal(referenceComparison(calc, 'energy', total(2500, 1)).position, 'partial')
    assert.equal(referenceComparison(calc, 'energy', total(0, 0, 0)), null)
    const below = referenceComparison(calc, 'protein', total(32))
    assert.equal(below.text, 'Your recorded protein is below the selected reference target.')
    assert.ok(below.support.includes('not a clinical assessment'))
    assert.equal(referenceComparison(calc, 'protein', total(48.04)), null) // shows as 48, the same as the target
    assert.equal(referenceComparison(calc, 'protein', total(60, 1)).text, 'Some food records are missing protein values. The recorded total is incomplete.')
    // care team and own goals keep their existing chip (D-083)
    assert.equal(referenceComparison({ sourceType: 'custom', energy: { kind: 'value', value: 1600 } }, 'energy', total(1700)), null)
    assert.equal(referenceComparison(null, 'energy', total(1700)), null)
})

test('G1/G2 calculated goal: protein "Not set by this tool", never 0, no comparison (D-129)', async () => {
    const { goalNutrientText, goalTarget, referenceComparison } = await import('../src/utils/goalDisplay.js')
    const plan = { sourceType: 'calculated', energy: { kind: 'range', min: 1500, max: 2100 }, protein: { kind: 'none' }, calculation: { formulaVersion: 'renalplate-reference-v1.2' } }
    assert.deepEqual(goalNutrientText(plan, 'protein'), { missing: 'Not set by this tool' })
    assert.deepEqual(goalTarget(plan, 'protein'), { missing: 'Not set by this tool' })
    assert.equal(referenceComparison(plan, 'protein', { sum: 60, knownItems: 2, missingItems: 0 }), null)
    assert.equal(referenceComparison(plan, 'energy', { sum: 1800, knownItems: 2, missingItems: 0 }).position, 'within')
})

test('number formatting (D-133): thousands separators for display, rounding first, stored values unchanged', async () => {
    const { formatKcal, formatGrams, formatKg, energyText, proteinText } = await import('../src/utils/format.js')
    assert.equal(formatKcal(1500), '1,500')
    assert.equal(formatKcal(2100), '2,100')
    assert.equal(formatKcal(1499.6), '1,500')
    assert.equal(formatKcal(950), '950')
    assert.equal(formatKcal(0), '0')
    assert.equal(formatGrams(48), '48')
    assert.equal(formatGrams(44.49), '44.5')
    assert.equal(formatGrams(1234.56), '1,234.6')
    assert.equal(formatGrams(0), '0')
    assert.equal(formatKg(60), '60')
    const range = { kind: 'range', min: 1500, max: 2100 }
    assert.equal(energyText(range), '1,500–2,100')
    assert.deepEqual(range, { kind: 'range', min: 1500, max: 2100 }) // not modified
    assert.equal(energyText({ kind: 'none' }), null) // missing stays missing, never "0"
    assert.equal(proteinText({ kind: 'value', value: 49.6 }), '49.6')
})
