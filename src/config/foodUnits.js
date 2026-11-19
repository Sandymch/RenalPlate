/**
 * Initial unit list for food portions (D-065). A UI default only: no unit conversion.
 * `kind` is used only to pick the typing-mistake prompt in foodValidation.js (D-061).
 */
export const FOOD_UNITS = Object.freeze([
    { code: 'g', label: 'g', kind: 'measure' },
    { code: 'ml', label: 'ml', kind: 'measure' },
    { code: 'piece', label: 'piece', kind: 'count' },
    { code: 'bowl', label: 'bowl', kind: 'count' },
    { code: 'plate', label: 'plate', kind: 'count' },
    { code: 'cup', label: 'cup', kind: 'count' },
    { code: 'tbsp', label: 'tbsp', kind: 'count' },
    { code: 'tsp', label: 'tsp', kind: 'count' },
    { code: 'serving', label: 'serving', kind: 'count' },
])

export const FOOD_UNIT_CODES = Object.freeze(FOOD_UNITS.map((u) => u.code))

export const unitKind = (code) => FOOD_UNITS.find((u) => u.code === code)?.kind ?? 'count'
