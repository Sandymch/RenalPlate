/**
 * How the current goal is described to the user, shared by Food Log and Home (DH-HOME-002 §1.2).
 *
 * Source title, "Reference only" for calculated plans, and each date labelled for what it is:
 * "Recommended on" = when the care team gave it (care team plans only); "Active since" = when
 * the plan became the current one (a timestamp, shown as a local date, D-073).
 * A nutrient the plan has no value for is never filled in; it gets its own short reason.
 * No Vue imports.
 */
import { SOURCE_LABELS, formatDate, formatTimestampDate, energyText, proteinText } from './format.js'

export const GOAL_SOURCE_TITLES = Object.freeze({
    calculated: 'Calculated reference',
    care_team: 'Care team recommendation',
    custom: 'Your own goal',
    legacy: 'Earlier goal',
})

/** Title, optional note and labelled dates for a GoalPlan, or null when there is no plan. */
export function goalSourceInfo(plan) {
    if (!plan) return null
    const dates = []
    if (plan.sourceType === 'care_team' && plan.sourceRef?.recommendedOn) {
        dates.push({ label: 'Recommended on', value: formatDate(plan.sourceRef.recommendedOn) })
    }
    if (plan.effectiveAt) dates.push({ label: 'Active since', value: formatTimestampDate(plan.effectiveAt) })
    return {
        title: GOAL_SOURCE_TITLES[plan.sourceType] ?? SOURCE_LABELS[plan.sourceType] ?? 'Goal',
        note: plan.sourceType === 'calculated' ? 'Reference only, from the team-provided workbook.' : '',
        dates,
    }
}

const NUTRIENTS = {
    protein: { field: 'protein', unit: 'g', text: proteinText, name: 'protein' },
    energy: { field: 'energy', unit: 'kcal', text: energyText, name: 'energy' },
}

/**
 * One nutrient of a plan for display: `{ value, unit, isRange }` when the plan has a number,
 * otherwise `{ missing }` with the reason (D-041, D-050), e.g. "Not provided by care team".
 */
export function goalNutrientText(plan, key) {
    const n = NUTRIENTS[key]
    const goal = plan?.[n.field]
    const value = n.text(goal)
    if (value) return { value, unit: n.unit, isRange: goal.kind === 'range' }
    if (plan?.sourceType === 'care_team') return { missing: 'Not provided by care team' }
    if (goal?.kind === 'pending') return { missing: 'Pending confirmation' }
    return { missing: `No ${n.name} goal in your current plan` }
}
