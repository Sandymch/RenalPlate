import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
    blankItem, draftFromItem, markBasis, onFieldEdited, confirmItemCheck,
    validateDraftItems, toRecordItem, draftSignature,
} from '../src/utils/foodDraft.js'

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
