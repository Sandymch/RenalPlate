import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
    HISTORY_RANGES, DEFAULT_HISTORY_RANGE, HISTORY_PAGE_SIZE, weekStart, historyRange, inRange,
    normalizeSearch, matchingItemIds, selectHistory, paginate, groupByDate, countDays, countByDate,
    recordHasMissing, weeklyRecap,
} from '../src/services/foodHistory.js'

// Fictional sample foods only.
const item = (id, name, energyKcal = 100, proteinG = 5) => ({ id, name, quantity: 1, unit: 'serving', energyKcal, proteinG })
const rec = (id, date, items, createdAt = `${date}T01:00:00.000Z`) => ({ id, date, items, createdAt, updatedAt: createdAt, version: 1 })

test('ranges: menu order and default (D-088)', () => {
    assert.deepEqual(HISTORY_RANGES.map((r) => r.key), ['this-week', 'last-week', 'this-month', 'all'])
    assert.equal(DEFAULT_HISTORY_RANGE, 'this-week')
})

test('weekStart: weeks run Monday to Sunday', () => {
    assert.equal(weekStart('2026-11-16'), '2026-11-16') // Monday
    assert.equal(weekStart('2026-11-20'), '2026-11-16') // Friday
    assert.equal(weekStart('2026-11-22'), '2026-11-16') // Sunday stays in the same week
    assert.equal(weekStart('2026-11-23'), '2026-11-23')
})

test('this week and last week', () => {
    assert.deepEqual(historyRange('this-week', '2026-11-20'), { key: 'this-week', from: '2026-11-16', to: '2026-11-22' })
    assert.deepEqual(historyRange('last-week', '2026-11-20'), { key: 'last-week', from: '2026-11-09', to: '2026-11-15' })
    assert.deepEqual(historyRange('this-week', '2026-11-22'), { key: 'this-week', from: '2026-11-16', to: '2026-11-22' })
})

test('weeks across month and year boundaries', () => {
    assert.deepEqual(historyRange('this-week', '2026-12-31'), { key: 'this-week', from: '2026-12-28', to: '2027-01-03' })
    assert.deepEqual(historyRange('last-week', '2027-01-02'), { key: 'last-week', from: '2026-12-21', to: '2026-12-27' })
    assert.deepEqual(historyRange('this-week', '2026-12-01'), { key: 'this-week', from: '2026-11-30', to: '2026-12-06' })
})

test('this month, including December and leap February', () => {
    assert.deepEqual(historyRange('this-month', '2026-11-20'), { key: 'this-month', from: '2026-11-01', to: '2026-11-30' })
    assert.deepEqual(historyRange('this-month', '2026-12-05'), { key: 'this-month', from: '2026-12-01', to: '2026-12-31' })
    assert.deepEqual(historyRange('this-month', '2028-02-10'), { key: 'this-month', from: '2028-02-01', to: '2028-02-29' })
    assert.deepEqual(historyRange('this-month', '2027-02-10'), { key: 'this-month', from: '2027-02-01', to: '2027-02-28' })
})

test('all records has no bounds; unknown key falls back to this week; bad today throws', () => {
    assert.deepEqual(historyRange('all', '2026-11-20'), { key: 'all', from: null, to: null })
    assert.equal(historyRange('last-7-days', '2026-11-20').key, 'this-week')
    assert.throws(() => historyRange('all', '2026-11-20T10:00:00Z'), RangeError)
})

test('inRange is inclusive and ignores invalid dates', () => {
    const r = historyRange('this-week', '2026-11-20')
    assert.equal(inRange('2026-11-16', r), true)
    assert.equal(inRange('2026-11-22', r), true)
    assert.equal(inRange('2026-11-15', r), false)
    assert.equal(inRange('2026-11-23', r), false)
    assert.equal(inRange('2026-11-20T00:00:00Z', r), false)
    assert.equal(inRange('1999-01-01', historyRange('all', '2026-11-20')), true)
})

test('normalizeSearch: case, spaces and full-width characters', () => {
    assert.equal(normalizeSearch('  Fried   RICE '), 'fried rice')
    assert.equal(normalizeSearch('ＲＩＣＥ'), 'rice')
    assert.equal(normalizeSearch(null), '')
})

