/**
 * UX preview fixtures for the five Calculated Reference states (DH-NG-004 §11, §12; Q7; D-105).
 *
 * Illustrative only. These are not results for the user, they are not produced by any rule,
 * and they can never become a goal: nothing that reads them can save or activate anything.
 * The shape is the display shape from utils/referenceDisplay.js (the same one the live
 * spec v1 assessment is turned into), so the preview and the real card look identical. Example numbers follow spec v1's own worked
 * example (height 160 cm, W = 56.32 kg) and are labelled illustrative wherever they appear.
 */
const freeze = (v) => {
    if (v && typeof v === 'object') {
        Object.values(v).forEach(freeze)
        Object.freeze(v)
    }
    return v
}

export const REFERENCE_SCENARIOS = freeze([
    {
        key: 'invalid-input',
        status: 'invalid-input',
        fieldErrors: [
            { field: 'Current weight', section: 'measurements', message: 'Check this value.' },
            { field: 'Weight measurement date', section: 'measurements', message: 'The date cannot be in the future.' },
        ],
        reasons: [],
        firstSection: 'measurements',
        reference: null,
    },
    {
        key: 'incomplete',
        status: 'incomplete',
        fieldErrors: [],
        reasons: [
            { section: 'kidney', group: 'incomplete', text: 'You selected “I’m not sure” for your CKD stage. A confirmed stage is needed for this calculation.' },
            { section: 'recent', group: 'incomplete', text: 'Swelling or fluid build-up: not answered yet.' },
        ],
        firstSection: 'kidney',
        reference: null,
    },
    {
        key: 'outside-v1-scope',
        status: 'outside-v1-scope',
        fieldErrors: [],
        reasons: [{ section: 'kidney', group: 'outside-v1-scope', text: 'Dialysis: the current method covers people who are not receiving dialysis.' }],
        firstSection: null,
        reference: null,
    },
    {
        key: 'review-needed',
        status: 'review-needed',
        fieldErrors: [],
        reasons: [{ section: 'recent', group: 'review-needed', text: 'You mentioned recent unplanned weight loss.' }],
        firstSection: 'recent',
        reference: null,
    },
    {
        key: 'reference-available',
        status: 'reference-available',
        fieldErrors: [],
        reasons: [],
        firstSection: null,
        reference: {
            protein: { value: 45.056, unit: 'g/day' },
            energy: { min: 1408, max: 1971.2, unit: 'kcal/day' },
            weight: { kg: 56.32, basis: 'BMI 22 reference weight', measuredOn: null },
            guidance: [
                { nutrient: 'energy', label: 'KDOQI 2020 · Statement 3.1.1', name: 'KDOQI Clinical Practice Guideline for Nutrition in CKD' },
                { nutrient: 'protein', label: 'KDIGO 2024 · Recommendation 3.3.1.1', name: 'KDIGO Clinical Practice Guideline for the Evaluation and Management of CKD' },
            ],
            formulaVersion: 'renalplate-reference-v1.3 (illustrative)',
            notes: [],
        },
    },
])
