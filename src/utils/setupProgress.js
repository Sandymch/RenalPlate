/**
 * What the "Make RenalPlate yours" card on Home still offers (DH-ACC-002 §13).
 * Worked out from saved data only: a finished task never shows as missing, and
 * "I'm not sure" counts as an answer. Optional questions never make a task incomplete.
 *
 * - health: a core question in Your measurements or Your kidney care has no answer yet
 *   (the details a calculated reference looks at); the other sections are optional extras
 * - dietary: Dietary Needs has never been saved (allergy status still "Not provided yet")
 * - goal: there is no current goal
 */
import { answersFrom, sectionCounts } from './healthDetails.js'

export const SETUP_ITEMS = Object.freeze([
    Object.freeze({ key: 'health', label: 'Add health details', tab: 'health', icon: 'pi-user' }),
    Object.freeze({ key: 'dietary', label: 'Add dietary needs', tab: 'dietary', icon: 'pi-heart' }),
    Object.freeze({ key: 'goal', label: 'Choose a nutrition goal', tab: 'plans', icon: 'pi-bullseye' }),
])

export function setupItems({ profile, healthContext, dietaryNeeds, activePlanId }) {
    const answers = answersFrom(profile ?? {}, healthContext ?? {})
    const open = new Set()
    for (const key of ['measurements', 'kidney']) {
        const { answered, total } = sectionCounts(key, answers)
        if (answered < total) open.add('health')
    }
    if (!dietaryNeeds?.updatedAt || dietaryNeeds.allergies?.status === 'unanswered') open.add('dietary')
    if (!activePlanId) open.add('goal')
    return SETUP_ITEMS.filter((item) => open.has(item.key))
}
