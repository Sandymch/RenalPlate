import assert from 'node:assert/strict'
import { test } from 'node:test'
import { readFile } from 'node:fs/promises'
import { nextTick, reactive } from 'vue'
import { moduleUrl, componentUrl, mount, textOf, find, button, click, settle, bindings, glass } from './vueHarness.js'
import { ApiError, conflict } from '../src/api/errors.js'
import { emptyDietaryNeeds } from '../src/utils/dietaryNeeds.js'

test('Dietary Needs keeps the conflicting draft, refreshes without rewriting, and clears it on session change', async () => {
    const key = '__dietaryCardFixture'
    let watcher
    let session = {}
    let uid = 'user-a'
    let reads = 0
    let saved = emptyDietaryNeeds()
    let version = 0
    let loseResponse = false
    const writes = []
    const auth = {
        subscribeToSession(onChange) { watcher = onChange; watcher(uid); return () => { watcher = null } },
        captureSession() { const original = session; return { isCurrent: () => original === session } },
    }
    const dietaryNeeds = {
        async getDietaryNeeds() { reads++; return { data: saved, meta: { uid, dietaryNeedsVersion: version } } },
        async getAllergenCategories() { return { data: [] } },
        async putDietaryNeeds(draft, { expectedVersion }) {
            writes.push(draft)
            if (expectedVersion !== version) throw conflict('Dietary needs changed.')
            if (loseResponse) {
                loseResponse = false
                throw new ApiError({ code: 'OUTCOME_UNKNOWN', status: 503, message: 'The save could not be confirmed.' })
            }
            version++
            saved = { ...draft, updatedAt: new Date(0).toISOString() }
            return { data: { ...saved, updatedAt: null }, meta: { uid, dietaryNeedsVersion: version, refreshPending: true } }
        },
    }
    globalThis[key] = { auth, dietaryNeeds, dietaryNeedsApi: dietaryNeeds, ApiError }
    const chips = moduleUrl(`import { h } from ${JSON.stringify(import.meta.resolve('vue'))};
export default { props: ['groupLabel'], render() { return h('button', { onClick: () => this.$emit('update:modelValue', [{ label: 'Draft only' }]) }, this.groupLabel); } }`)
    const { default: Card } = await import(await componentUrl('../src/components/goals/DietaryNeedsCard.vue', {
        '../../api/index.js': bindings(key, ['auth', 'dietaryNeeds', 'dietaryNeedsApi', 'ApiError']),
        '../ui/GlassCard.vue': glass, '../ui/ChipSelect.vue': chips,
    }))
    const { root, unmount } = mount(Card)
    try {
        await settle()
        assert.match(textOf(root), /Not provided yet/)
        click(root, 'Edit')
        await nextTick()
        click(root, 'Foods to avoid')
        saved = { ...saved, avoidFoods: [{ label: 'Concurrent food' }] }
        version = 1
        const submit = () => find(root, (node) => node.type === 'form').props.onSubmit({ preventDefault() {} })
        await submit()
        await settle()
        assert.equal(button(root, 'Save dietary needs').props.disabled, true)
        await click(root, 'Load latest saved dietary needs')
        await settle()
        assert.match(textOf(root), /Concurrent food/)
        click(root, 'Confirm review of latest saved version')
        await nextTick()
        await submit()
        await settle()
        assert.deepEqual(writes[1].avoidFoods, [{ label: 'Draft only' }])
        assert.equal(writes[1].allergies.status, 'unanswered')
        assert.match(textOf(root), /Dietary needs saved/)
        const readsBeforeRefresh = reads
        await click(root, 'Refresh saved dietary needs')
        await settle()
        assert.equal(reads, readsBeforeRefresh + 1)
        assert.equal(writes.length, 2)

        click(root, 'Edit')
        await nextTick()
        click(root, 'Foods to avoid')
        loseResponse = true
        await submit()
        await settle()
        assert.ok(button(root, 'Retry the same save'))
        assert.equal(find(root, (node) => node.type === 'fieldset').props.disabled, true)
        await submit()
        await settle()
        assert.deepEqual(writes[3], writes[2])
        assert.match(textOf(root), /Dietary needs saved/)
        await click(root, 'Refresh saved dietary needs')
        await settle()

        for (const nextUid of ['user-a', 'user-b']) {
            click(root, 'Edit')
            await nextTick()
            click(root, 'Foods to avoid')
            session = {}
            uid = nextUid
            saved = emptyDietaryNeeds()
            version = 0
            watcher(uid)
            await settle()
            assert.doesNotMatch(textOf(root), /Draft only|Save dietary needs/)
            assert.match(textOf(root), /Not provided yet/)
        }
    } finally {
        unmount()
        delete globalThis[key]
    }
})

