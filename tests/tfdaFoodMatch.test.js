import assert from 'node:assert/strict'
import { test } from 'node:test'
import { setTimeout as delay } from 'node:timers/promises'
import { reactive } from 'vue'
import catalog from '../backend/data/tfda_first_batch.json' with { type: 'json' }
import { blankItem, confirmItemCheck, draftFromItem, toRecordItem } from '../src/utils/foodDraft.js'
import { matchTfdaFood, tfdaUnitOptions } from '../src/services/tfdaFoodCatalog.js'
import { formatGrams, formatKcal } from '../src/utils/format.js'
import { bindings, click, componentUrl, mount, settle, textOf } from './vueHarness.js'

let fixture = 0

async function mountMatch(item) {
    const bindingKey = `__tfdaFoodMatchFixture${++fixture}`
    const calls = []
    globalThis[bindingKey] = {
        lookupTfdaNutrition: (request) => new Promise((resolve) => calls.push({
            request, resolve: (edibleGrams, energyKcal, crudeProteinG) => resolve({
                data: { ...request, edibleGrams, nutrition: { energyKcal, crudeProteinG } },
            }),
        })),
    }
    const { default: Component } = await import(await componentUrl('../src/components/food/TfdaFoodMatch.vue', {
        '../../api/index.js': bindings(bindingKey, ['lookupTfdaNutrition']),
    }))
    const { root, unmount } = mount(Component, { item })
    return { calls, root, close() { unmount(); delete globalThis[bindingKey] } }
}

async function waitForCalls(calls, count) {
    for (let attempt = 0; attempt < 80 && calls.length < count; attempt++) await delay(20)
    assert.equal(calls.length, count)
}

test('normalized aliases match one food; broad names show separate candidates and supported unit labels', () => {
    const rice = matchTfdaFood('　白 米 飯　').exact
    assert.equal(rice.id, 'A0550601')
    assert.equal(matchTfdaFood('  Plain White-Rice ').exact.id, rice.id)
    assert.deepEqual(matchTfdaFood('蓮藕').candidates.map(({ id }) => id), ['B0900202', 'B0900201'])
    assert.equal(matchTfdaFood('炒白飯').exact, null)
    assert.equal(matchTfdaFood('雞胸肉').exact, null)
    assert.deepEqual(tfdaUnitOptions({ unit: 'g' }, rice).map(({ label }) => label), ['g', 'Reference bowl (200 g cooked rice)'])
})

test('catalog presents one representative for related samples and keeps meaningful preparations separate', () => {
    const visible = catalog.items.filter((item) => !item.representativeId)
    const linked = visible.flatMap((item) => item.relatedSources ?? [])
    assert.equal(visible.length, 56)
    assert.equal(new Set(visible.map(({ label }) => label)).size, visible.length)
    assert.equal(linked.length, 11)
    assert.equal(new Set([...visible, ...linked].map(({ id }) => id)).size, 67)
    assert.equal(visible.every(({ aliases, label }) =>
        aliases.some((name) => /\p{Script=Han}/u.test(name)) && aliases.some((name) => /[a-z]/i.test(name)) &&
        !/\p{Script=Han}/u.test(label)), true)

    assert.equal(matchTfdaFood('Tea egg').exact.id, 'K0112101')
    assert.equal(matchTfdaFood('茶葉蛋平均值').exact, null)
    assert.deepEqual(matchTfdaFood('茶葉蛋平均值').candidates.map(({ id }) => id), ['K0112101'])
    assert.deepEqual(matchTfdaFood('沙拉筍塊').candidates.map(({ id }) => id), ['E1100101'])
    assert.deepEqual(matchTfdaFood('魩仔魚').candidates.map(({ id }) => id), ['J0400603', 'J0400601', 'J0400602'])
    assert.equal(matchTfdaFood('Small boiled whitebait').exact.id, 'J0400602')
    assert.deepEqual(matchTfdaFood('sliced almonds').candidates.map(({ id }) => id), ['C0110201'])
    assert.deepEqual(matchTfdaFood('goose').candidates.map(({ id }) => id), ['R7300501', 'R7300401'])
    assert.deepEqual(matchTfdaFood('peanuts').candidates.map(({ id }) => id), ['C1710101', 'C1700201'])
    assert.deepEqual(matchTfdaFood('滷蛋').candidates.map(({ id }) => id), ['K0120101', 'K0320101', 'K01206', 'K01208'])
})

