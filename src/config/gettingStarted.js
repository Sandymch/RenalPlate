/**
 * Getting Started guide (DH-ACC-002 §5, D-111). Copy as written in the handoff.
 * Each setup step links to the existing My Nutrition tab; the guide has no forms of its own.
 */
export const GUIDE = Object.freeze([
    Object.freeze({
        key: 'intro',
        icon: 'pi-list',
        title: 'Your food, your pace.',
        body: [
            'Keep track of what you eat and build a clearer picture of your daily protein and energy.',
            'RenalPlate helps you understand what you’ve recorded. It doesn’t judge what you eat.',
        ],
    }),
    Object.freeze({
        key: 'health',
        icon: 'pi-user',
        title: 'Start with what you know.',
        body: [
            'A few details about your health can help us understand which nutrition references may be relevant to you.',
            'Not sure about something? You can update your information later.',
        ],
        action: 'Add health details',
        tab: 'health',
    }),
    Object.freeze({
        key: 'dietary',
        icon: 'pi-heart',
        title: 'Your food needs matter.',
        body: [
            'Tell us about food allergies, foods you’d like to avoid and dietary guidance you’ve received from your care team.',
        ],
        action: 'Add dietary needs',
        tab: 'dietary',
    }),
    Object.freeze({
        key: 'goals',
        icon: 'pi-bullseye',
        title: 'Choose your starting point.',
        body: [
            'You can review a calculated reference, enter guidance from your care team or set your own nutrition goal.',
            'Nothing becomes your current goal unless you review and confirm it.',
        ],
        action: 'Explore goal plans',
        tab: 'plans',
    }),
])

export const GUIDE_KEYS = Object.freeze(GUIDE.map((s) => s.key))
export const guideStep = (key) => GUIDE.find((s) => s.key === key) ?? GUIDE[0]
export const nextGuideStep = (key) => GUIDE[GUIDE_KEYS.indexOf(key) + 1]?.key ?? null
