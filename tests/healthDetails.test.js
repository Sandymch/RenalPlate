import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
    answersFrom, sectionCounts, draftFrom, validateSection, splitPatches, sectionChanged, latestTimestamp, answerText, isVisible,
    sectionSummary,
} from '../src/utils/healthDetails.js'
import { emptyHealthContext, loadHealthContext, saveHealthContext, HEALTH_CONTEXT_KEY } from '../src/prototype/healthContext.js'
import { formatDate } from '../src/utils/format.js'
import { emptyStore } from '../src/api/migrateV1.js'

// fictional persona only
const PROFILE = { heightCm: 165, weightKg: 60, age: 62, sex: null, ckdStage: 'G3b', dialysis: 'no', otherConditions: 'High blood pressure', updatedAt: '2026-11-18T10:00:00.000Z' }
const memory = () => {
    const m = new Map()
    return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), raw: m }
}

test('answers come from profile and prototype context; stage "not sure" is context only', () => {
    const a = answersFrom(PROFILE, { ...emptyHealthContext(), transplant: 'no' })
    assert.equal(a.ckdStage, 'G3b')
    assert.equal(a.transplant, 'no')
    const b = answersFrom({ ...PROFILE, ckdStage: null }, { ...emptyHealthContext(), ckdStageUnknown: true })
    assert.equal(b.ckdStage, 'unknown')
    assert.equal(answersFrom({ ...PROFILE, ckdStage: null }, emptyHealthContext()).ckdStage, null)
})

test('counts: fixed core denominators 4, 3, 5, 2 (Q4); "not sure" counts, unanswered does not', () => {
    const a = answersFrom(PROFILE, { ...emptyHealthContext(), weightMeasuredOn: '2026-11-15' })
    assert.deepEqual(sectionCounts('measurements', a), { answered: 4, total: 4, followUps: null })
    const k = answersFrom({ ...PROFILE, ckdStage: null, dialysis: 'unknown' }, { ...emptyHealthContext(), ckdStageUnknown: true })
    assert.deepEqual(sectionCounts('kidney', k), { answered: 2, total: 3, followUps: null })
    assert.deepEqual(sectionCounts('recent', a), { answered: 0, total: 5, followUps: null })
    assert.deepEqual(sectionCounts('other', a), { answered: 0, total: 2, followUps: null })
})

test('follow-ups are counted separately and only when shown', () => {
    const dial = answersFrom({ ...PROFILE, dialysis: 'yes' }, emptyHealthContext())
    assert.deepEqual(sectionCounts('kidney', dial), { answered: 2, total: 3, followUps: { answered: 0, total: 1 } })
    const loss = answersFrom(PROFILE, { ...emptyHealthContext(), weightLoss: 'yes', previousWeightKg: 64 })
    assert.deepEqual(sectionCounts('recent', loss).followUps, { answered: 1, total: 2 })
    const dontKnow = answersFrom(PROFILE, { ...emptyHealthContext(), weightLoss: 'yes', previousWeightUnknown: true })
    assert.deepEqual(sectionCounts('recent', dontKnow).followUps, { answered: 2, total: 2 })
    assert.equal(isVisible('previousWeightKg', { weightLoss: 'no' }), false)
})

test('validateSection: unanswered allowed, formats checked, future date rejected', () => {
    const today = '2026-11-20'
    const ok = validateSection('measurements', { age: '', heightCm: '165', weightKg: '', weightMeasuredOn: '', sex: '' }, { today })
    assert.deepEqual(ok.errors, {})
    assert.equal(ok.values.age, null)
    const bad = validateSection('measurements', { age: '62.5', heightCm: '165cm', weightKg: '60', weightMeasuredOn: '2026-11-21', sex: '' }, { today })
    assert.deepEqual(Object.keys(bad.errors).sort(), ['age', 'heightCm', 'weightMeasuredOn'])
})

test('hidden follow-ups are cleared on save; "don\'t know" clears the details', () => {
    const today = '2026-11-20'
    const r = validateSection('recent', { weightLoss: 'no', previousWeightKg: '64', previousWeightOn: '2026-09-01', previousWeightUnknown: false }, { today })
    assert.equal(r.values.previousWeightKg, null)
    assert.equal(r.values.previousWeightOn, null)
    const k = validateSection('kidney', { ckdStage: 'G4', dialysis: 'no', dialysisType: 'peritoneal', transplant: '' }, { today })
    assert.equal(k.values.dialysisType, null)
    const d = validateSection('recent', { weightLoss: 'yes', previousWeightKg: 'abc', previousWeightOn: '', previousWeightUnknown: true }, { today })
    assert.deepEqual(d.errors, {})
    assert.equal(d.values.previousWeightKg, null)
    assert.equal(d.values.previousWeightUnknown, true)
})

