/**
 * Health Details questions (DH-NG-004 §4 to §8, D-105).
 *
 * Four independently editable sections. Each section has fixed core questions (the "answered"
 * denominator, Q4), optional fields and conditional follow-ups (counted separately). "I'm not
 * sure" is a real answer (stored as 'unknown'); unanswered is null. Wording is plain and neutral;
 * nothing here triggers a clinical rule.
 *
 * `store` says where an answer is kept: 'profile' = the existing profile record (API contract),
 * 'context' = the isolated prototype health-context store (Q1 B), never sent to the HTTP API.
 * Pure data: no Vue, no browser APIs.
 */

export const YES_NO_UNKNOWN = Object.freeze([
    Object.freeze({ value: 'yes', label: 'Yes' }),
    Object.freeze({ value: 'no', label: 'No' }),
    Object.freeze({ value: 'unknown', label: 'I’m not sure' }),
])

export const CKD_STAGE_OPTIONS = Object.freeze(
    ['G1', 'G2', 'G3a', 'G3b', 'G4', 'G5'].map((v) => Object.freeze({ value: v, label: v }))
        .concat(Object.freeze({ value: 'unknown', label: 'I’m not sure' })),
)

export const SEX_CHOICES = Object.freeze([
    Object.freeze({ value: 'male', label: 'Male' }),
    Object.freeze({ value: 'female', label: 'Female' }),
    Object.freeze({ value: 'prefer_not_to_say', label: 'Prefer not to say' }),
])

/** Provisional UX options only (Q5): not an approved backend enum. */
export const DIALYSIS_TYPE_OPTIONS = Object.freeze([
    Object.freeze({ value: 'haemodialysis', label: 'Haemodialysis' }),
    Object.freeze({ value: 'peritoneal', label: 'Peritoneal dialysis' }),
    Object.freeze({ value: 'unknown', label: 'I’m not sure' }),
])

export const DIABETES_OPTIONS = Object.freeze([
    Object.freeze({ value: 'no', label: 'No' }),
    Object.freeze({ value: 'type1', label: 'Type 1' }),
    Object.freeze({ value: 'type2', label: 'Type 2' }),
    Object.freeze({ value: 'other', label: 'Another type' }),
    Object.freeze({ value: 'unknown', label: 'I’m not sure' }),
])

/**
 * Field definitions. kind: 'number' | 'integer' | 'date' | 'choice' | 'select' | 'text' | 'flag'.
 * `parent` + `when` make a follow-up that shows only when the parent has that answer.
 */
