import { test } from 'node:test'
import assert from 'node:assert/strict'
import { parseRecognition } from '../src/services/recognition/schema.js'
import { SAMPLE_RESULT } from '../src/services/recognition/sample.js'
import { createSampleRecognizer } from '../src/services/recognition/sampleRecognizer.js'
import { createHttpRecognizer } from '../src/services/recognition/httpRecognizer.js'
import { failureText, canRetry } from '../src/services/recognition/errors.js'
import { draftFromSuggestion, findRepeatGroups, nameConfirmed, reviewState } from '../src/utils/suggestions.js'
import { toRecordItem } from '../src/utils/foodDraft.js'

const sample = () => JSON.parse(JSON.stringify(SAMPLE_RESULT))
const kind = (k) => (e) => e.kind === k

test('schema: the teammate sample passes; anything else is invalid output', () => {
    const [item] = parseRecognition(sample())
    assert.equal(item.name, 'fried noodles with vegetables and meat')
    assert.deepEqual(item.estimatedGrams, { min: 150, max: 250 })
    assert.deepEqual(parseRecognition({ items: [] }), [])
    const bad = [null, {}, { items: [{ ...sample().items[0], extra: 1 }] }, { items: sample().items, meta: 1 },
        { items: [{ ...sample().items[0], foodCandidates: ['a', 'b', 'c'] }] },
        { items: [{ ...sample().items[0], estimatedGrams: { min: 300, max: 100 } }] },
        { items: [{ ...sample().items[0], estimatedGrams: { min: 0, max: 100 } }] },
        { items: [{ ...sample().items[0], photoIndex: -1 }] }, { items: [{ ...sample().items[0], name: ' ' }] }]
    for (const data of bad) assert.throws(() => parseRecognition(data), kind('invalid-output'), JSON.stringify(data)?.slice(0, 80))
    assert.equal(parseRecognition({ items: [{ ...sample().items[0], estimatedGrams: null }] })[0].estimatedGrams, null)
})

test('recognition accepts 30 candidates for review and rejects 31', () => {
    const items = Array.from({ length: 30 }, () => sample().items[0])
    assert.equal(parseRecognition({ items }).length, 30)
    assert.throws(() => parseRecognition({ items: [...items, items[0]] }), kind('invalid-output'))
})

test('sample recognizer: scenarios and cancellation', async () => {
    let scenario = 'sample'
    const r = createSampleRecognizer({ delayMs: 5, scenario: () => scenario })
    assert.equal((await r.recognize({}, { photoNumber: 1 }))[0].name, 'fried noodles with vegetables and meat')
    scenario = 'second-fails'
    assert.equal((await r.recognize({}, { photoNumber: 1 })).length, 1)
    await assert.rejects(r.recognize({}, { photoNumber: 2 }), kind('service'))
    for (const [code, k] of [['service', 'service'], ['timeout', 'timeout'], ['invalid', 'invalid-output']]) {
        scenario = code
        await assert.rejects(r.recognize({}), kind(k))
    }
    scenario = 'sample'
    const controller = new AbortController()
    const pending = r.recognize({}, { signal: controller.signal })
    controller.abort()
    await assert.rejects(pending, kind('cancelled'))
})

test('http recognizer: one multipart photo, both error shapes, timeout and cancel', async () => {
    const session = { isCurrent: () => true, getIdToken: async () => 'tok' }
    const calls = []
    const ok = createHttpRecognizer({ baseUrl: 'https://api.test', fetchImpl: async (url, init) => {
        calls.push({ url, init })
        return { ok: true, status: 200, json: async () => ({ data: sample(), meta: { model: 'x' } }) }
    } })
    const photo = { file: new Blob(['x'], { type: 'image/jpeg' }) }
    assert.equal((await ok.recognize(photo, { session }))[0].photoIndex, 0)
    assert.equal(calls[0].url, 'https://api.test/recognize')
    assert.ok(calls[0].init.body instanceof FormData && calls[0].init.body.has('photo'))
    assert.equal(calls[0].init.headers.Authorization, 'Bearer tok')
    for (const [status, k] of [[401, 'sign-in'], [413, 'too-large'], [431, 'too-large'], [415, 'unsupported'], [422, 'unreadable'], [502, 'invalid-output'], [503, 'service'], [500, 'service']]) {
        const r = createHttpRecognizer({ fetchImpl: async () => ({ ok: false, status, json: async () => ({ detail: 'raw text' }) }) })
        await assert.rejects(r.recognize(photo, { session }), kind(k), String(status))
    }
    const empty = createHttpRecognizer({ fetchImpl: async () => ({ ok: true, status: 200, json: async () => ({ data: { items: [] } }) }) })
    await assert.rejects(empty.recognize(photo, { session }), kind('no-food'))
    const hang = (url, init) => new Promise((_, reject) => init.signal.addEventListener('abort', () => reject(new Error('aborted'))))
    await assert.rejects(createHttpRecognizer({ fetchImpl: hang, timeoutMs: 10 }).recognize(photo, { session }), kind('timeout'))
    const controller = new AbortController()
    const pending = createHttpRecognizer({ fetchImpl: hang }).recognize(photo, { signal: controller.signal, session })
    controller.abort()
    await assert.rejects(pending, kind('cancelled'))
    await assert.rejects(createHttpRecognizer({ fetchImpl: async () => { throw new Error('offline') } }).recognize(photo, { session }), kind('network'))
    assert.ok(!failureText('service').includes('raw'))
    assert.equal(canRetry('unsupported'), false)
    assert.equal(canRetry('timeout'), true)
})