test('matchingItemIds: partial, case-insensitive, custom and CJK names', () => {
    const r = rec('r1', '2026-11-20', [item('a', 'Homemade veggie soup'), item('b', 'Sample dish A'), item('c', '白粥')])
    assert.deepEqual(matchingItemIds(r, 'SOUP'), ['a'])
    assert.deepEqual(matchingItemIds(r, 'veg'), ['a'])
    assert.deepEqual(matchingItemIds(r, '粥'), ['c'])
    assert.deepEqual(matchingItemIds(r, 'dish a'), ['b'])
    assert.deepEqual(matchingItemIds(r, '   '), [])
    assert.deepEqual(matchingItemIds(r, 'pizza'), [])
})

const RECORDS = [
    rec('old', '2026-10-31', [item('o1', 'Rice porridge')]),
    rec('mon', '2026-11-16', [item('m1', 'Toast'), item('m2', 'Black tea', 0, 0)]),
    rec('fri-b', '2026-11-20', [item('f2', 'Rice porridge', 180, null)], '2026-11-20T03:00:00.000Z'),
    rec('fri-a', '2026-11-20', [item('f1', 'Sample dish A')], '2026-11-19T22:00:00.000Z'),
    rec('lastwk', '2026-11-12', [item('l1', 'rice cake')]),
]

test('selectHistory: range, newest date first, Daily Log order within a date', () => {
    const list = selectHistory(RECORDS, { range: historyRange('this-week', '2026-11-20') })
    assert.deepEqual(list.map((e) => e.record.id), ['fri-a', 'fri-b', 'mon'])
    assert.ok(list.every((e) => e.matchIds.length === 0))
})

test('selectHistory: search respects the range and returns whole records with matches', () => {
    const week = selectHistory(RECORDS, { range: historyRange('this-week', '2026-11-20'), query: 'rice' })
    assert.deepEqual(week.map((e) => [e.record.id, e.matchIds]), [['fri-b', ['f2']]])
    const all = selectHistory(RECORDS, { range: historyRange('all', '2026-11-20'), query: 'RICE' })
    assert.deepEqual(all.map((e) => e.record.id), ['fri-b', 'lastwk', 'old'])
    assert.equal(all[0].record.items.length, 1)
    assert.deepEqual(selectHistory(RECORDS, { range: historyRange('all', '2026-11-20'), query: 'pizza' }), [])
})

test('selectHistory: same food on several dates; empty store; does not mutate input', () => {
    const copy = JSON.stringify(RECORDS)
    const list = selectHistory(RECORDS, { range: historyRange('this-month', '2026-11-20'), query: 'porridge' })
    assert.deepEqual(list.map((e) => e.record.date), ['2026-11-20'])
    assert.deepEqual(selectHistory([], { range: historyRange('all', '2026-11-20') }), [])
    assert.deepEqual(selectHistory(undefined, {}), [])
    assert.equal(JSON.stringify(RECORDS), copy)
})

test('selectHistory keeps 0 and null values as stored (no totals in History)', () => {
    const list = selectHistory(RECORDS, { range: historyRange('all', '2026-11-20'), query: 'tea' })
    assert.equal(list[0].record.items[1].energyKcal, 0)
    const fri = selectHistory(RECORDS, { range: historyRange('all', '2026-11-20'), query: 'porridge' })
    assert.equal(fri[0].record.items[0].proteinG, null)
})

test('paginate: 20 entries per page, clamps, 1-based start and end (D-091)', () => {
    assert.equal(HISTORY_PAGE_SIZE, 20)
    const entries = Array.from({ length: 45 }, (_, i) => ({ record: rec(`r${i}`, '2026-11-20', []) }))
    const p1 = paginate(entries, 1)
    assert.deepEqual([p1.page, p1.pageCount, p1.total, p1.start, p1.end, p1.items.length], [1, 3, 45, 1, 20, 20])
    const p3 = paginate(entries, 3)
    assert.deepEqual([p3.start, p3.end, p3.items.length], [41, 45, 5])
    assert.equal(paginate(entries, 9).page, 3)
    assert.equal(paginate(entries, 0).page, 1)
    assert.equal(paginate(entries, 'abc').page, 1)
    const none = paginate([], 2)
    assert.deepEqual([none.page, none.pageCount, none.start, none.end], [1, 1, 0, 0])
})

test('groupByDate and counts across pages', () => {
    const list = selectHistory(RECORDS, { range: historyRange('all', '2026-11-20') })
    const groups = groupByDate(list)
    assert.deepEqual(groups.map((g) => [g.date, g.entries.length]),
        [['2026-11-20', 2], ['2026-11-16', 1], ['2026-11-12', 1], ['2026-10-31', 1]])
    assert.equal(countDays(list), 4)
    const page = paginate(list, 1, 1)
    assert.equal(groupByDate(page.items)[0].entries.length, 1)
    assert.equal(countByDate(list).get('2026-11-20'), 2)
})

