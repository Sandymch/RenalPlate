/**
 * How the current goal is described to the user, shared by Food Log and Home (DH-HOME-002 §1.2).
 *
 * Source title, "Reference only" for calculated plans, and each date labelled for what it is:
 * "Recommended on" = when the care team gave it (care team plans only); "Active since" = when
 * the plan became the current one (a timestamp, shown as a local date, D-073).
 * A nutrient the plan has no value for is never filled in; it gets its own short reason.
 * No Vue imports.
 */
import { formatDate, formatTimestampDate, energyText, proteinText } from './format.js'

export const GOAL_SOURCE_TITLES = Object.freeze({
    calculated: 'Calculated Reference',
    care_team: 'Care Team Recommendation',
    custom: 'Your Own Goal',
    legacy: 'Earlier goal',
})

/** Label for one nutrient of a saved plan, e.g. "Care Team Recommendation" or "Not provided by care team". */
export function nutrientStatusText(plan, nutrient) {
    const value = plan?.[nutrient]
    if (!value) return null
    if (value.kind === 'pending') return 'Pending confirmation'
    if (value.kind === 'none') {
        if (plan.sourceType === 'care_team') return 'Not provided by care team'
        // G1, G2: the calculated reference sets no protein target (D-129)
        if (plan.sourceType === 'calculated' && nutrient === 'protein') return GOAL_SOURCE_TITLES.calculated
        return 'Not available'
    }
    const source = plan.nutrientSources?.[nutrient]
    return GOAL_SOURCE_TITLES[source] ?? GOAL_SOURCE_TITLES[plan.sourceType] ?? null
}

/** True for a calculated plan saved with the v1 reference rules (its calculation names a formulaVersion, D-129). */
export const isSpecV1Plan = (plan) => plan?.sourceType === 'calculated' && typeof plan.calculation?.formulaVersion === 'string'

// a saved plan keeps the method it was calculated with; older plans are never recomputed (§7.4)
const calculatedNote = (plan) => (isSpecV1Plan(plan)
    ? 'Reference only. Check it with your care team.'
    : 'Reference only, set with the earlier workbook method.')

/** Title, optional note and labelled dates for a GoalPlan, or null when there is no plan. */
export function goalSourceInfo(plan) {
    if (!plan) return null
    const dates = []
    if (plan.sourceType === 'care_team' && plan.sourceRef?.recommendedOn) {
        dates.push({ label: 'Recommended on', value: formatDate(plan.sourceRef.recommendedOn) })
    }
    if (plan.effectiveAt) dates.push({ label: 'Active since', value: formatTimestampDate(plan.effectiveAt) })
    return {
        title: GOAL_SOURCE_TITLES[plan.sourceType] ?? 'Goal',
        note: plan.sourceType === 'calculated' ? calculatedNote(plan) : '',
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
    // G1, G2: the reference rules set no protein target (D-129, checklist §5); not an error, not 0
    if (plan?.sourceType === 'calculated' && key === 'protein' && goal?.kind === 'none') return { missing: 'Not set by this tool' }
    if (goal?.kind === 'pending') return { missing: 'Pending confirmation' }
    return { missing: `No ${n.name} goal in your current plan` }
}

/**
 * The selected goal for one nutrient, labelled for what it is (DH-SPEC-001 §4.6, §5.1, Q1, Q2):
 * a calculated plan gives a "Reference range" (energy) or a "Reference target" (protein); a care
 * team or own goal is a "Selected goal". The shape is kept as it is: a range is never turned
 * into one number, a single number is never widened. Returns `{ missing }` when there is no value.
 */
export function goalTarget(plan, key) {
    const n = NUTRIENTS[key]
    if (!plan) return { missing: 'No nutrition goal selected.' }
    const goal = plan[n.field]
    const value = n.text(goal)
    if (!value) return { missing: goalNutrientText(plan, key).missing }
    const isRange = goal.kind === 'range'
    const calculated = plan.sourceType === 'calculated'
    const label = calculated ? (isRange ? 'Reference range' : 'Reference target') : (isRange ? 'Selected range' : 'Selected goal')
    return { label, value, unit: n.unit, text: `${value} ${n.unit}/day`, isRange, calculated }
}

// rounding as shown (D-036): energy to whole kcal, protein to one decimal
const shown = { energy: (x) => Math.round(x), protein: (x) => Math.round(x * 10) / 10 }

const COMPARISON = Object.freeze({
    energy: {
        below: 'Your recorded energy is below the displayed reference range. This describes your food log, not a clinical assessment.',
        within: 'Your recorded energy falls within the displayed reference range. This does not confirm that your individual nutrition needs have been met.',
        above: 'Your recorded energy is above the displayed reference range. This is a comparison with your selected reference, not a safety warning.',
        partial: 'Some food records are missing energy values. This total is incomplete, so a reliable comparison with the reference range isn’t available.',
    },
    protein: {
        below: 'Your recorded protein is below the selected reference target.',
        above: 'Your recorded protein is above the selected reference target.',
        support: 'This comparison is based on your food records. It is not a clinical assessment or a recommendation to increase or reduce protein.',
        partial: 'Some food records are missing protein values. The recorded total is incomplete.',
    },
})

/**
 * Neutral words comparing what was recorded with a calculated reference (DH-SPEC-001 §4.2 to
 * §4.4, §5.3, §5.4). Food Log only; Home shows numbers. Partial data always wins over a
 * comparison; no records or no values means no comparison (never treated as 0). Care team and
 * own goals keep their existing above-goal chip (D-083), so this returns null for them.
 * Returns `{ position, text, support? }` or null.
 */
export function referenceComparison(plan, key, total) {
    const target = goalTarget(plan, key)
    if (target.missing || !target.calculated || !total || total.knownItems === 0) return null
    const words = COMPARISON[key]
    if (total.missingItems > 0) return { position: 'partial', text: words.partial }
    const goal = plan[NUTRIENTS[key].field]
    const sum = shown[key](total.sum)
    let position
    if (goal.kind === 'range') position = sum < shown[key](goal.min) ? 'below' : sum > shown[key](goal.max) ? 'above' : 'within'
    else position = sum < shown[key](goal.value) ? 'below' : sum > shown[key](goal.value) ? 'above' : null
    if (!position || !words[position]) return null
    return { position, text: words[position], support: words.support ?? null }
}
