import { test } from 'node:test'
import assert from 'node:assert/strict'
import { personalReminders } from '../src/services/reminders/personal.js'
import { createMockApi } from '../src/api/mockApi.js'
import { buildDemoData, enterDemo, exitDemo } from '../src/prototype/demoPersona.js'
import { DEMO_STORE_KEY, DEMO_HEALTH_CONTEXT_KEY, MODE_KEY, PERSONAL_DATA_KEYS, scopeKeys, readMode } from '../src/prototype/dataScope.js'
import { loadHealthContext } from '../src/prototype/healthContext.js'
import { localToday, addDays } from '../src/utils/dates.js'
import { memoryStorage, sequenceIds } from './helpers.js'

const NOW = () => new Date('2026-11-19T21:30:00.000Z')
const demoApi = (s) => createMockApi({ storage: s, storeKey: DEMO_STORE_KEY, legacyKey: null, now: NOW })

test('builds a coherent fictional dataset under demo keys only', async () => {
    const s = memoryStorage({ 'other-app:x': 'keep' })
    const result = await buildDemoData({ storage: s, now: NOW, createId: sequenceIds('d') })
    assert.deepEqual([...s.raw.keys()].sort(), [DEMO_HEALTH_CONTEXT_KEY, DEMO_STORE_KEY, 'other-app:x'].sort())
    const api = demoApi(s)
    const plans = (await api.listGoalPlans()).data
    assert.equal(plans.items.length, 2, 'goal history: own goal, then care team')
    assert.equal(plans.activePlanId, result.activePlanId)
    const active = plans.items.find((p) => p.id === plans.activePlanId)
    assert.equal(active.sourceType, 'care_team')
    assert.equal(active.energy.value, 1800)
    assert.equal(active.protein.value, 48)
    const today = localToday(NOW())
    const records = (await api.listFoodRecords()).data.items
    assert.equal(records.length, result.foodRecords)
    assert.ok(records.every((r) => r.date <= today && r.date >= addDays(today, -6)), 'last seven days, never in the future')
    assert.equal(records.filter((r) => r.date === today).length, 2, 'today has records')
    assert.ok(records.some((r) => r.items.some((i) => i.proteinG === null)), 'one missing value shows Partial totals')
    const profile = (await api.getProfile()).data
    assert.equal(profile.ckdStage, 'G3b')
    const diet = (await api.getDietaryNeeds()).data
    assert.equal(diet.allergies.status, 'specified')
    const hits = personalReminders([{ name: 'Peanuts' }, { name: 'Very spicy food' }], diet)
    assert.deepEqual(hits.allergies.map((hit) => hit.label), ['Peanuts'])
    assert.deepEqual(hits.avoid.map((hit) => hit.label), ['Very spicy food'])
    assert.equal(diet.restrictions[0].source, 'care_team')
    const context = loadHealthContext(s, { key: DEMO_HEALTH_CONTEXT_KEY })
    assert.equal(context.weightMeasuredOn, addDays(today, -7))
    assert.equal(context.transplant, 'no')
})

test('every build starts fresh (D-113) and never touches personal keys', async () => {
    const personal = Object.fromEntries(PERSONAL_DATA_KEYS.map((k, i) => [k, `personal-${i}`]))
    const s = memoryStorage(personal)
    await buildDemoData({ storage: s, now: NOW })
    await demoApi(s).createFoodRecord({ date: '2026-11-18', method: 'manual', items: [{ name: 'Extra', quantity: '1', unit: 'bowl', energyKcal: '100', proteinG: '1' }] })
    const r = await buildDemoData({ storage: s, now: NOW })
    assert.equal((await demoApi(s).listFoodRecords()).data.items.length, r.foodRecords, 'edits gone after a rebuild')
    for (const [k, v] of Object.entries(personal)) assert.equal(s.getItem(k), v)
    // the personal scope sees none of the demo data
    const keys = scopeKeys('personal')
    assert.notEqual(keys.store, DEMO_STORE_KEY)
})

test('enter and exit demo switch the mode only', async () => {
    const s = memoryStorage()
    await enterDemo(s, { now: NOW })
    assert.equal(readMode(s), 'demo')
    const before = s.getItem(DEMO_STORE_KEY)
    exitDemo(s)
    assert.equal(s.getItem(MODE_KEY), 'personal')
    assert.equal(s.getItem(DEMO_STORE_KEY), before, 'exit keeps demo data until the next entry')
})
