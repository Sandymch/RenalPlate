// In-memory storage with the localStorage interface, plus deterministic clock and IDs.
export function memoryStorage(initial = {}) {
    const data = new Map(Object.entries(initial))
    return {
        getItem: (k) => (data.has(k) ? data.get(k) : null),
        setItem: (k, v) => data.set(k, String(v)),
        removeItem: (k) => data.delete(k),
        raw: data,
    }
}

export function sequenceIds(prefix = 'id') {
    let n = 0
    return () => `${prefix}-${++n}`
}

export const fixedNow = (iso = '2026-11-18T10:00:00.000Z') => () => new Date(iso)

// Real v1 shape produced by the current NutritionGoalsView (@ 8ace667), fictional values.
export const V1_SAMPLE = {
    profile: { height: 159, weight: 60, age: 62, stage: 'G3b', dialysis: 'no', conditions: 'Hypertension (fictional)' },
    careTeam: { energy: 1800, protein: 45, note: 'Fictional demo note.' },
    history: [
        {
            id: 'goal-2', effectiveAt: '2026-11-18T06:00:00.000Z',
            energy: { value: 1800, source: 'care-team' }, protein: { value: 48, source: 'reference' },
            profile: { height: 159, weight: 60, age: 62, stage: 'G3b', dialysis: 'no', conditions: '' },
            careTeamRecommendation: { energy: 1800, protein: 45, note: 'Fictional demo note.' },
            reference: { energy: [1500, 2100], protein: 48 },
        },
        {
            id: 'goal-1', effectiveAt: '2026-11-17T06:00:00.000Z',
            energy: { value: 1700, source: 'care-team' }, protein: { value: 45, source: 'care-team' },
            profile: { height: 159, weight: 60, age: 62, stage: 'G3b', dialysis: 'no', conditions: '' },
            careTeamRecommendation: { energy: 1700, protein: 45, note: null },
            reference: null,
        },
    ],
}

// Real v1 data exported from Lenina's browser on 2026-11-18 (fictional test values; empty profile,
// two care-team goals, undated care team record with an accidental note).
export const V1_REAL_2026_11_18 = {"profile": {"height": null, "weight": null, "age": null, "stage": "", "dialysis": "", "conditions": ""}, "careTeam": {"energy": 1539, "protein": 30, "note": "ˇˇˇˇ"}, "history": [{"id": "939a77e9-0b5a-49e4-8d56-05bf5ca2fa9d", "effectiveAt": "2026-11-18T06:02:02.114Z", "energy": {"value": 1539, "source": "care-team"}, "protein": {"value": 30, "source": "care-team"}, "profile": {"height": null, "weight": null, "age": null, "stage": "", "dialysis": "", "conditions": ""}, "careTeamRecommendation": {"energy": 1539, "protein": 30, "note": "ˇˇˇˇ"}, "reference": null}, {"id": "821faff3-ace6-4b8c-a2c4-fd40589a6081", "effectiveAt": "2026-11-18T06:00:17.379Z", "energy": {"value": 1500, "source": "care-team"}, "protein": {"value": 30, "source": "care-team"}, "profile": {"height": null, "weight": null, "age": null, "stage": "", "dialysis": "", "conditions": ""}, "careTeamRecommendation": {"energy": 1500, "protein": 30, "note": "ˇˇˇˇ"}, "reference": null}]}
