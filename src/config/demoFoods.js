/**
 * Demo recognition results (D-055, v0.1 §2). Fixed samples: they never depend on the photo,
 * and the values are obviously fake round numbers. Not nutrition data. Replace with the
 * recognition service and food dataset later.
 */
export const DEMO_LABEL = 'Demo · sample suggestions'

export const DEMO_SCENARIOS = Object.freeze([
    { code: 'normal', label: 'Normal result' },
    { code: 'partial', label: 'Some items need checking' },
    { code: 'empty', label: 'No result' },
    { code: 'error', label: 'Recognition fails' },
])

const SAMPLE_ITEMS = [
    { name: 'Sample dish A', quantity: 1, unit: 'bowl', energyKcal: 300, proteinG: 10 },
    { name: 'Sample dish B', quantity: 100, unit: 'g', energyKcal: 200, proteinG: 20 },
    { name: 'Sample side C', quantity: 1, unit: 'plate', energyKcal: 100, proteinG: null },
]

/** Items for a scenario; `null` means the demo recognition fails. */
export function demoSuggestions(scenario = 'normal') {
    if (scenario === 'error') return null
    if (scenario === 'empty') return []
    return SAMPLE_ITEMS.map((item, index) => ({
        ...item,
        valueSource: 'demo_estimate',
        // the partial scenario asks the user to check two portions; normal asks for one
        needsCheck: (scenario === 'partial' ? index < 2 : index === 2) ? 'portion' : null,
    }))
}