test('splitPatches: profile fields to the API patch, the rest to the prototype; stage "not sure" never reaches the API', () => {
    const { values } = validateSection('kidney', { ckdStage: 'unknown', dialysis: 'yes', dialysisType: 'haemodialysis', transplant: 'unknown' }, {})
    const { profilePatch, contextPatch } = splitPatches('kidney', values)
    assert.deepEqual(profilePatch, { ckdStage: null, dialysis: 'yes' })
    assert.deepEqual(contextPatch, { ckdStageUnknown: true, transplant: 'unknown', dialysisType: 'haemodialysis' })
    const m = splitPatches('measurements', validateSection('measurements', { age: '62', heightCm: '165', weightKg: '60', weightMeasuredOn: '2026-11-15', sex: '' }, {}).values)
    assert.deepEqual(Object.keys(m.profilePatch).sort(), ['age', 'heightCm', 'sex', 'weightKg'])
    assert.deepEqual(m.contextPatch, { weightMeasuredOn: '2026-11-15' })
})

test('sectionChanged detects real changes only', () => {
    const a = answersFrom(PROFILE, emptyHealthContext())
    const same = validateSection('kidney', draftFrom('kidney', a), {}).values
    assert.equal(sectionChanged('kidney', same, a), false)
    assert.equal(sectionChanged('kidney', { ...same, transplant: 'no' }, a), true)
})

test('prototype store: own key, merges with the latest save, ignores unknown keys, survives bad data', () => {
    const storage = memory()
    assert.deepEqual(loadHealthContext(storage), emptyHealthContext())
    saveHealthContext({ transplant: 'no' }, { storage, now: () => '2026-11-20T01:00:00.000Z' })
    saveHealthContext({ diabetes: 'type2', heightCm: 999 }, { storage, now: () => '2026-11-20T02:00:00.000Z' })
    const saved = loadHealthContext(storage)
    assert.equal(saved.transplant, 'no')
    assert.equal(saved.diabetes, 'type2')
    assert.equal('heightCm' in saved, false)
    assert.equal(saved.updatedAt, '2026-11-20T02:00:00.000Z')
    assert.deepEqual([...storage.raw.keys()], [HEALTH_CONTEXT_KEY])
    storage.setItem(HEALTH_CONTEXT_KEY, '{not json')
    assert.deepEqual(loadHealthContext(storage), emptyHealthContext())
})

test('isolation: the API store has no health-context fields', () => {
    const store = emptyStore()
    for (const k of ['transplant', 'weightMeasuredOn', 'diabetes', 'ckdStageUnknown']) {
        assert.equal(k in store.profile, false)
    }
})

test('Last updated: latest real save, never invented', () => {
    assert.equal(latestTimestamp(null, null), null)
    assert.equal(latestTimestamp('2026-11-18T10:00:00.000Z', null), '2026-11-18T10:00:00.000Z')
    assert.equal(latestTimestamp('2026-11-18T10:00:00.000Z', '2026-11-20T01:00:00.000Z'), '2026-11-20T01:00:00.000Z')
    assert.equal(latestTimestamp('garbage', undefined), null)
})

test('answerText: labels, units, unanswered is null', () => {
    assert.equal(answerText('transplant', 'unknown'), 'I’m not sure')
    assert.equal(answerText('weightKg', 60), '60 kg')
    assert.equal(answerText('age', 62), '62')
    assert.equal(answerText('diabetes', null), null)
    assert.equal(answerText('dialysisType', 'peritoneal'), 'Peritoneal dialysis')
})

test('sectionSummary: compact view text, answers only (DH-NG-006)', () => {
    const empty = answersFrom(null, emptyHealthContext())
    for (const key of ['measurements', 'kidney', 'recent', 'other']) assert.equal(sectionSummary(key, empty), null)
    const a = answersFrom(PROFILE, { ...emptyHealthContext(), weightMeasuredOn: '2026-11-15', transplant: 'unknown' })
    assert.equal(sectionSummary('measurements', a), `62 years · 165 cm · 60 kg (measured ${formatDate(a.weightMeasuredOn)})`)
    assert.equal(sectionSummary('kidney', a), 'Stage: G3b · Dialysis: No · Transplant: I’m not sure')
    // a hidden follow-up never appears; a visible one follows its parent
    const d = { ...a, dialysis: 'yes', dialysisType: 'peritoneal' }
    assert.match(sectionSummary('kidney', d), /Dialysis: Yes · Type: Peritoneal dialysis/)
    assert.doesNotMatch(sectionSummary('kidney', { ...d, dialysis: 'no' }), /Type:/)
    assert.match(sectionSummary('other', a), /Other conditions: High blood pressure/)
})
