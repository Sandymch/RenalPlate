import { nameConfirmed } from '../../utils/suggestions.js'

const normalize = (text) => String(text ?? '').normalize('NFKD').toLowerCase()
    .replace(/\p{M}/gu, '').replace(/(?<=\p{Script=Han})\s+(?=\p{Script=Han})/gu, '')
// Commas can continue a list under "without". A new positive clause resets that scope.
const clauseSeparator = /[;；。+]|\b(?:but|plus)\b|另(?:加|有|放)|但(?:有|含|加)?|搭配/u
const uncertainty = /\?|\b(?:possibly|maybe|possible|suspected|uncertain|or|may contain|might contain)\b|可能|疑似|不確定|不确定|或/u
const negation = /\b(?:no|without|does not contain|not made with)\b|不含|沒有|没有|未加|不加|無|无/u
const excludedSuffix = /^(?:[\s-]+(?:free\b|shaped\b|shape\b)|\s*(?:形狀|形状|造型))/
const flavourSuffix = /^(?:[\s-]+(?:flavou?r(?:ed|ing)?\b|style\b)|\s*(?:風味|风味|口味|香料))/
const imitationPrefix = /\b(?:mock|imitation|artificial|plant[- ]based|vegan)[\s-]+$|(?:仿製|仿制|仿|純素|纯素|素)$/u

function termPattern(term) {
    const text = normalize(term)
    if (/\p{Script=Han}/u.test(text)) return new RegExp(text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gu')
    const words = text.match(/[a-z0-9]+/g)
    return words?.length ? new RegExp(`\\b${words.map((word) =>
        word.length > 2 && !word.endsWith('s') ? `${word}s?` : word,
    ).join('[^a-z0-9]+')}\\b`, 'gu') : null
}

function matchingTerms(name, rule) {
    const clauses = normalize(name).split(clauseSeparator)
        .filter((clause) => rule.checkIngredients || !uncertainty.test(clause))
        .map((clause) => {
            let eligible = clause.split(negation, 1)[0]
            for (const exclusion of rule.excludeTerms ?? []) {
                const pattern = termPattern(exclusion)
                if (pattern) eligible = eligible.replace(pattern, ' ')
            }
            return eligible
        })
    return rule.terms.filter((term) => {
        const pattern = termPattern(term)
        return pattern && clauses.some((clause) => Array.from(clause.matchAll(pattern)).some((hit) => {
            const after = clause.slice(hit.index + hit[0].length)
            return !excludedSuffix.test(after) && (rule.checkIngredients ||
                (!imitationPrefix.test(clause.slice(0, hit.index)) && !flavourSuffix.test(after)))
        }))
    })
}

/** Only usable rules: approved (or sample in a test build) with a title and a statement. */
const usable = (rule, { allowSamples }) => rule && rule.title && rule.statement && Array.isArray(rule.terms) &&
    (rule.status === 'approved' || (allowSamples && rule.status === 'sample'))

/**
 * @param {Array} items  confirmed food items ({ name }); unconfirmed AI names must not be passed
 * @param {Array} rules
 * @returns {Array} [{ rule, foods: [name], terms: [term] }] in rule order, one per rule
 */
export function matchReminders(items, rules, { allowSamples = false } = {}) {
    const names = items.filter(nameConfirmed)
        .map((it) => String(it.name ?? '').trim()).filter(Boolean)
    const uniqueRules = new Map()
    for (const rule of rules) {
        if (usable(rule, { allowSamples }) && !uniqueRules.has(rule.id)) uniqueRules.set(rule.id, rule)
    }
    return [...uniqueRules.values()].map((rule) => {
        const foods = []
        const seenFoods = new Set()
        const terms = new Set()
        for (const name of names) {
            const hit = matchingTerms(name, rule)
            if (hit.length) {
                const key = normalize(name).replace(/[^\p{L}\p{N}]/gu, '')
                if (!seenFoods.has(key)) foods.push(name)
                seenFoods.add(key)
                hit.forEach((t) => terms.add(t))
            }
        }
        return foods.length ? { rule, foods, terms: [...terms] } : null
    }).filter(Boolean)
}

/** A link only for a verified source with an http(s) URL (DH-SPEC-001 §11.2). */
export const sourceLink = (source) => (source?.verified && /^https?:\/\//.test(source.url ?? '') ? source.url : null)
