export function emptyDietaryNeeds() {
    return {
        allergies: { status: 'unanswered', items: [] },
        avoidFoods: [],
        restrictions: [],
        updatedAt: null,
    }
}

export function readMockDietaryNeeds(saved) {
    if (!saved) return emptyDietaryNeeds()
    // Old saves used the same status for explicit uncertainty and an untouched form.
    // Neither a document timestamp nor its contents can distinguish those cases.
    if (saved.allergies?.status === 'unknown' && saved.version === undefined) {
        return { ...saved, allergies: { status: 'unanswered', items: [] } }
    }
    return saved
}
