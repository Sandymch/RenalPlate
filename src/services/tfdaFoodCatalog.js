import catalog from '../../backend/data/tfda_first_batch.json' with { type: 'json' }
import { FOOD_UNITS } from '../config/foodUnits.js'

export const normalizeFoodName = (name) => name.normalize('NFKC').toLowerCase().replace(/[\p{P}\p{Z}\s]/gu, '')
export const tfdaVersion = catalog.source.version

const legacyLabels = new Map(catalog.items.filter((item) => item.representativeId).map((item) => [item.id, item.label]))
const searchable = catalog.items
    .filter((item) => item.approved && !item.representativeId && !item.metadataConflict &&
        !Object.values(item.nutritionStatus).includes('conflict'))
    .map((item) => {
        const relatedNames = (item.relatedSources ?? []).flatMap(({ id, name }) => [name, legacyLabels.get(id)].filter(Boolean))
        return {
            item,
            names: [item.name, item.label, ...item.aliases].map(normalizeFoodName),
            suggestions: [...item.searchAliases, ...relatedNames].map(normalizeFoodName),
        }
    })

function preparationMatches(item, name) {
    const preparation = name.normalize('NFKC').replace(/未(?:烹)?煮|\buncooked\b/giu, '')
    const cooked = /炒|煮|燙|蒸|烤|煎|炸|滷|醃|\b(?:cooked|boiled|blanched|steamed|roasted|fried|grilled|pickled|braised|baked|sautéed|sauteed|stir[- ]?fry)\b/iu
    if (item.preparation === 'raw') return !cooked.test(preparation) && !/熟/u.test(preparation)
    if (item.preparation === 'fruit') {
        return !cooked.test(preparation) && !/汁|乾|果醬|罐頭|\b(?:juice|dried|jam|canned|smoothie)\b/iu.test(name)
    }
    return true
}

export function matchTfdaFood(name) {
    const query = normalizeFoodName(name)
    if (!query) return { exact: null, candidates: [] }
    const eligible = searchable.filter(({ item }) => preparationMatches(item, name))
    const named = eligible.filter(({ names, suggestions }) => names.includes(query) || suggestions.includes(query))
    if (named.length === 1 && named[0].names.includes(query)) {
        const { item } = named[0]
        const needsPreparationConfirmation = item.preparation === 'raw' && !/生|未煮|\braw\b/iu.test(name)
        if (!item.requiresMatchConfirmation && !needsPreparationConfirmation) {
            return { exact: item, candidates: [] }
        }
    }
    const matches = named.length ? named : eligible.filter(({ names, suggestions }) => [...names, ...suggestions].some(
        (candidate) => candidate.includes(query) || query.includes(candidate),
    ))
    return { exact: null, candidates: matches.map(({ item }) => item) }
}

export function tfdaUnitOptions(item, food) {
    if (!food) return FOOD_UNITS
    const units = FOOD_UNITS.filter(({ code }) => code === 'g' || Object.hasOwn(food.portions ?? {}, code))
        .map((unit) => ({ ...unit, label: food.portions?.[unit.code]?.label ?? unit.label }))
    const existing = FOOD_UNITS.find(({ code }) => code === item.unit)
    if (existing && !units.some(({ code }) => code === existing.code)) {
        units.push({ ...existing, label: `${existing.label} (manual values)` })
    }
    return units
}