let reviewFixtureId = 0
async function withFoodReview(getDietaryNeeds, check) {
    const key = '__foodReviewFixture' + ++reviewFixtureId
    const route = reactive({ query: {} })
    const router = { push({ query }) { route.query = query } }
    const dietaryNeeds = { getDietaryNeeds }
    let epoch = 0
    let listener
    const auth = {
        account: { value: { uid: 'test-user' } },
        captureSession() { const version = epoch; return { isCurrent: () => version === epoch } },
        subscribeToSession(fn) { listener = fn; fn(auth.account.value.uid); return () => { listener = null } },
    }
    const switchUser = (uid) => {
        epoch++
        auth.account.value = { uid }
        listener(uid)
    }
    const writes = []
    const foodRecords = {
        async listFoodRecords() { return { data: { items: [] } } },
        async createFoodRecord(body) { writes.push(body); return { data: body } },
    }
    const goals = { async listGoalPlans() { return { data: { items: [], activePlanId: null } } } }
    globalThis[key] = {
        auth, dietaryNeeds, dietaryNeedsApi: dietaryNeeds, foodRecords, goals, goalApi: null, foodRecordApi: null, ApiError,
        useRoute: () => route, useRouter: () => router, onBeforeRouteLeave() {}, onBeforeRouteUpdate() {},
    }
    const originalWindow = globalThis.window
    globalThis.window = { addEventListener() {}, removeEventListener() {} }
    const reminders = moduleUrl('export const allowSampleRules = false; export async function loadReminderRules() { throw new Error("fixture unavailable") }')
    const recognition = moduleUrl('export const recognizer = {}, sampleScenario = null, SAMPLE_SCENARIOS = [], SAMPLE_SOURCE = null;')
    const editor = moduleUrl(`import { h } from ${JSON.stringify(import.meta.resolve('vue'))};
export default { props: ['items'], render() { return h('button', {
    onClick: () => this.$emit('update:items', [{ ...this.items[0], name: 'Rice', quantity: '1', unit: 'bowl' }]),
}, 'Enter test food'); } }`)
    const personal = await componentUrl('../src/components/food/PersonalReminders.vue')
    const { default: Flow } = await import(await componentUrl('../src/components/food/FoodEntryFlow.vue', {
        'vue-router': bindings(key, ['useRoute', 'useRouter', 'onBeforeRouteLeave', 'onBeforeRouteUpdate']),
        '../../api/index.js': bindings(key, ['auth', 'dietaryNeeds', 'dietaryNeedsApi', 'foodRecords', 'goals', 'goalApi', 'foodRecordApi', 'ApiError']),
        '../../services/reminders/index.js': reminders,
        '../../services/recognition/index.js': recognition,
        '../../services/explore/index.js': moduleUrl('export const findExploreItem = () => null;'),
        '../ui/GlassCard.vue': glass,
        './FoodItemsEditor.vue': editor,
        './PersonalReminders.vue': personal,
        './NutritionReview.vue': await componentUrl('../src/components/food/NutritionReview.vue', {
            './PersonalReminders.vue': personal,
            // Learn articles are read with import.meta.glob, which only Vite provides
            '../../services/learn/index.js': moduleUrl('export const learnArticles = []; export const articleForReminder = () => null;'),
        }),
    }))
    const { root, unmount } = mount(Flow, { date: '2026-11-29' })
    try {
        click(root, 'Enter test food')
        await settle()
        await click(root, 'Continue to nutrition review')
        await settle()
        await check({ root, writes, switchUser })
    } finally {
        unmount()
        delete globalThis[key]
        if (originalWindow === undefined) delete globalThis.window
        else globalThis.window = originalWindow
    }
}

test('Food Review renders availability failure and can save the meal without an allergy conclusion', async () => {
    await withFoodReview(async () => { throw new Error('offline') }, async ({ root, writes }) => {
        const text = textOf(root)
        assert.match(text, /Dietary needs could not be loaded right now/)
        assert.match(text, /Food reminders are unavailable right now/)
        assert.match(text, /Unable to check allergies and foods to avoid/)
        const reminder = 'Please check the ingredients yourself. No reminder does not mean a food is free from your recorded allergens or suitable for you.'
        assert.equal(text.split(reminder).length - 1, 1)
        assert.doesNotMatch(text, /Not seeing a reminder|A missing reminder/)
        assert.doesNotMatch(text, /recorded no known food allergies|allergy status is not recorded/)
        assert.equal(button(root, 'Confirm and save').props.disabled, false)
        await click(root, 'Confirm and save')
        assert.equal(writes.length, 1)
        assert.equal(writes[0].items[0].name, 'Rice')
    })
})

