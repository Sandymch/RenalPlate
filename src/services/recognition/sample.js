/**
 * A real Qwen test result, saved by the teammate (repo `backend/samples/noodles-recognition.json`,
 * commit 58d2a29, 2026-11-21). Used before the live recognition API is connected (team scope
 * v0.2 §8 item 7; DH-SPEC-002 §2.4). It is a saved result from a different photo, so the app
 * must always label it as a sample, never as recognition of the user's photo.
 */
export const SAMPLE_SOURCE = Object.freeze({
    label: 'Sample result · not live recognition',
    note: 'This is a saved test result from the RenalPlate recognition model. It was not made from your photo.',
})

export const SAMPLE_RESULT = Object.freeze({
    items: Object.freeze([
        Object.freeze({
            name: 'fried noodles with vegetables and meat',
            foodCandidates: Object.freeze(['chow fun', 'soba noodles with stir-fry']),
            portionDescription: 'A mound of cooked, stir-fried noodles mixed with sliced meat, chopped carrots, green onions, and dark mushrooms, served on a floral-patterned plate.',
            estimatedGrams: Object.freeze({ min: 150, max: 250 }),
            portionUncertainty: 'The plate size and noodle thickness vary, and the dish is not weighed or measured, so the weight is estimated based on typical serving sizes for similar dishes.',
            uncertainIngredients: Object.freeze([]),
            photoIndex: 0,
        }),
    ]),
})
