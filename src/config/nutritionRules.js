/**
 * Nutrition rules, versioned.
 *
 * Source: team-provided workbook `CKD_Nutrition.xlsx` (sheet 工作表1), documented in
 * `NUTRITION_FORMULA_SPEC_v0.md`. Values are copied from the workbook; do not change them
 * without a new version and an approved decision.
 *
 * Pure data: no Vue, no browser APIs, so a Node backend can import this file (D-029).
 */

export const RULES_VERSION = 'ckd-workbook-2026-11-18'

const deepFreeze = (value) => {
    if (value && typeof value === 'object') {
        Object.values(value).forEach(deepFreeze)
        Object.freeze(value)
    }
    return value
}

export const nutritionRules = deepFreeze({
    version: RULES_VERSION,

    source: {
        label: 'Team-provided CKD nutrition workbook',
        // C7: original document for the energy coefficients still to be named by the initiator
        citationPending: true,
    },

    applicability: {
        minAge: 18, // C8: existing app rule
        // C2: dialysis 'yes' and 'unknown' are not supported until confirmed
        supportedDialysis: ['no'],
    },

    // F1: workbook C3 = 22 × height(m)²
    idealBodyWeight: {
        bmi: 22,
    },

    // F2: workbook E7:F11, kcal per kg ideal body weight per day
    energy: {
        olderAdultFromAge: 65, // D-031: workbook says <65 / >65; 65 uses the older band
        coefficients: {
            male: { underOlderAge: [33, 35], olderAge: [28, 30] },
            female: { underOlderAge: [28, 30], olderAge: [25, 28] },
        },
    },

    // F3, F4: workbook B13:G19, g protein per kg ideal body weight per day
    protein: {
        gramsPerExchange: 7,
        // Table A, row 13: 抽血需減少蛋白質攝取 (blood test indicates reduce). DM and non-DM rows identical.
        tableA: { G1: 0.8, G2: 0.8, G3a: 0.8, G3b: 0.6, G4: 0.6, G5: 0.6 },
        // Table B, row 17: 無異常 (no abnormality). null = 不須特別限制 (no special restriction).
        // G3b to G5 list both workbook values in cell order (B19, C19).
        tableB: { G1: null, G2: null, G3a: 0.8, G3b: [0.8, 0.6], G4: [0.8, 0.6], G5: [0.8, 0.6] },
        // C3: which table applies is not decided ('A' | 'B' | 'pending')
        tableSelection: 'pending',
        // C4: two values in table B are a range or a choice ('range' | 'pending')
        tableBMultipleValues: 'pending',
    },

    // F5: workbook A21:B21 (also KDIGO 2024 Rec 3.3.2.1)
    sodium: {
        maxSodiumGPerDay: 2,
        maxSaltGPerDay: 5,
    },
})

export const CKD_STAGES = Object.freeze(['G1', 'G2', 'G3a', 'G3b', 'G4', 'G5'])
export const SEX_OPTIONS = Object.freeze(['male', 'female', 'prefer_not_to_say'])
export const DIALYSIS_OPTIONS = Object.freeze(['no', 'yes', 'unknown'])
