import { test } from 'node:test'
import assert from 'node:assert/strict'
import { KJ_PER_KCAL, kjToKcal, kcalToKj, parseEnergyNumber, formatEnergyInput, isEnergyUnit } from '../src/utils/energyUnits.js'

test('factor is the FSANZ label convention, 4.18 kJ per kcal (D-094)', () => {
    assert.equal(KJ_PER_KCAL, 4.18)
    assert.ok(Math.abs(kjToKcal(2000) - 478.4689) < 1e-4)
    assert.ok(Math.abs(kjToKcal(418) - 100) < 1e-9)
    assert.equal(kcalToKj(100), 418)
    assert.ok(Math.abs(kcalToKj(kjToKcal(1234)) - 1234) < 1e-9)
})

test('parseEnergyNumber: only plain non-negative numbers', () => {
    assert.equal(parseEnergyNumber('0'), 0)
    assert.equal(parseEnergyNumber(' 12.5 '), 12.5)
    assert.equal(parseEnergyNumber(''), null)
    assert.equal(parseEnergyNumber('abc'), null)
    assert.equal(parseEnergyNumber('-5'), null)
    assert.equal(parseEnergyNumber(null), null)
})

test('formatEnergyInput: whole kJ, kcal with at most one decimal', () => {
    assert.equal(formatEnergyInput(478.4688995, 'kJ'), '2000')
    assert.equal(formatEnergyInput(478.4688995, 'kcal'), '478.5')
    assert.equal(formatEnergyInput(120, 'kcal'), '120')
    assert.equal(formatEnergyInput(0, 'kJ'), '0')
    assert.equal(isEnergyUnit('kJ'), true)
    assert.equal(isEnergyUnit('KJ'), false)
})
