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
    dialysisType: 'Dialysis type',
    previousWeightKg: 'Previous weight',
    previousWeightOn: 'Previous weight date',
    previousWeightUnknown: 'I don’t know these details',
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

// backend message codes (nutrition_calculator.py) and the state each belongs to
const CODE_STATUS = Object.freeze({
    'invalid-value': 'invalid-input',
    'future-date': 'invalid-input',
    'inconsistent-dialysis-type': 'invalid-input',
    'previous-weight-marked-unknown': 'invalid-input',
    'previous-weight-not-applicable': 'invalid-input',
    'previous-weight-pair-required': 'invalid-input',
    'previous-date-after-current': 'invalid-input',
    'adult-reference-only': 'outside-v1-scope',
    'outside-reference-scope': 'outside-v1-scope',
    'health-change-needs-review': 'review-needed',
    'required-for-reference': 'incomplete',
    'answer-needs-confirmation': 'incomplete',
    'protein-reference-not-set': 'information',
})

// backend section keys → Health Details section keys
const SECTION_KEYS = Object.freeze({ measurements: 'measurements', kidneyCare: 'kidney', recentChanges: 'recent', otherInformation: 'other' })

const OUTSIDE_TEXT = Object.freeze({
    age: 'Age: the current method covers adults aged 18 and over.',
    dialysis: 'Dialysis: the current method covers people who are not receiving dialysis.',
    transplant: 'Kidney transplant: the current method doesn’t cover people who have had a kidney transplant.',
    pregnantOrBreastfeeding: 'Pregnant or breastfeeding: the current method has no automatic reference for this situation.',
})

const REVIEW_TEXT = Object.freeze({
    weightLoss: 'You mentioned recent unplanned weight loss.',
    appetiteReduced: 'You mentioned eating less than usual or a reduced appetite.',
    swellingOrFluid: 'You mentioned swelling or fluid build-up.',
    frailtyTold: 'You mentioned being told about frailty, muscle loss or malnutrition.',
    recentIllness: 'You mentioned being recently unwell, in hospital, or having a flare-up.',
})

/** One readable line for a backend message (DH-SPEC-001 §6 wording; the backend text otherwise). */
export function reasonText({ code, field, message }) {
    if (code === 'adult-reference-only' || code === 'outside-reference-scope') return OUTSIDE_TEXT[field] ?? message
    if (code === 'answer-needs-confirmation') {
        return field === 'ckdStage'
            ? 'You selected “I’m not sure” for your CKD stage. A confirmed stage is needed for this calculation.'
            : `${fieldName(field)}: you answered “I’m not sure”.`
    }
    if (code === 'required-for-reference') return `${fieldName(field)}: not answered yet.`
    if (code === 'health-change-needs-review') return REVIEW_TEXT[field] ?? message
    return message
}

const GUIDELINES = Object.freeze({
    KDOQI: { name: 'KDOQI Clinical Practice Guideline for Nutrition in CKD', kind: 'Statement' },
    KDIGO: { name: 'KDIGO Clinical Practice Guideline for the Evaluation and Management of CKD', kind: 'Recommendation' },
})
const guidance = (nutrient, src) => src && {
    nutrient,
    label: `${src.guidelineId} ${src.guidelineYear} · ${GUIDELINES[src.guidelineId]?.kind ?? 'Section'} ${src.section}`,
    name: GUIDELINES[src.guidelineId]?.name ?? src.guidelineId,
}

export const WEIGHT_BASIS = Object.freeze({ 'current-weight': 'Current weight', 'bmi-22': 'BMI 22 reference weight' })

/**
 * The display shape shared by live assessments and preview fixtures:
 * { status, fieldErrors: [{ field, section, message }], reasons: [{ section, text, group }],
 *   firstSection, reference: null | { protein: null | { value }, energy, weight: { kg, basis,
 *   measuredOn }, guidance, formulaVersion, notes } }
 * A reason's group is the state it belongs to, so the card can show the main state's reasons
 * first and the rest under "Also noted". Information messages (G1/G2 protein) go to `notes`.
 */
export function describeAssessment(assessment) {
    if (!assessment) return null
    const items = assessment.messages.map((m) => ({ ...m, group: CODE_STATUS[m.code] ?? null, section: SECTION_KEYS[m.section] ?? 'other' }))
    const errors = items.filter((m) => m.group === 'invalid-input')
    const reasons = items.filter((m) => m.group && m.group !== 'invalid-input' && m.group !== 'information')
    const available = assessment.status === 'reference-available'
    return {
        status: assessment.status,
        fieldErrors: errors.map((e) => ({ field: fieldName(e.field), section: e.section, message: e.message })),
        reasons: reasons.map((r) => ({ section: r.section, text: reasonText(r), group: r.group })),
        firstSection: errors[0]?.section ?? reasons.find((r) => r.group !== 'outside-v1-scope')?.section ?? null,
        reference: available
            ? {
                protein: assessment.proteinReference ? { value: assessment.proteinReference.value, unit: 'g/day' } : null,
                energy: { min: assessment.energyReference.min, max: assessment.energyReference.max, unit: 'kcal/day' },
                weight: {
                    kg: assessment.calculationWeight?.valueKg ?? null,
                    basis: WEIGHT_BASIS[assessment.calculationWeight?.basis] ?? null,
                    measuredOn: assessment.calculationWeight?.measurementDate ?? null,
                },
                guidance: [guidance('energy', assessment.sources.energy), guidance('protein', assessment.sources.protein)].filter(Boolean),
                formulaVersion: assessment.formulaVersion,
                notes: items.filter((m) => m.group === 'information').map((m) => m.message),
            }
            : null,
    }
}