// ---- DH-FH-003: missing values filter and Weekly Recap

test('recordHasMissing: energy only, protein only, both, zero, several items', () => {
    assert.equal(recordHasMissing(rec('a', '2026-11-20', [item('1', 'X', null, 5)])), true)
    assert.equal(recordHasMissing(rec('b', '2026-11-20', [item('1', 'X', 100, null)])), true)
    assert.equal(recordHasMissing(rec('c', '2026-11-20', [item('1', 'X', null, null)])), true)
    assert.equal(recordHasMissing(rec('d', '2026-11-20', [item('1', 'Water', 0, 0)])), false)
    assert.equal(recordHasMissing(rec('e', '2026-11-20', [item('1', 'X', 100, 5), item('2', 'Y', 50, null)])), true)
    assert.equal(recordHasMissing(rec('f', '2026-11-20', [item('1', 'X', 100, 5), item('2', 'Y', 50, 2)])), false)
    assert.equal(recordHasMissing({ id: 'g', date: '2026-11-20', items: [{ id: '1', name: 'Old', energyKcal: undefined, proteinG: 1 }] }), true)
})

test('selectHistory missingOnly works with range and search together', () => {
    const recs = [
        rec('m1', '2026-11-20', [item('1', 'Rice porridge', 180, null)]),
        rec('m2', '2026-11-19', [item('2', 'Rice cake', 35, 1)]),
        rec('m3', '2026-11-18', [item('3', 'Toast', null, 6)]),
        rec('m4', '2026-11-09', [item('4', 'Rice noodles', null, null)]),
    ]
    const week = historyRange('this-week', '2026-11-20')
    assert.deepEqual(selectHistory(recs, { range: week, missingOnly: true }).map((e) => e.record.id), ['m1', 'm3'])
    assert.deepEqual(selectHistory(recs, { range: week, missingOnly: true, query: 'rice' }).map((e) => e.record.id), ['m1'])
    assert.deepEqual(selectHistory(recs, { range: week, missingOnly: true, query: 'cake' }), [])
})

const RECAP = [
    rec('w1', '2026-11-16', [item('1', 'A', 100, 5)]),
    rec('w2', '2026-11-18', [item('2', 'B', null, 5)]),
    rec('w3', '2026-11-18', [item('3', 'C', 100, 5), item('4', 'D', 0, null)]),
    rec('w4', '2026-11-20', [item('5', 'E', 0, 0)]),
    rec('l1', '2026-11-09', [item('6', 'F', 100, 5)]),
    rec('l2', '2026-11-15', [item('7', 'G', null, null)]),
    rec('o1', '2026-10-31', [item('8', 'H', 100, 5)]),
]

test('weeklyRecap this week: elapsed days Monday to today, one day counted once', () => {
    assert.deepEqual(weeklyRecap(RECAP, 'this-week', '2026-11-20'), {
        key: 'this-week', from: '2026-11-16', to: '2026-11-22',
        daysWithRecords: 3, dayCount: 5, records: 4, recordsWithMissing: 2,
    })
    assert.equal(weeklyRecap(RECAP, 'this-week', '2026-11-16').dayCount, 1)
    assert.equal(weeklyRecap(RECAP, 'this-week', '2026-11-22').dayCount, 7)
})

test('weeklyRecap last week: seven days; ignores other weeks', () => {
    const r = weeklyRecap(RECAP, 'last-week', '2026-11-20')
    assert.deepEqual([r.from, r.to, r.daysWithRecords, r.dayCount, r.records, r.recordsWithMissing], ['2026-11-09', '2026-11-15', 2, 7, 2, 1])
})

test('weeklyRecap across a year boundary and with no records', () => {
    const r = weeklyRecap([rec('y1', '2026-12-28', [item('1', 'A', 1, 1)]), rec('y2', '2027-01-01', [item('2', 'B', 1, 1)])], 'this-week', '2027-01-01')
    assert.deepEqual([r.from, r.dayCount, r.daysWithRecords, r.records], ['2026-12-28', 5, 2, 2])
    const empty = weeklyRecap([], 'last-week', '2026-11-20')
    assert.deepEqual([empty.records, empty.daysWithRecords, empty.recordsWithMissing, empty.dayCount], [0, 0, 0, 7])
})

test('weeklyRecap only for week ranges', () => {
    assert.equal(weeklyRecap(RECAP, 'this-month', '2026-11-20'), null)
    assert.equal(weeklyRecap(RECAP, 'all', '2026-11-20'), null)
})