export const HEALTH_FIELDS = Object.freeze({
    age: { label: 'Age', kind: 'integer', store: 'profile', unit: 'years' },
    heightCm: { label: 'Height (cm)', kind: 'number', store: 'profile', unit: 'cm' },
    weightKg: { label: 'Current weight (kg)', kind: 'number', store: 'profile', unit: 'kg',
        hint: 'Use your latest available weight measurement.' },
    weightMeasuredOn: { label: 'When was your weight measured?', viewLabel: 'Weight measured on', kind: 'date', store: 'context' },
    sex: { label: 'Sex', kind: 'select', store: 'profile', options: SEX_CHOICES,
        hint: 'Optional. Not used by the proposed calculation.' },

    ckdStage: { short: 'Stage', label: 'What CKD stage have you been told you have?', viewLabel: 'CKD stage', kind: 'choice', store: 'profile',
        options: CKD_STAGE_OPTIONS,
        hint: 'You may find your CKD stage in your medical report or care plan. If you’re unsure, choose “I’m not sure”.' },
    dialysis: { short: 'Dialysis', label: 'Do you currently receive dialysis?', viewLabel: 'Dialysis', kind: 'choice', store: 'profile', options: YES_NO_UNKNOWN },
    dialysisType: { short: 'Type', label: 'What type of dialysis do you receive?', viewLabel: 'Dialysis type', kind: 'choice', store: 'context',
        options: DIALYSIS_TYPE_OPTIONS, parent: 'dialysis', when: 'yes' },
    transplant: { short: 'Transplant', label: 'Have you had a kidney transplant?', viewLabel: 'Kidney transplant', kind: 'choice', store: 'context', options: YES_NO_UNKNOWN },

    weightLoss: { short: 'Weight loss', label: 'Have you lost weight recently without trying to?', viewLabel: 'Unplanned weight loss', kind: 'choice', store: 'context', options: YES_NO_UNKNOWN },
    previousWeightKg: { label: 'Previous weight (kg)', kind: 'number', store: 'context', unit: 'kg', parent: 'weightLoss', when: 'yes' },
    previousWeightOn: { label: 'When was that weight measured?', viewLabel: 'Previous weight measured on', kind: 'date', store: 'context', parent: 'weightLoss', when: 'yes' },
    previousWeightUnknown: { label: 'I don’t know these details', kind: 'flag', store: 'context', parent: 'weightLoss', when: 'yes' },
    appetiteReduced: { short: 'Eating less', label: 'Have you been eating less than usual or had a reduced appetite?', viewLabel: 'Eating less or reduced appetite', kind: 'choice', store: 'context', options: YES_NO_UNKNOWN },
    swellingOrFluid: { short: 'Swelling', label: 'Have you noticed swelling, or been told you have fluid build-up in your abdomen?', viewLabel: 'Swelling or fluid build-up', kind: 'choice', store: 'context', options: YES_NO_UNKNOWN },
    frailtyTold: { short: 'Frailty or muscle loss', label: 'Has a healthcare professional told you that you have frailty, muscle loss or malnutrition?', viewLabel: 'Told about frailty, muscle loss or malnutrition', kind: 'choice', store: 'context', options: YES_NO_UNKNOWN },
    recentIllness: { short: 'Recently unwell', label: 'Have you recently been unwell, stayed in hospital, or experienced a flare-up of a health condition?', viewLabel: 'Recently unwell or in hospital', kind: 'choice', store: 'context', options: YES_NO_UNKNOWN },

    diabetes: { short: 'Diabetes', label: 'Have you been diagnosed with diabetes?', viewLabel: 'Diabetes', kind: 'choice', store: 'context', options: DIABETES_OPTIONS },
    pregnantOrBreastfeeding: { short: 'Pregnant or breastfeeding', label: 'Are you currently pregnant or breastfeeding?', viewLabel: 'Pregnant or breastfeeding', kind: 'choice', store: 'context', options: YES_NO_UNKNOWN },
    otherConditions: { label: 'Other chronic conditions', kind: 'text', store: 'profile', max: 500, placeholder: 'For example, high blood pressure' },
    activityNote: { label: 'Your usual activity', kind: 'text', store: 'context', max: 200, extra: true,
        placeholder: 'For example, walking most days' },
    weightIntentionNote: { label: 'Any plans or wishes about your weight', kind: 'text', store: 'context', max: 200, extra: true },
})

export const HEALTH_SECTIONS = Object.freeze([
    Object.freeze({
        key: 'measurements', title: 'Your measurements', icon: 'pi-chart-bar',
        core: ['age', 'heightCm', 'weightKg', 'weightMeasuredOn'], optional: ['sex'],
    }),
    Object.freeze({
        key: 'kidney', title: 'Your kidney care', icon: 'pi-heart',
        core: ['ckdStage', 'dialysis', 'transplant'], followUps: ['dialysisType'],
    }),
    Object.freeze({
        key: 'recent', title: 'Recent health changes', icon: 'pi-history',
        intro: 'These help explain your situation. Answering “Yes” does not mean anything is wrong.',
        core: ['weightLoss', 'appetiteReduced', 'swellingOrFluid', 'frailtyTold', 'recentIllness'],
        followUps: ['previousWeightKg', 'previousWeightOn', 'previousWeightUnknown'],
    }),
    Object.freeze({
        key: 'other', title: 'Other health information', icon: 'pi-file',
        core: ['diabetes', 'pregnantOrBreastfeeding'], optional: ['otherConditions', 'activityNote', 'weightIntentionNote'],
    }),
])

export const PROFILE_FIELDS = Object.freeze(['heightCm', 'weightKg', 'age', 'sex', 'ckdStage', 'dialysis', 'otherConditions'])
