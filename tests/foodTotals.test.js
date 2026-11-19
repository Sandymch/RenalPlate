import { test } from 'node:test'
import assert from 'node:assert/strict'
import { sumNutrient, dayTotals, projectTotals, compareWithGoal } from '../src/services/foodTotals.js'

const item = (energyKcal, proteinG) => ({ name: 'x', quantity: 1, unit: 'bowl', energyKcal, proteinG })
const records = [
    { id: 'r1', date: '2026-11-19', items: [item(300, 10), item(200, null)] },
    { id: 'r2', date: '2026-11-19', items: [item(0, 0)] },
    { id: 'r3', date: '2026-11-18', items: [item(500, 25)] },
]

test('missing values are skipped, never counted as 0; an explicit 0 counts as known', () => {
    assert.deepEqual(sumNutrient([item(0, null), item(null, null)], 'energyKcal'),
        { sum: 0, knownItems: 1, missingItems: 1, complete: false })
    assert.deepEqual(sumNutrient([item(0, 0)], 'proteinG'), { sum: 0, knownItems: 1, missingItems: 0, complete: true })
})

test('completeness is tracked per nutrient (D-060)', () => {
    const t = dayTotals(records, '2026-11-19')
    assert.equal(t.energyKcal.sum, 500)
    assert.equal(t.energyKcal.complete, true) // the missing protein does not affect energy
    assert.equal(t.proteinG.sum, 10)
    assert.equal(t.proteinG.complete, false)
    assert.equal(t.proteinG.missingItems, 1)
    assert.equal(t.recordCount, 2)
    assert.equal(t.itemCount, 3)
})

test('a new record adds to the day total', () => {
    const [p] = projectTotals(records, { date: '2026-11-19', items: [item(240, 12)] })
    assert.equal(p.before.energyKcal.sum, 500)
    assert.equal(p.after.energyKcal.sum, 740)
    assert.equal(p.original, null)
})

test('editing replaces the old contribution and never double counts (A-8)', () => {
    const [p] = projectTotals(records, { date: '2026-11-19', items: [item(400, 15), item(100, 5)] }, 'r1')
    assert.equal(p.original.energyKcal.sum, 500)
    assert.equal(p.record.energyKcal.sum, 500)
    assert.equal(p.after.energyKcal.sum, 500) // 500 - 500 + 500
    assert.equal(p.after.proteinG.sum, 20) // 10 - 10 + 20; now complete
    assert.equal(p.after.proteinG.complete, true)
})

test('an explicit date change while editing updates both dates (D-066)', () => {
    const out = projectTotals(records, { date: '2026-11-18', items: [item(500, 10)] }, 'r1')
    assert.deepEqual(out.map((d) => d.date), ['2026-11-18', '2026-11-19'])
    assert.equal(out[0].after.energyKcal.sum, 1000)
    assert.equal(out[1].after.energyKcal.sum, 0)
    assert.equal(out[1].after.recordCount, 1)
})

test('goal comparison is neutral numbers only (D-056)', () => {
    assert.deepEqual(compareWithGoal(1800, { kind: 'range', min: 1500, max: 1700 }).above, true)
    assert.deepEqual(compareWithGoal(1600, { kind: 'range', min: 1500, max: 1700 }).above, false)
    assert.deepEqual(compareWithGoal(40, { kind: 'value', value: 40 }).above, false)
    assert.equal(compareWithGoal(40, { kind: 'none' }), null)
    assert.equal(compareWithGoal(40, null), null)
})
