/**
 * Fictional demo dataset (DH-ACC-002 ACC-D5, ACC-D9, D-113).
 *
 * Everything here is invented sample data for a fictional person. It is not a real patient,
 * not clinical guidance, and the values are not recommendations for anyone with CKD.
 * Food values are round numbers "entered by the sample user", not food composition data.
 *
 * The dataset is written through the mock API itself, under the demo keys only, so it passes
 * the same validation as anything a person saves. Dates are relative to today, so the demo
 * always has a today and a this week. Each build starts from empty demo keys (D-113).
 * The active goal exists only inside this fictional dataset (ACC-D9); personal profiles still
 * need Review change → Confirm and save.
 */
import { createMockApi } from '../api/mockApi.js'
import { localToday, addDays } from '../utils/dates.js'
import { createId as defaultCreateId } from '../utils/id.js'
import { DEMO_STORE_KEY, DEMO_HEALTH_CONTEXT_KEY, clearDemoData, writeMode } from './dataScope.js'
import { saveHealthContext } from './healthContext.js'

export const DEMO_LABEL = 'Demo mode · Fictional sample data'
export const DEMO_PERSONA = Object.freeze({ displayName: 'Sam' })

const PROFILE = { age: '58', heightCm: '168', weightKg: '60', sex: null, ckdStage: 'G3b', dialysis: 'no', otherConditions: 'High blood pressure' }
const CONTEXT = {
    transplant: 'no', weightLoss: 'no', appetiteReduced: 'no', swellingOrFluid: 'no', frailtyTold: 'no',
    recentIllness: 'no', diabetes: 'no', pregnantOrBreastfeeding: 'no', activityNote: 'Walks most mornings',
}
const OWN_GOAL = { energyKcal: '2000', proteinG: '55', note: 'Sample goal from the fictional persona.' }
const CARE_TEAM = { energyKcal: '1800', proteinG: '48', note: 'Fictional sample recommendation for the demo.' }

// [days ago, hour, minute, items]; a missing value (null) shows how Partial totals work
const ITEM = (name, quantity, unit, energyKcal, proteinG) => ({ name, quantity: String(quantity), unit, energyKcal: energyKcal === null ? '' : String(energyKcal), proteinG: proteinG === null ? '' : String(proteinG) })
const MEALS = [
    [0, 8, 0, [ITEM('Oat porridge', 1, 'bowl', 300, 10)]],
    [0, 12, 30, [ITEM('Chicken rice', 1, 'plate', 550, 25), ITEM('Apple', 1, 'piece', 80, null)]],
    [1, 8, 15, [ITEM('Toast with jam', 2, 'piece', 250, 6)]],
    [1, 13, 0, [ITEM('Vegetable noodle soup', 1, 'bowl', 400, 14)]],
    [1, 19, 0, [ITEM('Steamed fish with rice', 1, 'plate', 500, 24)]],
    [2, 8, 0, [ITEM('Oat porridge', 1, 'bowl', 300, 10)]],
    [2, 18, 45, [ITEM('Tofu stir-fry', 1, 'plate', 450, 18), ITEM('Steamed rice', 1, 'bowl', 200, 4)]],
    [3, 12, 15, [ITEM('Chicken rice', 1, 'plate', 550, 25)]],
    [3, 19, 30, [ITEM('Vegetable noodle soup', 1, 'bowl', 400, 14)]],
    [4, 8, 30, [ITEM('Toast with jam', 2, 'piece', 250, 6)]],
    [4, 19, 0, [ITEM('Steamed fish with rice', 1, 'plate', 500, 24)]],
    [5, 13, 0, [ITEM('Tofu stir-fry', 1, 'plate', 450, 18)]],
    [6, 8, 0, [ITEM('Oat porridge', 1, 'bowl', 300, 10)]],
    [6, 19, 15, [ITEM('Chicken rice', 1, 'plate', 550, 25)]],
]

/** A local time `daysAgo` before `base`, never later than `base` itself. */
function localTime(base, daysAgo, hour = 9, minute = 0) {
    const d = new Date(base)
    d.setDate(d.getDate() - daysAgo)
    d.setHours(hour, minute, 0, 0)
    return d > base ? new Date(base) : d
}

/**
 * Rebuilds the demo dataset from empty. Touches demo keys only.
 * @returns {Promise<{ activePlanId: string, foodRecords: number }>}
 */
export async function buildDemoData({ storage, now = () => new Date(), createId = defaultCreateId } = {}) {
    const base = now()
    const today = localToday(base)
    const dayOf = (daysAgo) => addDays(today, -daysAgo)
    const { failed } = clearDemoData(storage)
    if (failed.length) throw new Error('The previous demo data could not be removed.')

    let clock = base
    const at = (daysAgo, hour, minute) => { clock = localTime(base, daysAgo, hour, minute) }
    const api = createMockApi({ storage, storeKey: DEMO_STORE_KEY, legacyKey: null, now: () => clock, createId })

    at(30, 10, 0)
    await api.putProfile(PROFILE)
    await api.putCustomGoal(OWN_GOAL)
    await api.createGoalPlan({ sourceType: 'custom' })

    at(21, 11, 0)
    await api.putDietaryNeeds({
        allergies: { status: 'specified', items: [{ code: 'peanuts', label: 'Peanuts' }] },
        avoidFoods: [{ label: 'Very spicy food' }],
        restrictions: [{ item: 'Salty snacks', type: 'limit', source: 'care_team', confirmed: true, effectiveDate: dayOf(21) }],
    })
    const care = (await api.createCareTeamRecommendation({ recommendedOn: dayOf(21), ...CARE_TEAM })).data
    const plan = (await api.createGoalPlan({ sourceType: 'care_team', sourceRef: { careTeamRecommendationId: care.id } })).data

    at(7, 9, 0)
    saveHealthContext({ ...CONTEXT, weightMeasuredOn: dayOf(7) }, { storage, key: DEMO_HEALTH_CONTEXT_KEY, now: () => clock.toISOString() })

    for (const [daysAgo, hour, minute, items] of MEALS) {
        at(daysAgo, hour, minute)
        await api.createFoodRecord({ date: dayOf(daysAgo), method: 'manual', items })
    }
    return { activePlanId: plan.id, foodRecords: MEALS.length }
}

/** Try the demo: fresh sample data, then demo mode. The caller reloads the page. */
export async function enterDemo(storage, options = {}) {
    const result = await buildDemoData({ storage, ...options })
    writeMode(storage, 'demo')
    return result
}

/** Exit demo: back to personal mode. Demo data stays until the next entry rebuilds it. */
export const exitDemo = (storage) => writeMode(storage, 'personal')
