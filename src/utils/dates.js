/**
 * Calendar dates ('YYYY-MM-DD') for logging and date limits (D-073).
 *
 * A logging date is the user's local calendar day. It is not a timestamp and never comes
 * from slicing an ISO string, because toISOString() is in UTC and is a day behind or ahead
 * of the local day for part of every day in most time zones.
 * createdAt / updatedAt stay full ISO timestamps; they are a different thing.
 * No Vue and no browser-only APIs, so the backend can use the same helpers.
 */

const DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/

const pad = (n) => String(n).padStart(2, '0')

/** The calendar date of `now` in the runtime's local time zone. */
export function localToday(now = new Date()) {
    return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`
}

/** True for a real calendar date in 'YYYY-MM-DD' form (rejects 2026-02-30). */
export function isCalendarDate(text) {
    const match = DATE_PATTERN.exec(String(text ?? ''))
    if (!match) return false
    const [, y, m, d] = match.map(Number)
    const probe = new Date(Date.UTC(y, m - 1, d))
    return probe.getUTCFullYear() === y && probe.getUTCMonth() === m - 1 && probe.getUTCDate() === d
}

/**
 * Moves a calendar date by whole days. Works on the date itself (UTC arithmetic on a
 * date-only value), so daylight saving changes can never skip or repeat a day.
 */
export function addDays(date, days) {
    if (!isCalendarDate(date)) throw new RangeError(`Not a calendar date: ${date}`)
    const [y, m, d] = date.split('-').map(Number)
    const moved = new Date(Date.UTC(y, m - 1, d + days))
    return `${moved.getUTCFullYear()}-${pad(moved.getUTCMonth() + 1)}-${pad(moved.getUTCDate())}`
}

/** 'YYYY-MM-DD' strings compare correctly as text. */
export const isAfter = (a, b) => a > b

/** True when `date` is later than the local today. */
export const isFutureDate = (date, today = localToday()) => isAfter(date, today)

export const browserTimeZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone

export function todayInTimeZone(timeZone, now = new Date()) {
    if (!timeZone) throw new RangeError('A time zone is required.')
    const parts = new Intl.DateTimeFormat('en-CA', {
        timeZone, calendar: 'iso8601', numberingSystem: 'latn',
        year: 'numeric', month: '2-digit', day: '2-digit',
    }).formatToParts(now)
    const fields = Object.fromEntries(parts.map(({ type, value }) => [type, value]))
    return `${fields.year}-${fields.month}-${fields.day}`
}
