import { test } from 'node:test'
import assert from 'node:assert/strict'
import { reactive } from 'vue'
import { personalReminders } from '../src/services/reminders/personal.js'
import { exploreDraftItem, setExploreChanges, toRecordItem } from '../src/utils/foodDraft.js'
import { componentUrl, mount, textOf, settle } from './vueHarness.js'

const needs = {
    allergies: { status: 'specified', items: [
        { code: 'eggs', label: 'Eggs' }, { code: 'milk', label: 'Milk' },
        { code: 'peanuts', label: 'Peanuts' }, { code: 'other', custom: true, label: 'Kiwi' },
    ] },
    avoidFoods: [{ label: 'Prawn' }, { label: 'Almond' }],
    restrictions: [{ item: 'Rice', type: 'limit' }],
}
const match = (...names) => personalReminders(names.map((name) => ({ name })), needs)
const none = { allergies: [], avoid: [] }

test('personal reminders match singular and plural food names both ways', () => {
    for (const [one, many] of [['kiwi', 'kiwis'], ['hot dog', 'hot dogs'], ['tomato', 'tomatoes'],
        ['strawberry', 'strawberries'], ['peach', 'peaches'], ['cookie', 'cookies']]) {
        for (const [label, name] of [[one, many], [many, one]]) {
            const profile = { allergies: { status: 'specified', items: [{ code: 'other', custom: true, label }] }, avoidFoods: [{ label }] }
            const hits = personalReminders([{ name }], profile)
            assert.equal(hits.avoid.length, 1, label + ' vs ' + name)
            assert.equal(hits.allergies.length, 1, label + ' vs ' + name)
        }
    }
})

test('plural matches keep original text, deduplicate, and respect exclusions and ingredients', () => {
    const profile = { avoidFoods: [{ label: 'Tomato' }, { label: 'Tomatoes' }, { label: 'Pea' }] }
    const hits = personalReminders([{ name: 'Fresh tomatoes' }, { name: 'Fresh tomato' }], profile)
    assert.equal(hits.avoid.length, 1)
    assert.equal(hits.avoid[0].name, 'Fresh tomatoes')
    assert.deepEqual(personalReminders([{ name: 'Peanuts' }, { name: 'Tomato-free' }, { name: 'No tomatoes' }], profile), none)
    assert.deepEqual(match('Kiwis-free', 'Eggplants', 'Soy milks', 'Does not contain kiwis'), none)
    assert.equal(match('Kiwi', 'Kiwis').allergies.length, 1)
    const dish = exploreDraftItem({ title: 'Dish', ingredients: [{ name: 'Tomatoes' }] })
    setExploreChanges(dish, 'no')
    assert.equal(personalReminders([dish], profile).avoid.length, 1)
})

test('onions with egg separates the onion avoidance from the egg allergy', () => {
    const dish = { name: 'onions with egg' }
    const hits = personalReminders([dish], { ...needs, avoidFoods: [{ label: 'onion' }] })
    assert.deepEqual(hits.avoid.map((hit) => hit.label), ['onion'])
    assert.deepEqual(hits.allergies.map((hit) => hit.label), ['Eggs'])
    assert.equal(hits.avoid[0].name, dish.name)
})

test('personal lists stay independent, support custom labels and deduplicate names', () => {
    const hits = match('Kiwi', 'Groundnuts', '  GROUNDNUTS ', 'Shrimp', 'Rice', 'Walnut', '茶葉蛋')
    assert.deepEqual(hits.allergies.map((x) => x.label).sort(), ['Eggs', 'Kiwi', 'Peanuts'])
    assert.deepEqual(hits.avoid.map((x) => x.name), ['Shrimp'])
    assert.equal(match('花生醬').allergies.length, 1)
    assert.equal(personalReminders([{ name: 'Boiled pork tripe' }], {
        avoidFoods: [{ label: 'Boiled pork stomach' }],
    }).avoid.length, 1)
})

test('no inferred recipe ingredients, substrings, substitutes, negations or AI guesses', () => {
    assert.deepEqual(match('Cake', '蛋糕', '奶油蛋糕', 'eggplant', 'kiwifruitcake', 'pineapple',
        'oat milk', 'soy milk', 'Rice without egg or milk', 'egg-free cake', 'peanut flavour',
        '無花生', 'not made with eggs', 'may contain peanuts', 'vegan egg', '蛋白質'), none)
    assert.deepEqual(personalReminders([{ name: 'Cake', ai: {
        name: 'Cake', foodCandidates: ['Egg'], uncertainIngredients: ['Milk'],
    } }], needs), none)
})

test('Explore uses explicit ingredients and declared codes only while unchanged, never in saved payload', () => {
    const item = exploreDraftItem({ title: 'Cake', ingredients: [{ name: 'Kiwi' }, { name: 'Egg' }, { name: 'Egg' }],
        allergens: ['egg', 'milk', 'tree-nuts'], proteinG: 2, energyKcal: 80 })
    const profile = { ...needs, allergies: { status: 'specified', items: [...needs.allergies.items, { code: 'tree_nuts', label: 'Tree nuts' }] } }
    const hits = () => personalReminders([item], profile)
    setExploreChanges(item, 'no')
    assert.deepEqual(hits().allergies.map((x) => x.label), ['Eggs', 'Milk', 'Kiwi', 'Tree nuts'])
    assert.deepEqual(hits().avoid, [])
    assert.doesNotMatch(JSON.stringify(toRecordItem(item)), /Kiwi|tree-nuts|allergens|ingredients/)
    setExploreChanges(item, 'yes')
    assert.deepEqual(hits(), none)
    setExploreChanges(item, 'no')
    item.name = 'Rice'
    assert.deepEqual(hits(), none)
})

test('AI confirmation, rename, duplicates and removal update the visible reminder', async () => {
    const { default: Personal } = await import(await componentUrl('../src/components/food/PersonalReminders.vue'))
    const items = reactive([{ name: 'Egg', ai: { name: 'Egg' }, nameConfirmed: false }])
    const { root, unmount } = mount(Personal, { items, needs })
    try {
        assert.match(textOf(root), /Possible match.*confirm the AI suggestion/)
        items[0].nameConfirmed = true
        items.push({ name: 'EGG' })
        await settle()
        assert.doesNotMatch(textOf(root), /Possible match/)
        assert.equal(textOf(root).match(/Eggs/g).length, 1)
        items.pop()
        items[0].nameConfirmed = false
        items[0].name = 'Shrimp'
        await settle()
        assert.match(textOf(root), /Foods you avoid.*Shrimp/)
        assert.doesNotMatch(textOf(root), /Recorded allergies|Possible match/)
        items.pop()
        await settle()
        assert.doesNotMatch(textOf(root), /Shrimp|Foods you avoid/)
    } finally {
        unmount()
    }
})
