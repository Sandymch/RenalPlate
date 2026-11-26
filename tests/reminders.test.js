import { test } from 'node:test'
import assert from 'node:assert/strict'
import { matchReminders, sourceLink } from '../src/services/reminders/match.js'
import { SAMPLE_RULES } from '../src/services/reminders/sampleRules.js'

// fictional rules for the matcher only; not nutrition content
const rule = (over = {}) => ({ id: 'r1', version: '1', status: 'approved', title: 'T', statement: 'S', terms: ['test food'], source: null, ...over })

test('matches whole words in confirmed names, in order, with a plural s', () => {
    const items = [{ name: 'Big Test Foods' }, { name: 'contest food' }, { name: 'food test' }, { name: '  ' }]
    const [m] = matchReminders(items, [rule()])
    assert.deepEqual(m.foods, ['Big Test Foods'])
    assert.deepEqual(m.terms, ['test food'])
    assert.deepEqual(matchReminders([{ name: 'licorice' }], [rule({ terms: ['rice'] })]), [])
    assert.equal(matchReminders([{ name: 'Fried rice' }], [rule({ terms: ['rice'] })]).length, 1)
})

test('only approved rules count; samples only when allowed; incomplete rules ignored', () => {
    const items = [{ name: 'fried noodles with vegetables and meat' }]
    assert.deepEqual(matchReminders(items, SAMPLE_RULES), [])
    const [m] = matchReminders(items, SAMPLE_RULES, { allowSamples: true })
    assert.equal(m.rule.id, 'sample-layout-1')
    assert.equal(m.rule.source, null)
    assert.ok(!/sodium|potassium|phosph|safe|avoid/i.test(m.rule.statement)) // the sample makes no nutrition claim
    assert.deepEqual(matchReminders(items, [rule({ terms: ['noodle'], status: 'draft' })]), [])
    assert.deepEqual(matchReminders(items, [rule({ terms: ['noodle'], title: '' })]), [])
})

test('one reminder per rule listing every matched food; nothing changes the items', () => {
    const items = [{ name: 'Noodle soup', energyKcal: 300 }, { name: 'Fried noodles', energyKcal: null }]
    const before = JSON.stringify(items)
    const out = matchReminders(items, [rule({ terms: ['noodle', 'soup'] })])
    assert.equal(out.length, 1)
    assert.deepEqual(out[0].foods, ['Noodle soup', 'Fried noodles'])
    assert.deepEqual(out[0].terms.sort(), ['noodle', 'soup'])
    assert.equal(JSON.stringify(items), before)
})

test('source links only when verified and http(s)', () => {
    assert.equal(sourceLink(null), null)
    assert.equal(sourceLink({ verified: false, url: 'https://example.org' }), null)
    assert.equal(sourceLink({ verified: true, url: 'javascript:alert(1)' }), null)
    assert.equal(sourceLink({ verified: true, url: 'https://example.org/a' }), 'https://example.org/a')
})

test('Chinese terms match inside Chinese names; Latin terms stay whole-word (D-136)', () => {
    const r = rule({ terms: ['火腿', 'ham', '醬油'] })
    assert.deepEqual(matchReminders([{ name: '火腿蛋餅' }], [r])[0].terms, ['火腿'])
    assert.deepEqual(matchReminders([{ name: 'Ham sandwich 火腿三明治' }], [r])[0].terms.sort(), ['ham', '火腿'].sort())
    assert.deepEqual(matchReminders([{ name: 'hamburger' }], [r]), [])
    assert.equal(matchReminders([{ name: '醬油 膏' }], [r])[0].terms[0], '醬油')
    assert.deepEqual(matchReminders([{ name: '不明醬汁' }], [r]), [])
})