test('switching sessions clears matches and ignores delayed reads, including a same-UID login', async () => {
    let resolveLate
    let delayNext = false
    const read = async ({ expectedUid: uid }) => {
        if (delayNext) {
            delayNext = false
            return new Promise((resolve) => { resolveLate = resolve })
        }
        const data = emptyDietaryNeeds()
        if (uid === 'test-user') data.avoidFoods = [{ label: 'Rice' }]
        if (uid === 'unsure') data.allergies.status = 'unknown'
        return { data, meta: { uid } }
    }
    await withFoodReview(read, async ({ root, switchUser }) => {
        assert.match(textOf(root), /Foods you avoid/)
        assert.match(textOf(root), /allergy status is not recorded/)
        delayNext = true
        switchUser('delayed')
        await settle()
        assert.doesNotMatch(textOf(root), /Foods you avoid|recorded no known food allergies/)
        switchUser('unsure')
        await settle()
        assert.match(textOf(root), /not sure whether you have food allergies/)
        resolveLate({ data: { ...emptyDietaryNeeds(), avoidFoods: [{ label: 'Rice' }] }, meta: { uid: 'delayed' } })
        await settle()
        assert.doesNotMatch(textOf(root), /Foods you avoid|recorded no known food allergies/)
        delayNext = true
        switchUser('unsure')
        await settle()
        assert.doesNotMatch(textOf(root), /not sure whether you have food allergies/)
        switchUser('unsure')
        await settle()
        resolveLate({ data: { ...emptyDietaryNeeds(), avoidFoods: [{ label: 'Rice' }] }, meta: { uid: 'unsure' } })
        await settle()
        assert.match(textOf(root), /not sure whether you have food allergies/)
        assert.doesNotMatch(textOf(root), /Foods you avoid/)
    })
})

test('Dietary Needs uses its own toggle and keeps personal browser and Demo stores out of Firestore', async () => {
    const { MODE_KEY, PERSONAL_STORE_KEY } = await import('../src/prototype/dataScope.js')
    const { emptyStore } = await import('../src/api/migrateV1.js')
    const { memoryStorage } = await import('./helpers.js')
    const storage = memoryStorage()
    const data = emptyStore()
    data.dietaryNeeds.avoidFoods = [{ label: 'Local only' }]
    const personal = JSON.stringify(data)
    storage.setItem(PERSONAL_STORE_KEY, personal)
    const oldStorage = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')
    Object.defineProperty(globalThis, 'localStorage', { value: storage, configurable: true })
    const file = new URL('../src/api/index.js', import.meta.url)
    const source = await readFile(file, 'utf8')
    const modules = {
        './firebaseAuthApi.js': 'export const createFirebaseAuthApi = () => ({ available: true });',
        './firestoreDietaryNeedsApi.js': 'export const createFirestoreDietaryNeedsApi = () => ({ getDietaryNeeds: async () => { throw new Error("cloud read unavailable"); } });',
        './firestoreProfileApi.js': 'export const createFirestoreProfileApi = () => ({});',
        './firestoreGoalApi.js': 'export const createFirestoreGoalApi = () => ({});',
        './firestoreFoodApi.js': 'export const createFirestoreFoodApi = () => ({});',
    }
    let run = 0
    const load = (env) => import(moduleUrl(source
        .replaceAll('import.meta.env', JSON.stringify(env))
        .replace(/(['"])(\.[./][^'"]+\.js)\1/g, (_line, _quote, specifier) => JSON.stringify(
            modules[specifier] ? moduleUrl(modules[specifier]) : new URL(specifier, file).href,
        )) + '\n// fixture ' + ++run))
    try {
        const off = await load({})
        assert.equal(off.dietaryNeedsApi, null)
        assert.equal((await off.dietaryNeeds.getDietaryNeeds()).data.avoidFoods[0].label, 'Local only')
        await assert.rejects(load({ VITE_DIETARY_NEEDS_MODE: 'firestore' }), /require VITE_AUTH_MODE=firebase/)
        const enabled = { VITE_AUTH_MODE: 'firebase', VITE_DIETARY_NEEDS_MODE: 'firestore' }
        for (const url of [undefined, 'ftp://example.test', 'http://localhost:8000?private=1']) {
            await assert.rejects(load({ ...enabled, VITE_API_BASE_URL: url }), /valid HTTP/)
        }
        for (const additional of [{}, {
            VITE_PROFILE_MODE: 'firestore', VITE_GOAL_PLAN_MODE: 'firestore', VITE_FOOD_RECORD_MODE: 'firestore',
            VITE_API_BASE_URL: 'http://127.0.0.1:8000',
        }]) {
            const cloud = await load({ ...enabled, VITE_API_BASE_URL: 'http://127.0.0.1:8000', ...additional })
            assert.equal(cloud.dietaryNeedsApi, cloud.dietaryNeeds)
            await assert.rejects(cloud.dietaryNeeds.getDietaryNeeds(), /cloud read unavailable/)
            assert.equal(storage.getItem(PERSONAL_STORE_KEY), personal)
        }
        storage.setItem(MODE_KEY, 'demo')
        const demo = await load(enabled)
        assert.equal(demo.auth.available, false)
        assert.equal(demo.dietaryNeedsApi, null)
        assert.deepEqual((await demo.dietaryNeeds.getDietaryNeeds()).data.avoidFoods, [])
        await demo.dietaryNeeds.putDietaryNeeds({ avoidFoods: [{ label: 'Demo only' }] })
        assert.equal(storage.getItem(PERSONAL_STORE_KEY), personal)
    } finally {
        if (oldStorage) Object.defineProperty(globalThis, 'localStorage', oldStorage)
        else delete globalThis.localStorage
    }
})
