import { test } from 'node:test'
import assert from 'node:assert/strict'
import { validateFoodItem, validateFoodRecord } from '../src/utils/foodValidation.js'

const ok = { name: 'Rice', quantity: '1', unit: 'bowl', energyKcal: '', proteinG: '' }

test('empty nutrition fields mean Not provided (null), 0 stays 0', () => {
    const r = validateFoodItem({ ...ok, energyKcal: '0', proteinG: '' })
    assert.deepEqual(r.errors, {})
    assert.equal(r.value.energyKcal, 0)
    assert.equal(r.value.proteinG, null)
    assert.equal(r.value.valueSource, 'manual')
})

test('only invalid input blocks (D-061)', () => {
    const r = validateFoodItem({ name: ' ', quantity: '0', unit: 'cup of', energyKcal: '-1', proteinG: 'abc' }, 2)
    assert.deepEqual(Object.keys(r.errors).sort(),
        ['items-2-energyKcal', 'items-2-name', 'items-2-proteinG', 'items-2-quantity', 'items-2-unit'])
    assert.equal(validateFoodItem({ ...ok, quantity: '0.25' }).errors['items-0-quantity'], undefined)
    assert.equal(validateFoodItem({ ...ok, quantity: '' }).errors['items-0-quantity'], 'Enter an amount.')
})

test('large values ask for confirmation instead of blocking (D-061)', () => {
    const r = validateFoodItem({ ...ok, quantity: '5000', unit: 'g', energyKcal: '4000', proteinG: '250' })
    assert.deepEqual(r.errors, {})
    assert.deepEqual(Object.keys(r.checks).sort(), ['items-0-energyKcal', 'items-0-proteinG', 'items-0-quantity'])
    const confirmed = validateFoodItem({ ...ok, quantity: '5000', unit: 'g', energyKcal: '4000', proteinG: '250',
        confirmedChecks: ['quantity', 'energyKcal', 'proteinG'] })
    assert.deepEqual(confirmed.checks, {})
    // count units use a smaller prompt point than g/ml
    assert.ok(validateFoodItem({ ...ok, quantity: '25', unit: 'bowl' }).checks['items-0-quantity'])
    assert.equal(validateFoodItem({ ...ok, quantity: '25', unit: 'g' }).checks['items-0-quantity'], undefined)
})

test('items flagged for checking must be confirmed before saving', () => {
    assert.ok(validateFoodItem({ ...ok, needsCheck: 'portion' }).errors['items-0-needsCheck'])
    assert.match(validateFoodItem({ ...ok, needsCheck: 'values' }).errors['items-0-needsCheck'], /energy and protein/)
})

test('record: date must be a real calendar date and not in the future (D-066)', () => {
    const base = { method: 'manual', items: [ok] }
    assert.equal(validateFoodRecord({ ...base, date: '2026-11-20' }, { today: '2026-11-19' }).errors.date,
        'The date cannot be in the future.')
    assert.deepEqual(validateFoodRecord({ ...base, date: '2019-01-01' }, { today: '2026-11-19' }).errors, {})
    assert.equal(validateFoodRecord({ ...base, date: '2026-02-30' }, { today: '2026-11-19' }).errors.date, 'Choose a date.')
    assert.equal(validateFoodRecord({ ...base, date: '2026-11-19', items: [] }, { today: '2026-11-19' }).errors.items,
        'Add at least one food item.')
})

test('photo references keep metadata only and respect demo limits (D-062, D-067)', () => {
    const photo = { id: 'p1', status: 'preview_only', storageRef: 'blob:abc', mimeType: 'image/jpeg', sizeBytes: 1000, width: 10, height: 20 }
    const r = validateFoodRecord({ date: '2026-11-19', method: 'photo', items: [ok], photos: [photo] }, { today: '2026-11-19' })
    assert.deepEqual(r.errors, {})
    assert.equal(r.value.photos[0].storageRef, null) // a preview URL is never stored as a reference
    assert.equal(r.value.photos[0].status, 'preview_only')
    const tooMany = Array.from({ length: 7 }, (_, i) => ({ ...photo, id: `p${i}` }))
    assert.ok(validateFoodRecord({ date: '2026-11-19', items: [ok], photos: tooMany }, { today: '2026-11-19' }).errors.photos)
    assert.ok(validateFoodRecord({ date: '2026-11-19', items: [ok], photos: [{ ...photo, mimeType: 'image/heic' }] },
        { today: '2026-11-19' }).errors.photos)
    assert.ok(validateFoodRecord({ date: '2026-11-19', items: [ok], photos: [{ ...photo, sizeBytes: 11 * 1024 * 1024 }] },
        { today: '2026-11-19' }).errors.photos)
})

test('a positive quantity must remain positive at the stored precision', () => {
    const item = { name: 'Rice', quantity: '0.004', unit: 'g', energyKcal: '0', proteinG: '' }
    const rejected = validateFoodItem(item)
    assert.ok(rejected.errors['items-0-quantity'])
    const accepted = validateFoodItem({ ...item, quantity: '0.006' })
    assert.equal(accepted.value.quantity, 0.01)
    assert.equal(accepted.value.energyKcal, 0)
    assert.equal(accepted.value.proteinG, null)
})
