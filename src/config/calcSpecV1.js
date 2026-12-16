/**
 * Calculated reference rules, v1 (D-128, D-129).
 *
 * The teammate's backend is the source of truth (`backend/functions/nutrition_calculator.py`,
 * main a71559f); the team spec `RenalPlate-calculation-spec-v1.md` (2026-11-18) is the
 * background. Where the two differ, the backend wins (D-129). The backend recalculates on save,
 * so this copy only drives the live preview and the mock. Keep both in step: a change here
 * without the same change there would show one number and save another.
 *
 * Values are copied, never tuned. Pure data: no Vue, no browser APIs.
 */

const deepFreeze = (value) => {
    if (value && typeof value === 'object') {
        Object.values(value).forEach(deepFreeze)
        Object.freeze(value)
    }
    return value
}

// backend FORMULA_VERSION; sent back as `rulesVersion` when a calculated goal is confirmed
export const FORMULA_VERSION = 'renalplate-reference-v1.3'

export const calcSpecV1 = deepFreeze({
    version: FORMULA_VERSION,

    // Project convention for estimating reference weight from height.
    referenceBmi: 22,
    weightBasis: 'bmi-22',

    // KDOQI 2020, 3.1.1: W × 25 to W × 35 kcal/day, a range, never a midpoint (G1 to G5)
    energyKcalPerKg: { min: 25, max: 35 },

    // KDIGO 2024, 3.3.1.1: W × 0.8 g/day, a reference target, for G3a to G5 only.
    // G1 and G2 get no protein reference (information message, still reference-available).
    proteinGPerKg: 0.8,
    proteinStages: ['G3a', 'G3b', 'G4', 'G5'],

    sources: {
        energy: { guidelineId: 'KDOQI', guidelineYear: 2020, section: '3.1.1' },
        protein: { guidelineId: 'KDIGO', guidelineYear: 2024, section: '3.3.1.1' },
    },

    // automatic references are for adults; a "yes" here is outside the automatic rules
    minAge: 18,
    outsideWhenYes: ['dialysis', 'transplant', 'pregnantOrBreastfeeding'],

    // a "yes" here asks for a review with the care team first
    reviewWhenYes: ['weightLoss', 'appetiteReduced', 'swellingOrFluid', 'frailtyTold', 'recentIllness'],

    // unanswered is incomplete; "unknown" is incomplete too, except where listed
    required: [
        'age', 'heightCm', 'weightKg', 'weightMeasuredOn',
        'ckdStage', 'dialysis', 'transplant', 'pregnantOrBreastfeeding', 'diabetes',
        'weightLoss', 'appetiteReduced', 'swellingOrFluid', 'frailtyTold', 'recentIllness',
    ],
    unknownAllowed: ['diabetes'],

    // the main status when several apply; every message is kept
    statusOrder: ['invalid-input', 'outside-v1-scope', 'review-needed', 'incomplete'],
})

export const ASSESSMENT_STATUSES = Object.freeze([...calcSpecV1.statusOrder, 'reference-available'])
