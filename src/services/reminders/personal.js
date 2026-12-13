import catalog from '../../../backend/data/tfda_first_batch.json' with { type: 'json' }
import { foodWordKey } from './foodWords.js'
import { nameConfirmed } from '../../utils/suggestions.js'

// Dietary Needs codes come from allergenCategories.js. Explore uses two different keys.
// Only synonyms go in a group. A specific avoid entry (e.g. almond) must not
// expand to all members of its allergen category.
const categories = {
    eggs: [['egg', 'eggs', '蛋', '雞蛋', '鸡蛋'], ['egg fried rice', '蛋炒飯', '蛋炒饭'], ['茶葉蛋', '茶叶蛋', 'tea egg'], ['水煮蛋', 'boiled egg'], ['煎蛋', 'fried egg'], ['炒蛋', 'scrambled egg']],
    peanuts: [['peanut', 'peanuts', 'groundnut', 'groundnuts', '花生', '落花生'], ['peanut butter', '花生醬', '花生酱']],
    soy: [['soy', 'soya', 'soybean', 'soybeans', '大豆', '黃豆', '黄豆'], ['soy milk', '豆漿', '豆浆'], ['soy sauce', '醬油', '酱油']],
    milk: [['milk', '牛奶', '鮮奶', '鲜奶'], ['goat milk', '羊奶']],
    mango: [['mango', 'mangoes', '芒果']],
    sesame: [['sesame', '芝麻'], ['black sesame', '黑芝麻'], ['white sesame', '白芝麻']],
    fish: [['fish', '魚', '鱼'], ['salmon', '鮭魚', '鲑鱼'], ['tuna', '鮪魚', '金枪鱼']],
    crustaceans: [['crustacean', 'crustaceans'], ['shrimp', 'shrimps', 'prawn', 'prawns', '蝦', '虾'], ['crab', 'crabs', '螃蟹']],
    tree_nuts: [['tree nuts', 'tree nut'], ['almond', 'almonds', '扁桃仁'], ['walnut', 'walnuts', '核桃'], ['cashew', 'cashews', '腰果'], ['pistachio', 'pistachios', '開心果']],
    gluten: [['gluten', '麩質', '麸质'], ['wheat', '小麥', '小麦'], ['barley', '大麥', '大麦'], ['rye', '黑麥', '黑麦']],
    sulphites: [['sulphites', 'sulfites', 'sulphite', 'sulfite', '亞硫酸鹽', '亚硫酸盐']],
}
const synonyms = new Map()
for (const group of Object.values(categories).flat()) {
    for (const name of group) synonyms.set(foodWordKey(name), group)
}
const normalize = (text) => foodWordKey(String(text ?? '').normalize('NFKC').toLowerCase())
    .replace(/[\s‐‑–—-]+/gu, ' ').trim()

// Only unambiguous full names on approved records. Search suggestions,
// representative selections and partial catalogue hits are not identities.
const names = new Map()
for (const food of catalog.items) {
    if (!food.approved || food.metadataConflict || food.representativeId) continue
    const group = [...new Set([food.name, food.label, ...(food.aliases ?? [])].map(normalize))]
    for (const name of group) names.set(name, names.has(name) ? null : group)
}

// Match positive, whole food terms only. Chinese compounds need their own entry
// or an explicit separator. In particular 蛋糕 is not evidence of 蛋.
function clauses(name) {
    const text = normalize(name)
    if (!text || /[?]|\b(?:maybe|possibly|or)\b|可能|疑似/.test(text)) return []
    return text.split(/[;。+]|\b(?:but|plus)\b/u)
        .map((part) => part.split(/\b(?:no|without|not|may contain|might contain|imitation|mock|artificial)\b|不含|不加|沒有|没有|無|无|可能|仿/u, 1)[0])
        .flatMap((part) => part.split(/[,、/()]+|含有|加入|加了/u))
        .map((part) => part.trim()).filter(Boolean)
}

function contains(part, term) {
    if (part === term) return true
    if (/[^\p{Script=Latin}0-9 ]/u.test(term)) return false
    const text = ' ' + part + ' '
    const index = text.indexOf(' ' + term + ' ')
    if (index < 0) return false
    const after = text.slice(index + term.length + 2)
    if (/^(?:free|flavou?r(?:ed|ing)?|style|substitute|replacement|shaped)\b/.test(after)) return false
    const before = text.slice(0, index)
    if (term === 'egg' && /^plant\b/.test(after)) return false
    if (term === 'milk' && /\b(?:soy|soya|almond|oat|rice|coconut|cashew|plant|plant based|hemp|pea|nut|macadamia|non dairy)$/.test(before)) return false
    return !/\b(?:vegan|plant based)$/.test(before)
}

function evidence(item) {
    const name = String(item.name ?? '').trim()
    const pending = !nameConfirmed(item)
    const source = item.explore
    const unchanged = source && source.changes === 'no' && name === source.title && !pending
    const ingredients = unchanged ? source.ingredients ?? [] : []
    const declarations = unchanged ? source.allergens ?? [] : []
    const parts = [name, ...ingredients].flatMap((value) =>
        (names.get(normalize(value)) ?? [value]).flatMap(clauses))
    return {
        name, pending, parts: [...new Set(parts.flatMap((part) => synonyms.get(part) ?? [part]))],
        declared: declarations.map((code) => code === 'egg' ? 'eggs' : code === 'tree-nuts' ? 'tree_nuts' : code),
    }
}

function matches(entries, foods) {
    const hits = new Map()
    for (const entry of entries) {
        const label = entry?.label?.trim()
        if (!label) continue
        const term = normalize(label)
        const category = Object.hasOwn(categories, entry.code) ? entry.code : null
        const aliases = synonyms.get(term)
        const terms = category ? categories[category].flat() : aliases ?? [term]
        for (const food of foods) {
            const declared = food.declared.some((code) => category
                ? category === code
                : aliases && categories[code]?.[0] === aliases)
            if (!declared && !terms.some((word) => food.parts.some((part) => contains(part, word)))) continue
            const key = JSON.stringify([category ? categories[category][0][0] : aliases?.[0] ?? term, normalize(food.name)])
            if (!hits.has(key) || (hits.get(key).pending && !food.pending)) hits.set(key, { key, label, name: food.name, pending: food.pending })
        }
    }
    return [...hits.values()]
}

export function personalReminders(items, needs) {
    const foods = items.map(evidence).filter((food) => food.name)
    const allergies = needs?.allergies
    return {
        allergies: matches(allergies?.status === 'specified' ? allergies.items ?? [] : [], foods),
        avoid: matches(needs?.avoidFoods ?? [], foods),
    }
}
