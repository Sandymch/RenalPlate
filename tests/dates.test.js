import { test, after } from 'node:test'
import assert from 'node:assert/strict'
import process from 'node:process'
import { localToday, isCalendarDate, addDays, isFutureDate } from '../src/utils/dates.js'
import { createMockApi } from '../src/api/mockApi.js'
import { memoryStorage, sequenceIds } from './helpers.js'

// Node applies a new process.env.TZ immediately, so each test can run in a chosen zone.
const originalTz = process.env.TZ
after(() => {
    if (originalTz === undefined) delete process.env.TZ
    else process.env.TZ = originalTz
})

function inZone(tz, fn) {
    const before = process.env.TZ
    process.env.TZ = tz
    try {
        return fn()
    } finally {
        if (before === undefined) delete process.env.TZ
        else process.env.TZ = before
    }
}

async function inZoneAsync(tz, fn) {
    const before = process.env.TZ
    process.env.TZ = tz
    try {
        return await fn()
    } finally {
        if (before === undefined) delete process.env.TZ
        else process.env.TZ = before
    }
}

test('localToday uses the local calendar day, not the UTC day', () => {
    // 2026-11-18 22:30 UTC is already 2026-11-19 09:30 in Melbourne (AEDT, UTC+11)
    const instant = new Date('2026-11-18T22:30:00.000Z')
    assert.equal(inZone('Australia/Melbourne', () => localToday(instant)), '2026-11-19')
    assert.equal(inZone('UTC', () => localToday(instant)), '2026-11-18')
    assert.equal(inZone('America/Los_Angeles', () => localToday(instant)), '2026-11-18')
    // the old code (UTC slice) would have said 2026-11-18 in Melbourne
    assert.notEqual(inZone('Australia/Melbourne', () => localToday(instant)), instant.toISOString().slice(0, 10))
})

test('localToday at local midnight boundaries', () => {
    inZone('Australia/Melbourne', () => {
        // 23:59:59.999 local on 2026-11-18 is 12:59:59.999 UTC
        assert.equal(localToday(new Date('2026-11-18T12:59:59.999Z')), '2026-11-18')
        // 00:00:00.000 local on 2026-11-19 is 13:00:00.000 UTC
        assert.equal(localToday(new Date('2026-11-18T13:00:00.000Z')), '2026-11-19')
    })
    inZone('America/New_York', () => {
        assert.equal(localToday(new Date('2026-11-19T04:59:59.999Z')), '2026-11-18')
        assert.equal(localToday(new Date('2026-11-19T05:00:00.000Z')), '2026-11-19')
    })
})

test('localToday across daylight saving transitions', () => {
    inZone('Australia/Melbourne', () => {
        // DST starts Sun 2026-10-04 02:00 AEST -> 03:00 AEDT (2026-10-03T16:00Z)
        assert.equal(localToday(new Date('2026-10-03T15:59:59.000Z')), '2026-10-04') // 01:59:59 AEST
        assert.equal(localToday(new Date('2026-10-03T16:00:00.000Z')), '2026-10-04') // 03:00 AEDT
        assert.equal(localToday(new Date('2026-10-03T13:59:59.000Z')), '2026-10-03') // 23:59:59 AEST
        // DST ends Sun 2026-04-05 03:00 AEDT -> 02:00 AEST (2026-04-04T16:00Z)
        assert.equal(localToday(new Date('2026-04-04T15:30:00.000Z')), '2026-04-05') // 02:30 AEDT
        assert.equal(localToday(new Date('2026-04-04T16:30:00.000Z')), '2026-04-05') // 02:30 AEST (repeated hour)
        assert.equal(localToday(new Date('2026-04-05T13:59:59.000Z')), '2026-04-05') // 23:59:59 AEST
        assert.equal(localToday(new Date('2026-04-05T14:00:00.000Z')), '2026-04-06')
    })
    inZone('America/New_York', () => {
        // DST starts Sun 2026-03-08 02:00 EST -> 03:00 EDT
        assert.equal(localToday(new Date('2026-03-08T06:59:59.000Z')), '2026-03-08') // 01:59:59 EST
        assert.equal(localToday(new Date('2026-03-08T07:00:00.000Z')), '2026-03-08') // 03:00 EDT
        assert.equal(localToday(new Date('2026-03-09T03:59:59.000Z')), '2026-03-08') // 23:59:59 EDT
    })
})