test('fruit samples need confirmation and cooked queries do not suggest raw leafy greens', () => {
    assert.equal(matchTfdaFood('去皮香蕉').exact, null)
    assert.deepEqual(matchTfdaFood('banana').candidates.map(({ id }) => id), ['D0800401'])
    assert.deepEqual(matchTfdaFood('banana').candidates.map(({ label }) => label), ['Banana'])
    assert.deepEqual(matchTfdaFood('orange juice').candidates, [])
    assert.deepEqual(matchTfdaFood('香蕉乾').candidates, [])
    assert.equal(matchTfdaFood('生菠菜').exact.id, 'E5000101')
    assert.equal(matchTfdaFood('生菠菜').exact.label, 'Spinach (raw)')
    assert.equal(matchTfdaFood('菠菜').exact, null)
    assert.deepEqual(matchTfdaFood('菠菜').candidates.map(({ id }) => id), ['E5000101'])
    for (const cooked of ['炒菠菜', '煮菠菜', 'boiled bok choy', 'stir fry spinach']) {
        assert.deepEqual(matchTfdaFood(cooked), { exact: null, candidates: [] })
    }
    assert.equal(matchTfdaFood('未煮菠菜').exact.id, 'E5000101')
})

test('explicit preparation filters both exact and fuzzy matches before candidate selection', () => {
    const empty = { exact: null, candidates: [] }
    for (const name of ['raw egg', 'raw tea egg', '生雞蛋', '茶葉蛋（生）', 'cooked spinach', '熟菠菜',
        'raw banana', 'cooked banana', 'raw cooked egg']) {
        assert.deepEqual(matchTfdaFood(name), empty, name)
    }
    assert.deepEqual(matchTfdaFood('cooked egg').candidates.map(({ id }) => id), ['K0122101'])
    assert.deepEqual(matchTfdaFood('熟雞蛋').candidates.map(({ id }) => id), ['K0112101', 'K0122101'])
    assert.equal(matchTfdaFood('未煮菠菜').exact.id, 'E5000101')
    assert.ok(matchTfdaFood('花生').candidates.length)
})

test('reference bowls appear only on supported produce and include the portion preparation', () => {
    const cases = [
        ['banana', 'sliced'], ['Fuji apple', 'sliced'], ['watermelon', 'diced'],
        ['菠菜', 'raw'], ['cabbage', 'raw, shredded'],
    ]
    for (const [name, preparation] of cases) {
        const { candidates: [food] } = matchTfdaFood(name)
        assert.deepEqual(tfdaUnitOptions({ unit: 'g' }, food).map(({ label }) => label),
            ['g', `Reference bowl (250 mL, ${preparation})`])
    }
    const { candidates: [guava] } = matchTfdaFood('guava')
    assert.deepEqual(tfdaUnitOptions({ unit: 'g' }, guava).map(({ label }) => label), ['g'])
    assert.deepEqual(tfdaUnitOptions({ unit: 'g' }, matchTfdaFood('白飯').exact).map(({ label }) => label),
        ['g', 'Reference bowl (200 g cooked rice)'])
})

test('later responses cannot replace a newer portion or a manually entered nutrient', async () => {
    const item = reactive({ ...blankItem(), name: '白米飯', quantity: '0.5', unit: 'bowl' })
    const { calls, close } = await mountMatch(item)
    try {
        await waitForCalls(calls, 1)
        assert.deepEqual([calls[0].request.foodId, calls[0].request.quantity], ['A0550601', 0.5])
        item.quantity = '1'
        await waitForCalls(calls, 2)
        item.proteinG = '5.25'
        item.tfda.manual.proteinG = true
        calls[1].resolve(200, 366, 6.2)
        await settle()
        calls[0].resolve(100, 183, 3.1)
        await settle()
        assert.deepEqual([item.energyKcal, item.proteinG], ['366', '5.25'])
        item.name = '雞胸肉'
        await settle()
        assert.deepEqual([item.energyKcal, item.proteinG], ['', '5.25'])
        assert.equal(Object.hasOwn(toRecordItem(item), 'tfda'), false)
    } finally {
        close()
    }
})

