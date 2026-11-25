/**
 * Calculation spec v1 (team spec `RenalPlate-calculation-spec-v1.md`, 2026-11-18; DH-SPEC-001 §3).
 *
 * Replaces the workbook rules in nutritionRules.js for new calculated references. Saved goals
 * that were calculated with the workbook keep their own snapshot and are never recomputed.
 *
 * Values here are copied from the spec. Do not change them without a new version and an
 * approved decision. Pure data: no Vue, no browser APIs, so a backend can import it.
 */

const deepFreeze = (value) => {
    if (value && typeof value === 'object') {
        Object.values(value).forEach(deepFreeze)
        Object.freeze(value)
    }
    return value
}

// Pending teammate confirmation (DH-SPEC-001 §17.1): the backend's formulaVersion identifier.
export const FORMULA_VERSION = 'calc-spec-v1'

export const calcSpecV1 = deepFreeze({
    version: FORMULA_VERSION,

    // spec §2.2: W is the current measured weight; BMI 22 × height² is not used
    weightBasis: 'current-weight',

    // spec §2.3, KDOQI 2020: W × 25 to W × 35 kcal/day, shown as a range, never a midpoint
    energyKcalPerKg: { min: 25, max: 35 },

    // spec §2.4, KDIGO 2024: W × 0.8 g/day, a reference target (not an upper limit)
    proteinGPerKg: 0.8,

    guidance: [
        { nutrient: 'energy', name: 'KDOQI Clinical Practice Guideline for Nutrition in CKD', short: 'KDOQI', year: 2020, section: 'Statement 3.1.1' },
        { nutrient: 'protein', name: 'KDIGO Clinical Practice Guideline for the Evaluation and Management of CKD', short: 'KDIGO', year: 2024, section: 'Recommendation 3.3.1.1' },
    ],

    // spec §1 and §4: the automatic reference covers adults, known G3a to G5, not on dialysis,
    // no transplant, not pregnant or breastfeeding. 65 alone never changes anything.
    scope: {
        minAge: 18,
        stages: ['G3a', 'G3b', 'G4', 'G5'],
        outsideStages: ['G1', 'G2'],
        // a "yes" to any of these is outside the v1 automatic rules
        outsideWhenYes: ['dialysis', 'transplant', 'pregnantOrBreastfeeding'],
    },

    // spec §2.2 and §4: weight, nutrition or acute-illness concerns ask for a closer look
    reviewWhenYes: ['weightLoss', 'appetiteReduced', 'swellingOrFluid', 'frailtyTold', 'recentIllness'],

    // spec §3: needed for the calculation. "unknown" never equals "no" (incomplete).
    required: [
        'age', 'heightCm', 'weightKg', 'weightMeasuredOn',
        'ckdStage', 'dialysis', 'transplant', 'pregnantOrBreastfeeding',
        'weightLoss', 'appetiteReduced', 'swellingOrFluid', 'frailtyTold', 'recentIllness',
    ],

    // ---- Pending teammate confirmation (DH-SPEC-001 §17.1). Conservative choices, reported. ----
    pending: {
        // which status wins when several apply; every reason is still listed
        statusOrder: ['invalid-input', 'outside-v1-scope', 'incomplete', 'review-needed', 'reference-available'],
        // spec §4 says a missing required value is invalid-input; the approved UX (DH-NG-004 Q2,
        // DH-SPEC-001 §6.2) treats unanswered as incomplete. The UX is followed here.
        unansweredStatus: 'incomplete',
        // diabetes does not change the v1 formula; whether an unknown answer blocks is not specified
        diabetesBlocks: false,
    },
})

export const ASSESSMENT_STATUSES = Object.freeze(calcSpecV1.pending.statusOrder)
