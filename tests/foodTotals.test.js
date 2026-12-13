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

import { goalDifference } from '../src/services/foodTotals.js'

const t = (sum, missingItems = 0) => ({ sum, knownItems: 1, missingItems, complete: missingItems === 0 })

test('gentle notice: single value goal, above only (D-078, D-079)', () => {
    const goal = { kind: 'value', value: 40 }
    assert.equal(goalDifference(t(35), goal, 'proteinG'), null) // below
    assert.equal(goalDifference(t(40), goal, 'proteinG'), null) // equal
    assert.deepEqual(goalDifference(t(45), goal, 'proteinG'), { amount: 5, against: 'value', goal, partial: false, missingItems: 0 })
    assert.equal(goalDifference(t(40.04), goal, 'proteinG'), null) // rounds to 0.0 g
    assert.equal(goalDifference(t(40.06), goal, 'proteinG').amount, 0.1)
    assert.equal(goalDifference(t(1600.4), { kind: 'value', value: 1600 }, 'energyKcal'), null) // rounds to 0 kcal
})

test('notice and comparison use the displayed endpoints before subtracting', () => {
    const range = { kind: 'range', min: 1500, max: 2100.5 }
    assert.equal(goalDifference(t(2101.4), range, 'energyKcal'), null)
    assert.equal(compareWithGoal(2101.4, range, 'energyKcal').above, false)
    assert.equal(goalDifference(t(2101.5), range, 'energyKcal').amount, 1)
    const protein = { kind: 'value', value: 40.05 }
    assert.equal(goalDifference(t(40.1), protein, 'proteinG'), null)
    assert.equal(goalDifference(t(40.2), protein, 'proteinG').amount, 0.1)
})

test('gentle notice: range compares with the top only, never a midpoint (R-1)', () => {
    const goal = { kind: 'range', min: 1500, max: 1700 }
    assert.equal(goalDifference(t(1400), goal, 'energyKcal'), null) // below the lower end: no notice
    assert.equal(goalDifference(t(1600), goal, 'energyKcal'), null) // within
    assert.equal(goalDifference(t(1700), goal, 'energyKcal'), null) // at the top
    const d = goalDifference(t(1820), goal, 'energyKcal')
    assert.equal(d.amount, 120)
    assert.equal(d.against, 'range_top')
})

test('gentle notice: no goal, none, pending or no known value -> no notice', () => {
    assert.equal(goalDifference(t(5000), null, 'energyKcal'), null)
    assert.equal(goalDifference(t(5000), { kind: 'none' }, 'energyKcal'), null)
    assert.equal(goalDifference(t(5000), { kind: 'pending' }, 'proteinG'), null)
    assert.equal(goalDifference({ sum: 0, knownItems: 0, missingItems: 2, complete: false }, { kind: 'value', value: 1 }, 'proteinG'), null)
})

test('gentle notice: partial totals above the goal are flagged as partial', () => {
    const d = goalDifference(t(45, 2), { kind: 'value', value: 40 }, 'proteinG')
    assert.equal(d.partial, true)
    assert.equal(d.missingItems, 2)
    assert.equal(goalDifference(t(30, 2), { kind: 'value', value: 40 }, 'proteinG'), null)
})

test('gentle notice on add and edit uses the projected total without double counting (DH-FL-004 §5)', () => {
    const goal = { kind: 'value', value: 1600 }
    const day = [{ id: 'a', date: '2026-11-20', items: [{ energyKcal: 300, proteinG: 10 }] }]
    const [add] = projectTotals(day, { date: '2026-11-20', items: [{ energyKcal: 1400, proteinG: 5 }] })
    assert.equal(goalDifference(add.after.energyKcal, goal, 'energyKcal').amount, 100)

    const records = [
        { id: 'a', date: '2026-11-20', items: [{ energyKcal: 1200, proteinG: 10 }] },
        { id: 'b', date: '2026-11-20', items: [{ energyKcal: 500, proteinG: 10 }] },
    ]
    // day 1700, editing b from 500 to 400 -> 1600: no notice
    const [edit] = projectTotals(records, { date: '2026-11-20', items: [{ energyKcal: 400, proteinG: 10 }] }, 'b')
    assert.equal(edit.after.energyKcal.sum, 1600)
    assert.equal(goalDifference(edit.after.energyKcal, goal, 'energyKcal'), null)

    // moving b to another date: only the new date can be above
    const moved = projectTotals(records, { date: '2026-11-19', items: [{ energyKcal: 1700, proteinG: 1 }] }, 'b')
    assert.equal(goalDifference(moved[0].after.energyKcal, goal, 'energyKcal').amount, 100)
    assert.equal(goalDifference(moved[1].after.energyKcal, goal, 'energyKcal'), null)
})

test('gentle notice: energy and protein are independent', () => {
    const goalE = { kind: 'value', value: 1600 }
    const goalP = { kind: 'value', value: 40 }
    assert.ok(goalDifference(t(1700), goalE, 'energyKcal'))
    assert.equal(goalDifference(t(20, 3), goalP, 'proteinG'), null)
})
