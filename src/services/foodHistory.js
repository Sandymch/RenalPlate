/**
 * Food History selectors (DH-FH-001 P0, D-087 to D-091).
 *
 * Pure functions over saved FoodRecords: calendar ranges, food-name search, ordering,
 * paging and grouping by date. They never add up nutrients, so History cannot show a
 * total that looks like a full day's intake (D-089). Dates are the record's own calendar
 * date ('YYYY-MM-DD'), never derived from createdAt (D-073).
 * No Vue and no browser-only APIs, so the backend can use the same helpers.
 */
import { addDays, isCalendarDate } from '../utils/dates.js'

export const HISTORY_PAGE_SIZE = 20

/** Range choices in menu order (D-088). The default is the first one. */
export const HISTORY_RANGES = Object.freeze([
    Object.freeze({ key: 'this-week', label: 'This week' }),
    Object.freeze({ key: 'last-week', label: 'Last week' }),
    Object.freeze({ key: 'this-month', label: 'This month' }),
    Object.freeze({ key: 'all', label: 'All records' }),
])
export const DEFAULT_HISTORY_RANGE = HISTORY_RANGES[0].key
export const isHistoryRange = (key) => HISTORY_RANGES.some((r) => r.key === key)

const weekday = (date) => {
    const [y, m, d] = date.split('-').map(Number)
    return new Date(Date.UTC(y, m - 1, d)).getUTCDay()
}

/** Monday of the week that contains `date` (weeks run Monday to Sunday). */
export function weekStart(date) {
    return addDays(date, -((weekday(date) + 6) % 7))
}

function monthBounds(date) {
    const [y, m] = date.split('-').map(Number)
    const first = `${y}-${String(m).padStart(2, '0')}-01`
    const nextMonth = m === 12 ? `${y + 1}-01-01` : `${y}-${String(m + 1).padStart(2, '0')}-01`
    return { from: first, to: addDays(nextMonth, -1) }
}

/**
 * Inclusive calendar bounds for a range key, relative to the local `today`.
 * 'all' has no bounds (from and to are null). Unknown keys fall back to the default.
 */
export function historyRange(key, today) {
    if (!isCalendarDate(today)) throw new RangeError(`Not a calendar date: ${today}`)
    const k = isHistoryRange(key) ? key : DEFAULT_HISTORY_RANGE
    if (k === 'all') return { key: k, from: null, to: null }
    if (k === 'this-month') return { key: k, ...monthBounds(today) }
    const monday = weekStart(today)
    const from = k === 'this-week' ? monday : addDays(monday, -7)
    return { key: k, from, to: addDays(from, 6) }
}

export function inRange(date, range) {
    if (!isCalendarDate(date)) return false
    return (!range?.from || date >= range.from) && (!range?.to || date <= range.to)
}

/** Search text in a comparable form: width-folded (NFKC), trimmed, single spaces, lower case. */
export function normalizeSearch(text) {
    return String(text ?? '').normalize('NFKC').trim().replace(/\s+/g, ' ').toLocaleLowerCase()
}

/** Ids of the record's items whose name contains the query. Empty query matches nothing. */
export function matchingItemIds(record, query) {
    const q = normalizeSearch(query)
    if (!q) return []
    return (record.items ?? []).filter((item) => normalizeSearch(item.name).includes(q)).map((item) => item.id)
}

/** Dates newest first; within a date, the same order as Daily Log (oldest saved first). */
export function compareHistory(a, b) {
    if (a.date !== b.date) return a.date < b.date ? 1 : -1
    return String(a.createdAt ?? '').localeCompare(String(b.createdAt ?? ''))
}

/**
 * True when at least one food in the record has no energy or no protein value (D-060: only a
 * number counts as a value; 0 is a value). Counts the record once, however many gaps it has.
 */
const hasValue = (v) => typeof v === 'number' && Number.isFinite(v)
export const recordHasMissing = (record) =>
    (record.items ?? []).some((item) => !hasValue(item.energyKcal) || !hasValue(item.proteinG))

/**
 * Entries for the History list: records in range; with a query only records that have at
 * least one matching food; with `missingOnly` only records with a missing value (DH-FH-003 R-3).
 * Each entry is `{ record, matchIds }`.
 */