test('addDays never skips or repeats a day around daylight saving', () => {
    for (const tz of ['Australia/Melbourne', 'America/New_York', 'UTC']) {
        inZone(tz, () => {
            assert.equal(addDays('2026-10-03', 1), '2026-10-04')
            assert.equal(addDays('2026-10-04', 1), '2026-10-05')
            assert.equal(addDays('2026-04-05', -1), '2026-04-04')
            assert.equal(addDays('2026-03-08', 1), '2026-03-09')
            assert.equal(addDays('2026-11-08', -1), '2026-11-07')
            assert.equal(addDays('2026-12-31', 1), '2027-01-01')
            assert.equal(addDays('2028-02-28', 1), '2028-02-29')
            assert.equal(addDays('2026-03-01', -1), '2026-02-28')
        })
    }
})

test('isCalendarDate rejects impossible dates and other shapes', () => {
    assert.equal(isCalendarDate('2026-11-19'), true)
    assert.equal(isCalendarDate('2028-02-29'), true)
    assert.equal(isCalendarDate('2026-02-29'), false)
    assert.equal(isCalendarDate('2026-13-01'), false)
    assert.equal(isCalendarDate('2026-11-19T00:00:00Z'), false)
    assert.equal(isCalendarDate(''), false)
    assert.equal(isCalendarDate(null), false)
    assert.throws(() => addDays('19/11/2026', 1), RangeError)
})

test('isFutureDate compares calendar dates against the local today', () => {
    assert.equal(isFutureDate('2026-11-20', '2026-11-19'), true)
    assert.equal(isFutureDate('2026-11-19', '2026-11-19'), false)
    assert.equal(isFutureDate('2025-01-01', '2026-11-19'), false)
})

test('mock API accepts the local today before 11:00 in Melbourne (was rejected as future)', async () => {
    await inZoneAsync('Australia/Melbourne', async () => {
        // 08:30 local on 2026-11-19 = 21:30 UTC on 2026-11-18
        const api = createMockApi({
            storage: memoryStorage(),
            now: () => new Date('2026-11-18T21:30:00.000Z'),
            createId: sequenceIds('c'),
        })
        const saved = await api.createCareTeamRecommendation({ recommendedOn: '2026-11-19', energyKcal: '1600', proteinG: '' })
        assert.equal(saved.data.recommendedOn, '2026-11-19')
        // timestamps stay full UTC instants, separate from the calendar date
        assert.equal(saved.data.createdAt, '2026-11-18T21:30:00.000Z')
        await assert.rejects(
            api.createCareTeamRecommendation({ recommendedOn: '2026-11-20', energyKcal: '1600', proteinG: '' }),
            (e) => Boolean(e.fieldErrors?.recommendedOn),
        )
    })
})

test('existing stored dates are not shifted when read in another time zone', async () => {
    const storage = memoryStorage()
    const at = () => new Date('2026-11-18T21:30:00.000Z')
    await inZoneAsync('Australia/Melbourne', () =>
        createMockApi({ storage, now: at, createId: sequenceIds('c') })
            .createCareTeamRecommendation({ recommendedOn: '2026-11-19', energyKcal: '1600', proteinG: '' }))
    const list = await inZoneAsync('America/Los_Angeles', () =>
        createMockApi({ storage, now: at, createId: sequenceIds('d') }).listCareTeamRecommendations())
    assert.equal(list.data.items[0].recommendedOn, '2026-11-19')
})

test('timestamps shown as dates use the local day, not the UTC day', async () => {
    const { formatTimestampDate, formatDate } = await import('../src/utils/format.js')
    // 21:30 UTC on 19 Nov is 08:30 on 20 Nov in Melbourne
    assert.equal(inZone('Australia/Melbourne', () => formatTimestampDate('2026-11-19T21:30:00.000Z')), formatDate('2026-11-20'))
    assert.equal(inZone('UTC', () => formatTimestampDate('2026-11-19T21:30:00.000Z')), formatDate('2026-11-19'))
    assert.equal(formatTimestampDate(null), null)
})
