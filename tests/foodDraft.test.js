import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
    blankItem, draftFromItem, markBasis, onFieldEdited, confirmItemCheck,
    validateDraftItems, toRecordItem, draftSignature, setEnergyText, setEnergyUnit,
} from '../src/utils/foodDraft.js'
import { validateFoodItem } from '../src/utils/foodValidation.js'

const filled = () => Object.assign(blankItem(), { name: 'Rice', quantity: '1', unit: 'bowl', energyKcal: '300', proteinG: '' })

test('a new item has no basis, so typing in any order never asks to check values', () => {
    const item = blankItem()
    item.energyKcal = '300'
    onFieldEdited(item, 'energyKcal')
    item.quantity = '2'
    onFieldEdited(item, 'quantity')
    item.unit = 'bowl'
    onFieldEdited(item, 'unit')
    assert.equal(item.needsCheck, null)
    assert.equal(item.basis, null)
})

test('changing the portion after values were checked asks to check the values (D-064)', () => {
    const item = markBasis(filled())
    item.quantity = '2'
    onFieldEdited(item, 'quantity')
    assert.equal(item.needsCheck, 'values')
    // going back to the checked portion clears it
    item.quantity = '1'
    onFieldEdited(item, 'quantity')
    assert.equal(item.needsCheck, null)
})

test('editing a value after a portion change clears the check: values are for the new portion', () => {
    const item = markBasis(filled())
    item.unit = 'plate'
    onFieldEdited(item, 'unit')
    assert.equal(item.needsCheck, 'values')
    item.energyKcal = '450'
    onFieldEdited(item, 'energyKcal')
    assert.equal(item.needsCheck, null)
    assert.deepEqual(item.basis, { quantity: '1', unit: 'plate' })
})

test('no values entered: a portion change needs no check', () => {
    const item = markBasis(Object.assign(blankItem(), { name: 'Tea', quantity: '1', unit: 'cup' }))
    item.quantity = '2'
    onFieldEdited(item, 'quantity')
    assert.equal(item.needsCheck, null)
})

test('a demo "Check portion" stays until confirmed', () => {
    const item = draftFromItem({ name: 'Sample dish A', quantity: 1, unit: 'bowl', energyKcal: 300, proteinG: 10,
        valueSource: 'demo_estimate', needsCheck: 'portion' })
    item.quantity = '2'
    onFieldEdited(item, 'quantity')
    assert.equal(item.needsCheck, 'portion')
    confirmItemCheck(item)
    assert.equal(item.needsCheck, null)
    assert.deepEqual(item.basis, { quantity: '2', unit: 'bowl' })
})

test('saved numbers become text, and null stays empty (Not provided), 0 stays "0"', () => {
    const item = draftFromItem({ id: 'i1', name: 'Water', quantity: 1, unit: 'cup', energyKcal: 0, proteinG: null })
    assert.equal(item.energyKcal, '0')
    assert.equal(item.proteinG, '')
    assert.equal(item.id, 'i1')
})

test('editing a confirmed field asks again next time (D-061)', () => {
    const item = Object.assign(filled(), { quantity: '5000', unit: 'g', confirmedChecks: ['quantity'] })
    assert.deepEqual(validateDraftItems([item]).checks, {})
    item.quantity = '6000'
    onFieldEdited(item, 'quantity')
    assert.ok(validateDraftItems([item]).checks['items-0-quantity'])
})

test('an empty list cannot continue; record items carry no UI fields', () => {
    assert.equal(validateDraftItems([]).errors.items, 'Add at least one food item.')
    const out = toRecordItem(markBasis(filled()))
    assert.equal('key' in out, false)
    assert.equal('basis' in out, false)
    assert.notEqual(draftSignature([filled()]), draftSignature([{ ...filled(), name: 'Noodles' }]))
})

// ---- O1 energy unit (DQ-FL-005, D-093, D-094)
const kjItem = () => setEnergyUnit(Object.assign(blankItem(), { name: 'Crackers', quantity: '30', unit: 'g' }), 'kJ')
const energyOf = (item) => validateFoodItem(item, 0).value.energyKcal

test('new items start in kcal; a given unit is kept; bad unit falls back', () => {
    assert.equal(blankItem().energyUnit, 'kcal')
    assert.equal(blankItem('kJ').energyUnit, 'kJ')
    assert.equal(blankItem('cal').energyUnit, 'kcal')
    assert.equal(blankItem().energyText, '')
})

