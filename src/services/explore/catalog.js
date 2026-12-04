/**
 * Explore Food content model and publication gate (DH-REC-001 §7, §8, §9, §14; D-134).
 *
 * This is a front-end content schema proposal, not a backend model. Recipes and packaged snacks
 * share the fields below; `recipe` and `snack` hold the type-specific details.
 *
 *   { id, type: 'recipe' | 'packaged-snack', status, title, originalName?, category: 'main' | 'light' | 'snack',
 *     servingDescription, proteinG, energyKcal,
 *     nutrients: { sodiumMg, potassiumMg, phosphorusMg, carbohydratesG?, totalSugarsG?, addedSugarsG?, saturatedFatG?, transFatG? }
 *       (per serving; null or absent = not available, 0 = a declared zero),
 *     allergens: [ALLERGEN key] | null (null = not listed; filled from the label or by a reviewer, never derived from ingredients),
 *     ingredients: [{ name, quantity?, unit?, note? }], ingredientNote?,
 *     healthConsiderations?: [{ topic, statement, source: { label, url }, status, review }] (UX-REC-TAGS-001 P1; shown only when published),
 *     nutritionSource: { label, url, method? }, source: { label, url }, version, lastVerified (YYYY-MM-DD),
 *     review: { reviewer, scope, date, limitations? } | null, publishApproved: boolean,
 *     recipe?: { servingsProduced, steps: [], cookingMethod?, attribution, reusePermission?, origin?: 'team-authored' | 'adapted-from' },
 *     snack?: { brand, productName, barcode?, packageSize, servingsPerPackage, perPackage: { proteinG, energyKcal } | null,
 *               ingredientsLabel, allergenLabel, retailer, market?, retailerCheckedDate, availabilityStatus: 'verified' | 'historical' | 'unknown',
 *               productVersion } }
 *
 * Status: draft, pending-review, approved, published, needs-reverification, withdrawn (content states,
 * never medical ones), plus `sample` for labelled test fixtures. Only `published` items with
 * `publishApproved` and every required field verified are public (REC-D4). Passing these checks is
 * schema validation only; it is not content or clinical review (§7.1, §14.2). Pure: no Vue.
 */

export const EXPLORE_STATUSES = Object.freeze(['draft', 'pending-review', 'approved', 'published', 'needs-reverification', 'withdrawn', 'sample'])
export const EXPLORE_TYPES = Object.freeze(['recipe', 'packaged-snack'])
export const EXPLORE_CATEGORIES = Object.freeze({ main: 'Main meals', light: 'Light meals', snack: 'Snacks' })

// Allergen categories for structured declarations (UX-REC-TAGS-001; D-140). Proposed from Taiwan
// FDA's mandatory allergen labelling categories so package labels map directly; PENDING the
// teammate's confirmation. Keys are stored; labels are shown.
export const ALLERGENS = Object.freeze({
    crustaceans: 'Crustaceans', mango: 'Mango', peanuts: 'Peanuts', milk: 'Milk', egg: 'Egg',
    'tree-nuts': 'Tree nuts', sesame: 'Sesame', gluten: 'Gluten-containing cereals', soy: 'Soy',
    fish: 'Fish', sulphites: 'Sulphites',
})

const isAmount = (n) => typeof n === 'number' && Number.isFinite(n) && n >= 0
const isText = (s) => typeof s === 'string' && s.trim() !== ''
const isUrl = (u) => typeof u === 'string' && /^https?:\/\/\S+$/.test(u)
const isDate = (d) => typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d)
const isLink = (s) => Boolean(s) && isText(s.label) && isUrl(s.url)

/** The fields every listed item needs, whatever its status (so the screens never show half an item). */
export function structuralProblems(item) {
    const problems = []
    if (!item || !isText(item.id)) return ['id']
    if (!EXPLORE_TYPES.includes(item.type)) problems.push('type')
    if (!isText(item.title)) problems.push('title')
    if (!(item.category in EXPLORE_CATEGORIES)) problems.push('category')
    if (!isText(item.servingDescription)) problems.push('servingDescription')
    if (!isAmount(item.proteinG)) problems.push('proteinG')
    if (!isAmount(item.energyKcal)) problems.push('energyKcal')
    if (!Array.isArray(item.ingredients) || !item.ingredients.length || !item.ingredients.every((i) => isText(i?.name))) problems.push('ingredients')
    if (item.allergens != null && !(Array.isArray(item.allergens) && item.allergens.every((a) => a in ALLERGENS))) problems.push('allergens')
    if (item.type === 'recipe' && !(item.recipe && Array.isArray(item.recipe.steps) && item.recipe.steps.length)) problems.push('recipe')
    if (item.type === 'packaged-snack' && !(item.snack && isText(item.snack.brand) && isText(item.snack.productName)
        && isText(item.snack.packageSize) && isAmount(item.snack.servingsPerPackage) && item.snack.servingsPerPackage > 0)) problems.push('snack')
    return problems
}

/** Everything a public item needs on top: traceable sources, real dates, review and explicit approval. */
export function publicationProblems(item) {
    const problems = structuralProblems(item)
    if (item?.status !== 'published') problems.push('status')
    if (item?.publishApproved !== true) problems.push('publishApproved')
    if (!isLink(item?.nutritionSource)) problems.push('nutritionSource')
    // a recipe the team wrote itself has no outside page: a named source without a link is enough (D-143)
    const ownRecipe = item?.type === 'recipe' && item?.recipe?.origin === 'team-authored' && isText(item?.source?.label) && item?.source?.url == null
    if (!isLink(item?.source) && !ownRecipe) problems.push('source')
    if (!isText(item?.version)) problems.push('version')
    if (!isDate(item?.lastVerified)) problems.push('lastVerified')
    if (!(item?.review && isText(item.review.reviewer) && isText(item.review.scope) && isDate(item.review.date))) problems.push('review')
    if (item?.type === 'recipe' && !isText(item?.recipe?.attribution)) problems.push('recipe.attribution')
    if (item?.type === 'packaged-snack' && !isDate(item?.snack?.retailerCheckedDate)) problems.push('snack.retailerCheckedDate')
    return problems
}

export const isPublishable = (item) => publicationProblems(item).length === 0

/**
 * Items people may see. Published and complete always; labelled samples only where the build
 * allows them (local prototype and demo, D-134). Everything else (draft, pending review,
 * withdrawn, needs re-verification, incomplete) stays out.
 */
export function visibleItems(items, { allowSamples = false } = {}) {
    return (Array.isArray(items) ? items : []).filter((item) =>
        isPublishable(item) || (allowSamples && item?.status === 'sample' && structuralProblems(item).length === 0))
}

export const isSample = (item) => item?.status === 'sample'

/**
 * Health Considerations (UX-REC-TAGS-001 P1): general education per topic. Only entries that are
 * published, reviewed and sourced are shown; none exist yet, so nothing appears. Pure.
 */
export const HEALTH_TOPICS = Object.freeze({ 'blood-sugar': 'Blood sugar', 'blood-pressure': 'Blood pressure', cholesterol: 'Cholesterol', kidney: 'Kidney nutrition' })
export const visibleHealthConsiderations = (item) => (Array.isArray(item?.healthConsiderations) ? item.healthConsiderations : [])
    .filter((h) => h && h.topic in HEALTH_TOPICS && h.status === 'published' && isText(h.statement) && isLink(h.source)
        && h.review && isText(h.review.reviewer) && isDate(h.review.date))
