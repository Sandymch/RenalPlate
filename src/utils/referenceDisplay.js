/**
 * How a calculated reference assessment is described to people (DH-SPEC-001 §6, §7, Q3, Q4).
 *
 * Turns the assessment (services/referenceAssessment.js) into plain, neutral text: one heading,
 * a description and next steps per state, and one readable line per reason with the Health
 * Details section it belongs to. The same shape is used by the illustrative UX preview fixtures,
 * so live and preview states look identical. These are product states, not a severity scale.
 * No Vue imports.
 */
import { HEALTH_SECTIONS } from '../config/healthQuestions.js'

export const SECTION_NAMES = Object.freeze(Object.fromEntries(HEALTH_SECTIONS.map((s) => [s.key, s.title])))

const FIELD_NAMES = Object.freeze({
    age: 'Age',
    heightCm: 'Height',
    weightKg: 'Current weight',
    weightMeasuredOn: 'Weight measurement date',
    ckdStage: 'CKD stage',
    dialysis: 'Dialysis',
    transplant: 'Kidney transplant',
    pregnantOrBreastfeeding: 'Pregnant or breastfeeding',
    weightLoss: 'Unplanned weight loss',
    appetiteReduced: 'Eating less or reduced appetite',
    swellingOrFluid: 'Swelling or fluid build-up',
    frailtyTold: 'Told about frailty, muscle loss or malnutrition',
    recentIllness: 'Recently unwell or in hospital',
    diabetes: 'Diabetes',
})
export const fieldName = (field) => FIELD_NAMES[field] ?? field

/** Copy per state (DH-SPEC-001 §6). `actions` are the next steps the card offers. */
export const STATE_COPY = Object.freeze({
    'invalid-input': {
        heading: 'Some details need checking',
        text: 'Please review the highlighted fields before continuing.',
        actions: [{ go: 'health-error', label: 'Check highlighted fields' }],
    },
    incomplete: {
        heading: 'A little more information is needed',
        text: 'Some details have not been provided or confirmed yet. You can update them whenever you’re ready.',
        support: 'You can update this information later or choose another way to set your goal.',
        actions: [{ go: 'health-reason', label: 'Review health details' }],
    },
    'outside-v1-scope': {
        heading: 'This calculated reference isn’t available for your situation',
        text: 'The current calculation method covers certain health situations. It doesn’t provide an automatic reference for the information you’ve entered.',
        support: 'You can still record food and use a goal recommended by your care team or one you enter yourself.',
        actions: [{ go: 'care_team', label: 'Use care team recommendation' }, { go: 'custom', label: 'Set your own goal' }],
    },
    'review-needed': {
        heading: 'Some details may need a closer look',
        text: 'Some of the health information you’ve provided may affect which nutrition reference is appropriate.',
        support: 'You may wish to review these details with your care team before using a calculated reference.',
        actions: [{ go: 'health-reason', label: 'Review health details' }, { go: 'care_team', label: 'Use care team recommendation' }],
    },
    'reference-available': {
        heading: 'Your reference is ready to review',
        text: 'This is a calculated nutrition reference, not a personalised prescription.',
        actions: [],
    },
})

const OUTSIDE_TEXT = Object.freeze({
    'outside:age-under-18': 'Age: the current method covers adults aged 18 and over.',
    'outside:ckd-stage': 'CKD stage: the current method covers stages G3a to G5.',
    'outside:dialysis': 'Dialysis: the current method covers people who are not receiving dialysis.',
    'outside:transplant': 'Kidney transplant: the current method doesn’t cover people who have had a kidney transplant.',
    'outside:pregnantOrBreastfeeding': 'Pregnant or breastfeeding: the current method has no automatic reference for this situation.',
})

const REVIEW_TEXT = Object.freeze({
    weightLoss: 'You mentioned recent unplanned weight loss.',
    appetiteReduced: 'You mentioned eating less than usual or a reduced appetite.',
    swellingOrFluid: 'You mentioned swelling or fluid build-up, which can affect the weight used.',
    frailtyTold: 'You mentioned being told about frailty, muscle loss or malnutrition.',
    recentIllness: 'You mentioned being recently unwell, in hospital, or having a flare-up.',
})

/** One readable line for a reason code from the assessment. */
export function reasonText({ code, field }) {
    if (OUTSIDE_TEXT[code]) return OUTSIDE_TEXT[code]
    if (code === 'unknown:ckdStage') {
        return 'You selected “I’m not sure” for your CKD stage. A confirmed stage is needed for this calculation.'
    }
    if (code.startsWith('unknown:')) return `${fieldName(field)}: you answered “I’m not sure”.`
    if (code.startsWith('unanswered:')) return `${fieldName(field)}: not answered yet.`
    if (code.startsWith('review:')) return REVIEW_TEXT[field] ?? `${fieldName(field)}: you answered yes.`
    return fieldName(field)
}

const ERROR_TEXT = Object.freeze({
    'future-date': 'The date cannot be in the future.',
    invalid: 'Check this value.',
})

const WEIGHT_BASIS = Object.freeze({ 'current-weight': 'Current weight' })

/**
 * The display shape shared by live assessments and preview fixtures:
 * { status, fieldErrors: [{ field, section, message }], reasons: [{ section, text, group }],
 *   reference: null | { protein, energy, weight: { kg, basis, measuredOn }, guidance, formulaVersion } }
 * A reason's group is the state it belongs to, so the card can show the main state's reasons
 * first and the rest under "Also noted".
 */
export function describeAssessment(assessment) {
    if (!assessment) return null
    const group = (code) => ({ outside: 'outside-v1-scope', unknown: 'incomplete', unanswered: 'incomplete', review: 'review-needed' })[code.split(':')[0]]
    return {
        status: assessment.status,
        fieldErrors: assessment.fieldErrors.map((e) => ({
            field: fieldName(e.field), section: e.section, message: ERROR_TEXT[e.code] ?? ERROR_TEXT.invalid,
        })),
        reasons: assessment.reasons.map((r) => ({ section: r.section, text: reasonText(r), group: group(r.code) })),
        firstSection: assessment.fieldErrors[0]?.section ?? assessment.reasons.find((r) => !r.code.startsWith('outside:'))?.section ?? null,
        reference: assessment.status === 'reference-available'
            ? {
                protein: { value: assessment.protein.value, unit: 'g/day' },
                energy: { min: assessment.energy.min, max: assessment.energy.max, unit: 'kcal/day' },
                weight: {
                    kg: assessment.weight.valueKg,
                    basis: WEIGHT_BASIS[assessment.weight.basis] ?? null,
                    measuredOn: assessment.weight.measurementDate ?? null,
                },
                guidance: assessment.guidance.map((g) => ({ nutrient: g.nutrient, label: `${g.short} ${g.year} · ${g.section}`, name: g.name })),
                formulaVersion: assessment.formulaVersion,
            }
            : null,
    }
}
