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

const rawMarker = /(?:^|[\s(（,，])生|未(?:煮熟|(?:烹)?煮)|\b(?:raw|uncooked)\b/iu
const uncookedMarker = /未(?:煮熟|(?:烹)?煮)|\buncooked\b/giu
const cookedMarker = /熟|炒|煮|燙|蒸|烤|煎|炸|滷|醃|\b(?:cooked|boiled|blanched|steamed|roasted|fried|grilled|pickled|braised|baked|sautéed|sauteed|stir[- ]?fry)\b/iu

function catalogPreparation(item) {
    if (item.preparation === 'raw' || item.preparation === 'cooked') return item.preparation
    const sample = item.description?.match(/^樣品狀態\s*[:：]\s*([^;；]*)/u)?.[1] ?? ''
    if (/^生(?:$|[,，(（])/u.test(sample)) return 'raw'
    if (/(?:^|[,，])\s*熟(?:$|[,，(（])|水煮|薰烤|烘烤過/u.test(sample)) return 'cooked'
    return null
}

function preparationMatches(item, name, requested) {
    if (requested && catalogPreparation(item) !== requested) return false
    return item.preparation !== 'fruit' ||
        !/汁|乾|果醬|罐頭|\b(?:juice|dried|jam|canned|smoothie)\b/iu.test(name)
}

export function matchTfdaFood(name) {
    name = name.normalize('NFKC').trim()
    const query = normalizeFoodName(name)
    if (!query) return { exact: null, candidates: [] }
    const raw = rawMarker.test(name)
    const cooked = cookedMarker.test(name.replace(uncookedMarker, ''))
    if (raw && cooked) return { exact: null, candidates: [] }
    const requested = raw ? 'raw' : cooked ? 'cooked' : null
    const eligible = searchable.filter(({ item }) => preparationMatches(item, name, requested))
    const named = eligible.filter(({ names, suggestions }) => names.includes(query) || suggestions.includes(query))
    if (named.length === 1 && named[0].names.includes(query)) {
        const { item } = named[0]
        const needsPreparationConfirmation = catalogPreparation(item) === 'raw' && requested !== 'raw'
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
