/**
 * Sample Explore Food items for layout and testing only (DH-REC-001 §14.4, D-134).
 *
 * Every item is invented: the dishes, quantities, products, brands, retailer and all numbers
 * are illustrative, not verified food data, and must never be published. Status `sample` keeps
 * them out of the public listing; they appear, labelled Sample, only in the local prototype and
 * the demo. No CKD or suitability claim is made anywhere. The extra nutrients and allergen lists
 * (UX-REC-TAGS-001) are fictional too and cover the display cases: several tags, a declared 0,
 * missing potassium and phosphorus, and "Allergens not listed". Pure data.
 */
const SAMPLE = { status: 'sample', publishApproved: false, nutritionSource: null, source: null, review: null, lastVerified: null, version: 'sample-1' }
const NO_EXTRA = { sodiumMg: null, potassiumMg: null, phosphorusMg: null }

export const SAMPLE_ITEMS = Object.freeze([
    {
        ...SAMPLE, id: 'sample-recipe-tomato-egg', type: 'recipe', category: 'main',
        title: 'Tomato and egg stir-fry with rice', servingDescription: '1 plate (1 of 2 servings)',
        proteinG: 14, energyKcal: 420, nutrients: { ...NO_EXTRA, sodiumMg: 520, carbohydratesG: 62, totalSugarsG: 6, saturatedFatG: 3 }, allergens: ['egg'],
        ingredients: [
            { name: 'Eggs', quantity: '2', unit: 'large' },
            { name: 'Tomatoes', quantity: '2', unit: 'medium' },
            { name: 'Cooked white rice', quantity: '300', unit: 'g' },
            { name: 'Cooking oil', quantity: '1', unit: 'tbsp' },
            { name: 'Sugar', quantity: '1', unit: 'tsp' },
            { name: 'Salt', quantity: '1', unit: 'pinch' },
            { name: 'Spring onion', quantity: '1', unit: 'stalk' },
        ],
        recipe: {
            servingsProduced: 2, cookingMethod: 'Stir-fry', attribution: null,
            steps: ['Beat the eggs and cut the tomatoes into wedges.', 'Scramble the eggs in half the oil until just set, then set aside.',
                'Cook the tomatoes in the rest of the oil until soft, add the sugar and salt, then return the eggs.', 'Top with spring onion and serve with the rice.'],
        },
    },
    {
        ...SAMPLE, id: 'sample-recipe-vegetable-congee', type: 'recipe', category: 'light',
        title: 'Vegetable congee', servingDescription: '1 bowl (1 of 3 servings)',
        proteinG: 6, energyKcal: 220, nutrients: { ...NO_EXTRA, sodiumMg: 380, carbohydratesG: 44 }, allergens: null,
        ingredients: [
            { name: 'White rice (uncooked)', quantity: '150', unit: 'g' },
            { name: 'Water', quantity: '1.5', unit: 'L' },
            { name: 'Carrot', quantity: '1', unit: 'small' },
            { name: 'Cabbage', quantity: '100', unit: 'g' },
            { name: 'Ginger', quantity: '2', unit: 'slices' },
            { name: 'Soy sauce', quantity: '1', unit: 'tsp', note: 'Amount varies by brand and taste.' },
        ],
        recipe: {
            servingsProduced: 3, cookingMethod: 'Simmer', attribution: null,
            steps: ['Rinse the rice and bring it to the boil with the water and ginger.', 'Simmer for about 40 minutes, stirring now and then.',
                'Add the chopped carrot and cabbage and cook for 10 more minutes.', 'Season with the soy sauce before serving.'],
        },
    },
    {
        ...SAMPLE, id: 'sample-recipe-sweet-potato', type: 'recipe', category: 'snack',
        title: 'Steamed sweet potato', servingDescription: '1 piece, about 150 g',
        proteinG: 2, energyKcal: 130, nutrients: { ...NO_EXTRA, carbohydratesG: 30, totalSugarsG: 9, saturatedFatG: 0 }, allergens: null,
        ingredients: [{ name: 'Sweet potato', quantity: '150', unit: 'g' }],
        recipe: { servingsProduced: 1, cookingMethod: 'Steam', attribution: null, steps: ['Wash the sweet potato.', 'Steam for 25 to 30 minutes until soft.'] },
    },
    {
        ...SAMPLE, id: 'sample-snack-seaweed-crackers', type: 'packaged-snack', category: 'snack',
        title: 'Seaweed rice crackers', originalName: '範例海苔米果', servingDescription: '1 serving, 30 g (half a package)',
        proteinG: 1.5, energyKcal: 120, nutrients: { ...NO_EXTRA, sodiumMg: 180, carbohydratesG: 22, totalSugarsG: 3, saturatedFatG: 1.5 }, allergens: ['soy'],
        ingredients: [{ name: 'Rice' }, { name: 'Vegetable oil' }, { name: 'Seaweed' }, { name: 'Sugar' }, { name: 'Salt' }, { name: 'Soy sauce powder' }],
        snack: {
            brand: 'Sample Snacks Co.', productName: 'Seaweed rice crackers 60 g', packageSize: '60 g', servingsPerPackage: 2,
            perPackage: { proteinG: 3, energyKcal: 240 }, ingredientsLabel: 'Rice, vegetable oil, seaweed, sugar, salt, soy sauce powder.',
            allergenLabel: 'Contains soy.', retailer: 'Sample convenience store', market: 'Taiwan', retailerCheckedDate: null, availabilityStatus: 'unknown', productVersion: 'sample',
        },
    },
    {
        ...SAMPLE, id: 'sample-snack-tea-egg', type: 'packaged-snack', category: 'snack',
        title: 'Tea egg', originalName: '範例茶葉蛋', servingDescription: '1 egg',
        proteinG: 7, energyKcal: 80, nutrients: { ...NO_EXTRA, sodiumMg: 290, saturatedFatG: 1.6 }, allergens: ['egg', 'soy'],
        ingredients: [{ name: 'Egg' }, { name: 'Black tea' }, { name: 'Soy sauce' }, { name: 'Star anise' }, { name: 'Salt' }],
        snack: {
            brand: 'Sample Snacks Co.', productName: 'Tea egg, single', packageSize: '1 egg', servingsPerPackage: 1,
            perPackage: null, ingredientsLabel: 'Egg, black tea, soy sauce, star anise, salt.',
            allergenLabel: 'Contains egg and soy.', retailer: 'Sample convenience store', market: 'Taiwan', retailerCheckedDate: null, availabilityStatus: 'unknown', productVersion: 'sample',
        },
    },
    {
        ...SAMPLE, id: 'sample-snack-soy-milk', type: 'packaged-snack', category: 'light',
        title: 'Sesame soy milk', originalName: '範例芝麻豆漿', servingDescription: '1 serving, 200 ml (half a bottle)',
        proteinG: 6, energyKcal: 110, nutrients: { ...NO_EXTRA, carbohydratesG: 12, totalSugarsG: 9, addedSugarsG: 7 }, allergens: ['soy', 'sesame'],
        ingredients: [{ name: 'Water' }, { name: 'Soybeans' }, { name: 'Sugar' }, { name: 'Black sesame' }],
        snack: {
            brand: 'Sample Snacks Co.', productName: 'Sesame soy milk 400 ml', packageSize: '400 ml', servingsPerPackage: 2,
            perPackage: { proteinG: 12, energyKcal: 220 }, ingredientsLabel: 'Water, soybeans, sugar, black sesame.',
            allergenLabel: 'Contains soy and sesame.', retailer: 'Sample convenience store', market: 'Taiwan', retailerCheckedDate: null, availabilityStatus: 'unknown', productVersion: 'sample',
        },
    },
])