test('typing in kJ converts without rounding and validation preserves the result', () => {
    const item = setEnergyText(kjItem(), '2000')
    assert.equal(item.energyText, '2000')
    assert.ok(Math.abs(Number(item.energyKcal) - 478.4688995) < 1e-6)
    assert.equal(energyOf(item), Number(item.energyKcal))
    assert.equal(toRecordItem(item).energyKcal, item.energyKcal)
    assert.equal('energyUnit' in toRecordItem(item), false)
    assert.equal('energyText' in toRecordItem(item), false)
})

test('kJ: empty stays Not provided, 0 stays 0, bad input keeps the usual errors', () => {
    assert.equal(energyOf(setEnergyText(kjItem(), '')), null)
    assert.equal(energyOf(setEnergyText(kjItem(), '0')), 0)
    const abc = validateFoodItem(setEnergyText(kjItem(), 'abc'), 0)
    assert.equal(abc.errors['items-0-energyKcal'], 'Enter energy as a number, or leave it empty.')
    const neg = validateFoodItem(setEnergyText(kjItem(), '-5'), 0)
    assert.equal(neg.errors['items-0-energyKcal'], 'Energy cannot be negative.')
})

test('typing in kcal is unchanged', () => {
    const item = setEnergyText(blankItem(), '300')
    assert.equal(item.energyKcal, '300')
    assert.equal(energyOf(Object.assign(item, { name: 'Rice', quantity: '1', unit: 'bowl' })), 300)
})

test('switching unit redraws the box, keeps the amount, and never drifts', () => {
    const item = setEnergyText(kjItem(), '2000')
    const before = item.energyKcal
    setEnergyUnit(item, 'kcal')
    assert.equal(item.energyText, before)
    assert.equal(item.energyKcal, before)
    for (let n = 0; n < 10; n += 1) setEnergyUnit(item, n % 2 ? 'kcal' : 'kJ')
    assert.equal(item.energyKcal, before)
    setEnergyUnit(item, 'kJ')
    assert.equal(item.energyText, '2000')
})

test('switching unit is not an edit: checks, confirmations and signature stay', () => {
    const item = draftFromItem({ id: 'i1', name: 'Big dish', quantity: 1, unit: 'plate', energyKcal: 3500, proteinG: 20, confirmedChecks: ['energyKcal'] })
    item.quantity = '2'
    onFieldEdited(item, 'quantity')
    assert.equal(item.needsCheck, 'values')
    const sig = draftSignature([item])
    setEnergyUnit(item, 'kJ')
    assert.equal(item.energyText, '14630')
    assert.equal(item.needsCheck, 'values')
    assert.deepEqual(item.confirmedChecks, ['energyKcal'])
    assert.equal(draftSignature([item]), sig)
})

test('empty or invalid box: switching unit changes only the unit', () => {
    const empty = setEnergyUnit(blankItem(), 'kJ')
    assert.equal(empty.energyText, '')
    assert.equal(empty.energyKcal, '')
    const bad = setEnergyText(blankItem(), 'abc')
    setEnergyUnit(bad, 'kJ')
    assert.equal(bad.energyText, 'abc')
    assert.equal(bad.energyKcal, 'abc')
})

test('saved and suggested items open in kcal and are never converted again', () => {
    const saved = draftFromItem({ id: 'i1', name: 'Crackers', quantity: 30, unit: 'g', energyKcal: 478.5, proteinG: 3 })
    assert.equal(saved.energyUnit, 'kcal')
    assert.equal(saved.energyText, '478.5')
    assert.equal(energyOf(saved), 478.5)
    const missing = draftFromItem({ id: 'i2', name: 'Soup', quantity: 1, unit: 'bowl', energyKcal: null, proteinG: null })
    assert.equal(missing.energyText, '')
    assert.equal(energyOf(missing), null)
})

test('large-value prompt still uses the kcal amount (12600 kJ prompts, 12000 kJ does not)', () => {
    const big = validateFoodItem(setEnergyText(kjItem(), '12600'), 0)
    assert.ok(big.checks['items-0-energyKcal'])
    const ok = validateFoodItem(setEnergyText(kjItem(), '12000'), 0)
    assert.equal(ok.checks['items-0-energyKcal'], undefined)
})
