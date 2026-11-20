import { test } from 'node:test'
import assert from 'node:assert/strict'
import { recentFoods } from '../src/services/foodHistory.js'
import { goalSourceInfo, goalNutrientText } from '../src/utils/goalDisplay.js'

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
    assert.equal(care.title, 'Care team recommendation')
    assert.deepEqual(care.dates.map((d) => d.label), ['Recommended on', 'Active since'])
    const calc = goalSourceInfo({ sourceType: 'calculated', effectiveAt: '2026-11-13T01:00:00.000Z' })
    assert.equal(calc.note, 'Reference only, from the team-provided workbook.')
    assert.deepEqual(calc.dates.map((d) => d.label), ['Active since'])
    assert.equal(goalSourceInfo({ sourceType: 'custom' }).title, 'Your own goal')
})

test('goalNutrientText: values, ranges, and a reason instead of an invented number', () => {
    assert.deepEqual(goalNutrientText({ protein: { kind: 'value', value: 40 } }, 'protein'), { value: '40', unit: 'g', isRange: false })
    assert.deepEqual(goalNutrientText({ energy: { kind: 'range', min: 1557, max: 1669 } }, 'energy'), { value: '1557–1669', unit: 'kcal', isRange: true })
    assert.deepEqual(goalNutrientText({ sourceType: 'care_team', protein: { kind: 'none' } }, 'protein'), { missing: 'Not provided by care team' })
    assert.deepEqual(goalNutrientText({ sourceType: 'calculated', protein: { kind: 'pending' } }, 'protein'), { missing: 'Pending confirmation' })
    assert.deepEqual(goalNutrientText({ sourceType: 'custom', energy: null }, 'energy'), { missing: 'No energy goal in your current plan' })
})