export function selectHistory(records, { range, query = '', missingOnly = false } = {}) {
    const searching = normalizeSearch(query) !== ''
    return (records ?? [])
        .filter((record) => inRange(record.date, range))
        .filter((record) => !missingOnly || recordHasMissing(record))
        .map((record) => ({ record, matchIds: searching ? matchingItemIds(record, query) : [] }))
        .filter((entry) => !searching || entry.matchIds.length > 0)
        .sort((a, b) => compareHistory(a.record, b.record))
}

/**
 * One page of entries. A page holds whole entries, so a record is never split across pages
 * (D-091). Out-of-range pages are clamped; `start`/`end` are 1-based for "Showing 1 – 20 of 34".
 */
export function paginate(entries, page = 1, size = HISTORY_PAGE_SIZE) {
    const total = entries.length
    const pageCount = Math.max(1, Math.ceil(total / size))
    const current = Math.min(Math.max(1, Math.trunc(Number(page)) || 1), pageCount)
    const offset = (current - 1) * size
    const items = entries.slice(offset, offset + size)
    return { page: current, pageCount, total, items, start: total ? offset + 1 : 0, end: offset + items.length }
}

/** Consecutive entries grouped by date, keeping the given order: `[{ date, entries }]`. */
export function groupByDate(entries) {
    const groups = []
    for (const entry of entries) {
        const last = groups[groups.length - 1]
        if (last && last.date === entry.record.date) last.entries.push(entry)
        else groups.push({ date: entry.record.date, entries: [entry] })
    }
    return groups
}

/** Number of different dates among the entries (for "3 entries on 2 days"). */
export const countDays = (entries) => new Set(entries.map((e) => e.record.date)).size

/**
 * Entries per date across the whole filtered list (all pages), so a date heading shows its
 * full count even when that date continues on the next page.
 */
export function countByDate(entries) {
    const counts = new Map()
    for (const { record } of entries) counts.set(record.date, (counts.get(record.date) ?? 0) + 1)
    return counts
}

/**
 * Weekly Recap (DH-FH-003 R-1, R-2, R-4) for 'this-week' or 'last-week'; null for other ranges.
 * Counts logging activity only, from every saved record in the week (never the searched or
 * filtered rows): distinct dates with a record, records, and records with a missing value.
 * This week counts the days from Monday to today; days that have not happened are not counted.
 * Nothing is added up, so the recap never reads as intake.
 */
export function weeklyRecap(records, rangeKey, today) {
    if (rangeKey !== 'this-week' && rangeKey !== 'last-week') return null
    const range = historyRange(rangeKey, today)
    const to = rangeKey === 'this-week' ? today : range.to
    const inWeek = (records ?? []).filter((r) => inRange(r.date, { from: range.from, to }))
    const dayCount = rangeKey === 'this-week' ? daysBetween(range.from, today) + 1 : 7
    return {
        key: rangeKey,
        from: range.from,
        to: range.to,
        daysWithRecords: new Set(inWeek.map((r) => r.date)).size,
        dayCount,
        records: inWeek.length,
        recordsWithMissing: inWeek.filter(recordHasMissing).length,
    }
}

function daysBetween(from, to) {
    const t = (d) => { const [y, m, day] = d.split('-').map(Number); return Date.UTC(y, m - 1, day) }
    return Math.round((t(to) - t(from)) / 86400000)
}

/**
 * Most recent foods for Home (DH-HOME-002 D): individual items, newest food-log date first;
 * on the same date the most recently saved record first, then the order inside the record,
 * then the record id, so the order is stable. Same-name foods are not merged.
 * Returns `[{ record, item }]`.
 */
export function recentFoods(records, limit = 3) {
    const rows = []
    for (const record of records ?? []) {
        if (!isCalendarDate(record.date)) continue
        ;(record.items ?? []).forEach((item, index) => rows.push({ record, item, index }))
    }
    rows.sort((a, b) => {
        if (a.record.date !== b.record.date) return a.record.date < b.record.date ? 1 : -1
        const byCreated = String(b.record.createdAt ?? '').localeCompare(String(a.record.createdAt ?? ''))
        if (byCreated) return byCreated
        const byId = String(a.record.id).localeCompare(String(b.record.id))
        return byId || a.index - b.index
    })
    return rows.slice(0, Math.max(0, limit)).map(({ record, item }) => ({ record, item }))
}
