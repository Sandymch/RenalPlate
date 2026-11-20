/**
 * UX preview fixtures for the five Calculated Reference states (DH-NG-004 §11, §12; Q7; D-105).
 *
 * Illustrative only. These are not results for the user, they are not produced by any rule,
 * and they can never become a goal: nothing that reads them can save or activate anything.
 * The shape mirrors what a future assessment response may contain (status, reasons with the
 * related section, reference values, source metadata) so the presentation can be reviewed
 * before the team's calculation service exists. Which conditions lead to which status is the
 * team's decision and is not implemented here. Example numbers follow spec v1's own worked
 * example (W = 60 kg) and are labelled illustrative wherever they appear.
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
        label: 'Some details need checking',
        status: 'invalid-input',
        fieldErrors: [
            { section: 'measurements', field: 'Current weight (kg)', message: 'Enter a number with up to one decimal place.' },
            { section: 'measurements', field: 'When was your weight measured?', message: 'The date cannot be in the future.' },
        ],
        reasons: [],
        reference: null,
    },
    {
        key: 'incomplete',
        label: 'A little more information is needed',
        status: 'incomplete',
        fieldErrors: [],
        reasons: [
            { section: 'kidney', text: 'CKD stage: answered “I’m not sure”' },
            { section: 'recent', text: 'Swelling or fluid build-up: not answered yet' },
        ],
        reference: null,
    },
    {
        key: 'outside-v1-scope',
        label: 'This calculation isn’t available for your situation',
        status: 'outside-v1-scope',
        fieldErrors: [],
        reasons: [{ section: 'kidney', text: 'Example: the current method does not cover people receiving dialysis' }],
        reference: null,
    },
    {
        key: 'review-needed',
        label: 'Some details need further review',
        status: 'review-needed',
        fieldErrors: [],
        reasons: [{ section: 'recent', text: 'Example: swelling was reported, so the weight used may need checking' }],
        reference: null,
    },
    {
        key: 'reference-available',
        label: 'Your reference is ready to review',
        status: 'reference-available',
        fieldErrors: [],
        reasons: [],
        reference: {
            energy: { min: 1500, max: 2100, unit: 'kcal/day' },
            protein: { value: 48, unit: 'g/day' },
            weight: { kg: 60, basis: 'Current measured weight', measuredOn: '2026-11-15' },
            guidance: [
                { nutrient: 'Energy', name: 'KDOQI Clinical Practice Guideline for Nutrition in CKD', year: 2020, section: 'Energy intake, 3.1.1' },
                { nutrient: 'Protein', name: 'KDIGO Clinical Practice Guideline for CKD', year: 2024, section: '3.3.1' },
            ],
            formulaVersion: 'spec-v1 (illustrative)',
        },
    },
])
