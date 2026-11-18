/**
 * Common allergen categories based on Taiwan's Regulation of Food Allergen Labeling (MOHW,
 * official English text; 11 items). A labelling list for prepackaged food, not a clinical
 * classification (D-043). Users can add other items.
 */
export const ALLERGEN_LIST_SOURCE = "Based on Taiwan's food allergen labelling list"

export const ALLERGEN_CATEGORIES = Object.freeze([
    { code: 'crustaceans', label: 'Crustaceans' },
    { code: 'mango', label: 'Mango' },
    { code: 'peanuts', label: 'Peanuts' },
    { code: 'milk', label: 'Milk (cow or goat)' },
    { code: 'eggs', label: 'Eggs' },
    { code: 'tree_nuts', label: 'Tree nuts' },
    { code: 'sesame', label: 'Sesame' },
    { code: 'gluten', label: 'Gluten (wheat, barley, rye)' },
    { code: 'soy', label: 'Soy' },
    { code: 'fish', label: 'Fish' },
    { code: 'sulphites', label: 'Sulphites' },
].map(Object.freeze))

export const ALLERGEN_CODES = Object.freeze(ALLERGEN_CATEGORIES.map((item) => item.code))