test('changing a name invalidates a selected candidate and late results even for the same normalized name', async () => {
    const item = reactive({ ...blankItem(), name: 'egg', quantity: '55', unit: 'g' })
    const { calls, root, close } = await mountMatch(item)
    try {
        click(root, 'Poached chicken egg')
        await waitForCalls(calls, 1)
        calls[0].resolve(55, 80.85, 6.38)
        await settle()
        assert.deepEqual([item.energyKcal, item.proteinG], ['80.85', '6.38'])
        assert.deepEqual([toRecordItem(item).energyKcal, toRecordItem(item).proteinG], ['80.85', '6.38'])
        assert.deepEqual([formatKcal(80.85), formatGrams(6.38)], ['81', '6.4'])

        item.proteinG = '5.25'
        item.tfda.manual.proteinG = true
        item.quantity = '60'
        await waitForCalls(calls, 2)
        item.name = 'Egg'
        await settle()
        assert.equal(item.tfda.food, null)
        assert.equal(item.tfda.selection, null)
        assert.deepEqual([item.energyKcal, item.proteinG], ['', '5.25'])
        calls[1].resolve(60, 88.2, 6.96)
        await settle()
        assert.deepEqual([item.energyKcal, item.proteinG], ['', '5.25'])
        assert.match(textOf(root), /Choose the catalog food/)
    } finally {
        close()
    }
})

test('AI candidate selection waits for confirmation of an estimated portion', async () => {
    const item = reactive({
        ...blankItem(), name: '蓮藕', quantity: '100', unit: 'g', needsCheck: 'portion',
        ai: { name: '蓮藕' }, nameConfirmed: false,
    })
    const { calls, root, close } = await mountMatch(item)
    try {
        assert.match(textOf(root), /Choose the catalog food/)
        click(root, 'Cooked lotus root (peeled)')
        await settle()
        assert.equal(item.nameConfirmed, true)
        assert.equal(item.tfda.pending, false)
        assert.equal(item.energyKcal, '')
        confirmItemCheck(item)
        await waitForCalls(calls, 1)
        assert.equal(calls[0].request.foodId, 'B0900201')
        calls[0].resolve(100, 50, 1.1)
        await settle()
        assert.deepEqual([item.energyKcal, item.proteinG], ['50', '1.1'])
    } finally {
        close()
    }
})

test('manual and automatic modes can be selected repeatedly in the same food row', async () => {
    const item = reactive({ ...blankItem(), name: '白飯', quantity: '0.5', unit: 'bowl' })
    const { calls, root, close } = await mountMatch(item)
    try {
        await waitForCalls(calls, 1)
        calls[0].resolve(100, 183, 3.1)
        await settle()
        assert.match(textOf(root), /White rice/)
        assert.doesNotMatch(textOf(root), /白飯/)
        click(root, 'Use manual values')
        await settle()
        assert.deepEqual([item.energyKcal, item.proteinG], ['183', '3.1'])
        item.proteinG = '5.25'
        item.tfda.manual.proteinG = true
        click(root, 'Use automatic nutrition')
        await waitForCalls(calls, 2)
        assert.equal(item.proteinG, '5.25')
        calls[1].resolve(100, 183, 3.1)
        await settle()
        assert.equal(item.proteinG, '3.1')
        click(root, 'Use manual values')
        await settle()
        click(root, 'Use automatic nutrition')
        await waitForCalls(calls, 3)
        click(root, 'Use manual values')
        await settle()
        item.proteinG = '6'
        calls[2].resolve(100, 183, 3.1)
        await settle()
        assert.equal(item.proteinG, '6')
    } finally {
        close()
    }
})

test('reopening saved nutrition does not rematch or replace the snapshot', async () => {
    const item = reactive(draftFromItem({ id: 'saved', name: '白飯', quantity: 0.5, unit: 'bowl', energyKcal: 190, proteinG: 5.25 }))
    const { calls, close } = await mountMatch(item)
    try {
        await settle()
        assert.equal(item.tfda.pending, false)
        assert.equal(calls.length, 0)
        assert.deepEqual([item.energyKcal, item.proteinG], ['190', '5.25'])
    } finally {
        close()
    }
})
