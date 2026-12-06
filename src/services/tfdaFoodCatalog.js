import catalog from '../../backend/data/tfda_first_batch.json' with { type: 'json' }
import { FOOD_UNITS } from '../config/foodUnits.js'

const aliases = {
    A0550601: ['白米飯', '熟白飯', 'Cooked white rice', 'Plain white rice'],
    K0112101: ['市售茶葉蛋', 'Commercial tea egg'],
    K0150301: ['市售蒸蛋', '市售蒸蛋不含調味包'],
    B0900202: ['水煮蓮藕切片', 'Boiled lotus root slices'],
    I0321201: ['水煮豬肚'],
    R7300501: ['水煮鵝腿', '水煮鵝腿肉', 'Boiled goose leg meat'],
    J0400603: ['水煮魩仔魚'],
    B1000301: ['熟菱角', '水煮菱角'],
    J2100201: ['去殼熟北方長額蝦'],
    B0900201: ['去皮熟蓮藕'],
    R7300401: ['茶燻鵝'],
}

export const normalizeFoodName = (name) => name.normalize('NFKC').toLowerCase().replace(/[\p{P}\p{Z}\s]/gu, '')
export const tfdaVersion = catalog.source.version

const searchable = catalog.items
    .filter((item) => item.approved && !item.metadataConflict && !Object.values(item.nutritionStatus).includes('conflict'))
    .map((item) => ({ item, names: [item.name, item.label, ...(aliases[item.id] ?? [])].map(normalizeFoodName) }))

export function matchTfdaFood(name) {
    const query = normalizeFoodName(name)
    if (!query) return { exact: null, candidates: [] }
    const exact = searchable.filter(({ names }) => names.includes(query))
    if (exact.length === 1) return { exact: exact[0].item, candidates: [] }
    const matches = exact.length ? exact : searchable.filter(({ names }) => names.some(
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