test('suggestion drafts: name only, no amount or nutrients, AI block never saved', () => {
    const [s] = parseRecognition(sample())
    const d = draftFromSuggestion(s, { id: 'p2' }, 2)
    assert.equal(d.name, s.name)
    assert.deepEqual([d.quantity, d.unit, d.energyKcal, d.proteinG], ['', '', '', ''])
    assert.deepEqual(d.photoIds, ['p2'])
    assert.equal(d.ai.photoNumber, 2)
    assert.equal(reviewState(d), 'name')
    const saved = toRecordItem(d)
    assert.equal('ai' in saved, false)
    assert.equal('nameConfirmed' in saved, false)
    d.nameConfirmed = true
    assert.equal(reviewState(d), 'portion')
    d.quantity = '1'
    assert.equal(reviewState(d), null)
    const e = draftFromSuggestion(s, { id: 'p1' }, 1)
    e.name = 'Chow fun'
    assert.equal(nameConfirmed(e), true) // replacing the name confirms it
    assert.equal(reviewState({ name: 'Rice', quantity: '' }), null) // manual items are never grey
})

test('possible repeats: across photos only, conservative names, groups of any size', () => {
    const [s] = parseRecognition(sample())
    const a = draftFromSuggestion(s, { id: 'p1' }, 1)
    const b = draftFromSuggestion(s, { id: 'p2' }, 2)
    const c = draftFromSuggestion({ ...s, name: 'Fried Noodles with vegetable and meat!' }, { id: 'p3' }, 3)
    const same = draftFromSuggestion(s, { id: 'p1' }, 1)
    const other = draftFromSuggestion({ ...s, name: 'steamed rice' }, { id: 'p2' }, 2)
    assert.deepEqual(findRepeatGroups([a, other]), [])
    assert.deepEqual(findRepeatGroups([a, same]), []) // same photo: two portions, no hint
    assert.deepEqual(findRepeatGroups([a, b])[0].keys, [a.key, b.key])
    assert.deepEqual(findRepeatGroups([a, b, c])[0].keys, [a.key, b.key, c.key])
    b.name = 'Chow fun'
    assert.deepEqual(findRepeatGroups([a, b]), []) // editing a name updates the hint
    b.name = 'chow fun'; a.name = 'Chow Fun'
    assert.equal(findRepeatGroups([a, b]).length, 1) // an alternative chosen on both
    assert.deepEqual(findRepeatGroups([{ key: 'm', name: 'chow fun' }, a]), []) // manual items never count
})


test('live recognition aborts token acquisition, JSON reading, and late unauthorized responses', async () => {
    const photo = { file: new Blob(['x'], { type: 'image/jpeg' }) }
    let resolveToken
    let calls = 0
    const mock = createHttpRecognizer({ fetchImpl: async () => { calls++; throw new Error('unexpected') } })
    const readToken = () => new Promise((resolve) => { resolveToken = resolve })
    const controller = new AbortController()
    const pending = mock.recognize(photo, { signal: controller.signal, session: { isCurrent: () => true, getIdToken: readToken } })
    controller.abort()
    await assert.rejects(pending, kind('cancelled'))
    resolveToken('fixture')
    await Promise.resolve()
    await assert.rejects(mock.recognize(photo, {
        signal: controller.signal, session: { isCurrent: () => true, getIdToken: readToken },
    }), kind('cancelled'))
    assert.equal(calls, 0)

    let current = true
    const session = { isCurrent: () => current, getIdToken: async () => 'fixture' }
    const reading = createHttpRecognizer({
        timeoutMs: 10,
        fetchImpl: async () => ({ ok: true, json: () => new Promise(() => {}) }),
    })
    await assert.rejects(reading.recognize(photo, { session }), kind('timeout'))
    const stale = createHttpRecognizer({
        fetchImpl: async () => {
            current = false
            return { ok: false, status: 401 }
        },
    })
    await assert.rejects(stale.recognize(photo, { session }), kind('cancelled'))
    current = true
    const badIndex = createHttpRecognizer({
        fetchImpl: async () => ({ ok: true, json: async () => ({ data: { items: [{ ...sample().items[0], photoIndex: 1 }] } }) }),
    })
    await assert.rejects(badIndex.recognize(photo, { session }), kind('invalid-output'))
})
