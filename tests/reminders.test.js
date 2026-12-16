import { test } from 'node:test'
import assert from 'node:assert/strict'
import { matchReminders, sourceLink } from '../src/services/reminders/match.js'
import { SAMPLE_RULES } from '../src/services/reminders/sampleRules.js'
import { FOOD_REMINDER_RULES } from '../src/services/reminders/foodRules.js'
import { reactive } from 'vue'
import { componentUrl, moduleUrl, mount, settle, textOf } from './vueHarness.js'

// fictional rules for the matcher only; not nutrition content
const rule = (over = {}) => ({ id: 'r1', version: '1', status: 'approved', title: 'T', statement: 'S', terms: ['test food'], source: null, ...over })

test('general rules accept singular stored plurals and deduplicate plural variants', () => {
    const [match] = matchReminders([{ name: 'Pickled vegetable' }, { name: 'Pickled vegetables' }], FOOD_REMINDER_RULES)
    assert.deepEqual(match.foods, ['Pickled vegetable'])
    assert.equal(matchReminders([{ name: 'Peaches' }], [rule({ terms: ['peach'] })]).length, 1)
})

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

test('the four approved rules match only specific confirmed foods in both languages', () => {
    const cases = [
        ['ckd-star-fruit', '楊桃汁', 'star fruit juice'],
        ['ckd-sodium-processed-meat', '火腿蛋餅', 'ham sandwich'],
        ['ckd-sodium-pickled-vegetables', '泡菜', 'pickled cucumber'],
        ['ckd-sodium-named-sauces', '低鈉醬油', 'soy sauce'],
    ]
    assert.equal(FOOD_REMINDER_RULES.length, cases.length)
    for (const [id, zh, en] of cases) {
        const matched = matchReminders([{ name: zh }, { name: en }], FOOD_REMINDER_RULES)
        assert.deepEqual(matched.map(({ rule }) => rule.id), [id])
        assert.deepEqual(matched[0].foods, [zh, en])
        assert.match(sourceLink(matched[0].rule.source), /^https:\/\//)
    }
    for (const name of ['sauce', '醬汁', 'hamburger', 'kimchi seasoning', 'vegan ham',
        'ham-free sandwich', 'without ham, bacon, sausage', '不含火腿、培根', 'maybe ham', 'may contain soy sauce',
        '可能含醬油', '香蕉', '含鉀代鹽', '磷酸鹽']) {
        assert.deepEqual(matchReminders([{ name }], FOOD_REMINDER_RULES), [], name)
    }
    const meat = FOOD_REMINDER_RULES[1]
    const [result] = matchReminders(
        [{ name: '不含火腿，另加培根' }, { name: 'BACON' }, { name: 'bacon' }, { name: 'ham-free bacon sandwich' }],
        [meat, meat],
    )
    assert.deepEqual(result.terms, ['培根', 'bacon'])
    assert.deepEqual(result.foods, ['不含火腿，另加培根', 'BACON', 'ham-free bacon sandwich'])
})

test('confirmed star fruit flavour prompts an ingredient check without assuming it contains fruit', () => {
    const cases = ['楊桃風味飲料', 'star fruit-flavoured drink', 'may contain carambola']
    for (const name of cases) {
        const [match] = matchReminders([{ name }], FOOD_REMINDER_RULES)
        assert.equal(match.rule.id, 'ckd-star-fruit')
        assert.match(match.rule.statement, /Check the ingredients for star fruit/)
    }
    for (const name of ['不含楊桃的楊桃風味飲料', 'star fruit-free drink', 'star-shaped cookie',
        'star fruit-shaped cookie', '楊桃形狀餅乾', 'does not contain star fruit']) {
        assert.deepEqual(matchReminders([{ name }], FOOD_REMINDER_RULES), [], name)
    }
    const item = { name: cases[0], ai: { name: cases[0] }, nameConfirmed: false }
    assert.deepEqual(matchReminders([item], FOOD_REMINDER_RULES), [])
})

test('review replaces reminders when a confirmed name changes and ignores ingredient guesses', async () => {
    const { default: Review } = await import(await componentUrl('../src/components/food/NutritionReview.vue', {
        '../../services/learn/index.js': moduleUrl('export const learnArticles = []; export const articleForReminder = () => null'),
    }))
    const item = reactive({ name: 'Ham sandwich', nameConfirmed: false,
        ai: { name: 'Ham sandwich', uncertainIngredients: ['star fruit'], foodCandidates: ['soy sauce'] } })
    const { root, unmount } = mount(Review, {
        date: '2026-11-29', items: [], records: [], reminderItems: [item], reminderRules: FOOD_REMINDER_RULES,
    })
    try {
        assert.doesNotMatch(textOf(root), /Check sodium in processed meat/)
        item.nameConfirmed = true
        await settle()
        assert.match(textOf(root), /Check sodium in processed meat/)
        assert.doesNotMatch(textOf(root), /Star fruit and kidney disease|Check sodium in sauces|Learn more/)
        item.name = 'Soy sauce'
        await settle()
        assert.match(textOf(root), /Check sodium in sauces/)
        assert.doesNotMatch(textOf(root), /Check sodium in processed meat/)
        item.name = 'Sauce'
        await settle()
        assert.doesNotMatch(textOf(root), /Food information to consider/)
    } finally {
        unmount()
    }
})
