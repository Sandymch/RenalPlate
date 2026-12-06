import assert from 'node:assert/strict'
import { test } from 'node:test'
import { setTimeout as delay } from 'node:timers/promises'
import { reactive } from 'vue'
import { blankItem, confirmItemCheck, draftFromItem, toRecordItem } from '../src/utils/foodDraft.js'
import { matchTfdaFood, tfdaUnitOptions } from '../src/services/tfdaFoodCatalog.js'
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
