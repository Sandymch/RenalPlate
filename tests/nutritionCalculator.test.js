// Regression tests: workbook example (height 1.59 m) = cases T1 to T7 in NUTRITION_FORMULA_SPEC_v0.md §9.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { nutritionRules, RULES_VERSION } from '../src/config/nutritionRules.js'
import {
    idealBodyWeight,
    energyRange,
    proteinFromFactor,
    proteinOptions,
    resolveProtein,
    calculateReferencePlan,
} from '../src/services/nutritionCalculator.js'

const EPS = 1e-6
const close = (actual, expected, message) =>
    assert.ok(Math.abs(actual - expected) < EPS, `${message}: expected ${expected}, got ${actual}`)

const IBW = 55.6182 // workbook C3

test('T1 ideal body weight = 22 × height²', () => {
    close(idealBodyWeight(159), IBW, 'IBW')
    assert.equal(idealBodyWeight(null), null)
    assert.equal(idealBodyWeight(0), null)
})

test('T2 to T5 energy ranges match workbook E7:F11', () => {
    const cases = [
        ['male', 40, 1835.4006, 1946.637, 'underOlderAge'],
        ['female', 40, 1557.3096, 1668.546, 'underOlderAge'],
        ['male', 70, 1557.3096, 1668.546, 'olderAge'],
        ['female', 70, 1390.455, 1557.3096, 'olderAge'],
    ]
    for (const [sex, age, min, max, band] of cases) {
        const range = energyRange({ ibwKg: IBW, age, sex })
        close(range.min, min, `${sex} ${age} min`)
        close(range.max, max, `${sex} ${age} max`)
        assert.equal(range.band, band)
    }
})

test('T6, T7 protein grams and exchanges match workbook', () => {
    const p08 = proteinFromFactor(IBW, 0.8)
    close(p08.grams, 44.49456, '0.8 grams')
    close(p08.exchanges, 6.356365714, '0.8 exchanges')
    const p06 = proteinFromFactor(IBW, 0.6)
    close(p06.grams, 33.37092, '0.6 grams')
    close(p06.exchanges, 4.767274286, '0.6 exchanges')
})

test('age band boundary: 64 under, 65 and 66 older (D-031)', () => {
    assert.equal(energyRange({ ibwKg: IBW, age: 64, sex: 'female' }).band, 'underOlderAge')
    assert.equal(energyRange({ ibwKg: IBW, age: 65, sex: 'female' }).band, 'olderAge')
    assert.equal(energyRange({ ibwKg: IBW, age: 66, sex: 'female' }).band, 'olderAge')
})

test('energy not available for prefer_not_to_say or missing sex', () => {
    assert.equal(energyRange({ ibwKg: IBW, age: 40, sex: 'prefer_not_to_say' }), null)
    assert.equal(energyRange({ ibwKg: IBW, age: 40, sex: null }), null)
})

test('protein tables follow the workbook rows', () => {
    const g3b = proteinOptions({ ibwKg: IBW, ckdStage: 'G3b' })
    assert.equal(g3b.tableA.kind, 'value')
    assert.equal(g3b.tableA.factor, 0.6)
    assert.equal(g3b.tableB.kind, 'multiple')
    assert.deepEqual(g3b.tableB.options.map((o) => o.factor), [0.8, 0.6])
    assert.equal(proteinOptions({ ibwKg: IBW, ckdStage: 'G1' }).tableB.kind, 'none')
    assert.equal(proteinOptions({ ibwKg: IBW, ckdStage: 'G9' }), null)
})

test('while table choice is pending, only G3a resolves to a value', () => {
    for (const stage of ['G1', 'G2', 'G3b', 'G4', 'G5']) {
        assert.equal(resolveProtein(proteinOptions({ ibwKg: IBW, ckdStage: stage })).kind, 'pending', stage)
    }
    const g3a = resolveProtein(proteinOptions({ ibwKg: IBW, ckdStage: 'G3a' }))
    assert.equal(g3a.kind, 'value')
    close(g3a.value, 44.49456, 'G3a grams')
})

test('switching config to table B with ranges needs no code change', () => {
    const rules = { ...nutritionRules, protein: { ...nutritionRules.protein, tableSelection: 'B', tableBMultipleValues: 'range' } }
    const g4 = resolveProtein(proteinOptions({ ibwKg: IBW, ckdStage: 'G4' }, rules), rules)
    assert.equal(g4.kind, 'range')
    close(g4.min, 33.37092, 'G4 min')
    close(g4.max, 44.49456, 'G4 max')
    assert.equal(resolveProtein(proteinOptions({ ibwKg: IBW, ckdStage: 'G1' }, rules), rules).kind, 'none')
})

const demo = { heightCm: 159, age: 62, sex: 'female', ckdStage: 'G3a', dialysis: 'no' }

test('full plan: G3a demo persona is ok', () => {
    const plan = calculateReferencePlan(demo)
    assert.equal(plan.status, 'ok')
    assert.equal(plan.version, RULES_VERSION)
    close(plan.ibwKg, IBW, 'IBW')
    close(plan.energy.min, 1557.3096, 'energy min')
    assert.equal(plan.protein.kind, 'value')
    assert.deepEqual(plan.inputsSnapshot, demo)
})

test('full plan: G3b is partial with protein pending', () => {
    const plan = calculateReferencePlan({ ...demo, ckdStage: 'G3b' })
    assert.equal(plan.status, 'partial')
    assert.equal(plan.protein.kind, 'pending')
    assert.ok(plan.reasons.includes('pending:protein-table'))
})

test('full plan: unsupported cases return no values', () => {
    for (const [inputs, reason] of [
        [{ ...demo, dialysis: 'yes' }, 'unsupported:dialysis'],
        [{ ...demo, dialysis: 'unknown' }, 'unsupported:dialysis-unknown'],
        [{ ...demo, age: 17 }, 'unsupported:age'],
    ]) {
        const plan = calculateReferencePlan(inputs)
        assert.equal(plan.status, 'unsupported', reason)
        assert.ok(plan.reasons.includes(reason), reason)
        assert.equal(plan.energy, null)
        assert.equal(plan.protein, null)
    }
    assert.equal(calculateReferencePlan({ ...demo, age: 18 }).status, 'ok')
})

test('full plan: missing inputs and prefer_not_to_say', () => {
    const empty = calculateReferencePlan({})
    assert.equal(empty.status, 'missing')
    for (const r of ['missing:heightCm', 'missing:age', 'missing:ckdStage', 'missing:dialysis', 'missing:sex']) {
        assert.ok(empty.reasons.includes(r), r)
    }
    const noSex = calculateReferencePlan({ ...demo, sex: null })
    assert.equal(noSex.status, 'partial')
    assert.equal(noSex.energy, null)
    assert.equal(noSex.protein.kind, 'value')
    const pnts = calculateReferencePlan({ ...demo, sex: 'prefer_not_to_say' })
    assert.ok(pnts.reasons.includes('unsupported:sex'))
    assert.equal(pnts.energy, null)
})

test('rules object is frozen so it cannot be changed at runtime', () => {
    assert.throws(() => { nutritionRules.energy.olderAdultFromAge = 70 })
})
