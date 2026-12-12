import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'
import { reactive, ref } from 'vue'
import { ApiError } from '../src/api/errors.js'
import { RecognitionError, canRetry, failureText } from '../src/services/recognition/errors.js'
import { moduleUrl, componentUrl, mount, textOf, find, button, click, settle, bindings, glass } from './vueHarness.js'

const uiGlobals = { addEventListener() {}, removeEventListener() {}, getElementById() {}, querySelector() {} }
const photoIds = ['p1', 'p2', 'p3']
const suggestion = (name) => ({
    name, estimatedGrams: { min: 100, max: 200 }, foodCandidates: [], portionDescription: 'A bowl',
    portionUncertainty: 'No scale', uncertainIngredients: [], photoIndex: 0,
})
const deferred = () => {
    let resolve
    const promise = new Promise((done) => { resolve = done })
    return { promise, resolve }
}

let fixtureCount = 0
async function liveFlow(t, recognize) {
    const name = '__recognitionFixture' + ++fixtureCount
    const route = reactive({ query: {} })
    const router = { push({ query }) { route.query = query }, replace({ query }) { route.query = query } }
    const handlers = []
    const revoked = []
    const calls = []
    let epoch = 0
    const auth = {
        account: ref({ uid: 'same-user' }),
        subscribeToSession(fn) { handlers.push(fn); fn('same-user'); return () => {} },
        captureSession() { const captured = epoch; return { isCurrent: () => captured === epoch } },
    }
    const switchSession = () => { epoch++; handlers.forEach((handler) => handler('same-user')) }
    const recognizer = {
        kind: 'live',
        recognize(photo, options) { calls.push({ photo, ...options }); return recognize(photo, options, calls) },
    }
    const saves = []
    const foodRecords = {
        async listFoodRecords() { return { data: { items: [] } } },
        async createFoodRecord(body) { saves.push(body); return { data: body } },
    }
    globalThis[name] = {
        auth, recognizer, sampleScenario: ref('sample'), SAMPLE_SCENARIOS: [], SAMPLE_SOURCE: '',
        canRetry, failureText, foodRecords, dietaryNeeds: { getDietaryNeeds: async () => ({ data: null }) },
        goals: { listGoalPlans: async () => ({ data: { items: [], activePlanId: null } }) },
        goalApi: null, foodRecordApi: null, dietaryNeedsApi: null, ApiError,
        useRoute: () => route, useRouter: () => router, onBeforeRouteLeave() {}, onBeforeRouteUpdate() {},
    }
    const prev = { window: globalThis.window, document: globalThis.document, revoke: URL.revokeObjectURL }
    globalThis.window = uiGlobals
    globalThis.document = uiGlobals
    URL.revokeObjectURL = (url) => revoked.push(url)
    t.after(() => {
        URL.revokeObjectURL = prev.revoke
        if (prev.window === undefined) delete globalThis.window
        else globalThis.window = prev.window
        if (prev.document === undefined) delete globalThis.document
        else globalThis.document = prev.document
        delete globalThis[name]
    })
    const vue = JSON.stringify(import.meta.resolve('vue'))
    const photos = moduleUrl(`import { h } from ${vue};
export default { render() { return h('button', { onClick: () => this.$emit('update:photos',
    ${JSON.stringify(photoIds.map((id) => ({ id, url: 'blob:' + id, thumbnail: 'should-not-save' })))}) }, 'Pick fixtures'); } }`)
    const editor = moduleUrl(`import { h } from ${vue};
export default { props: ['items', 'errors'], render() {
    const update = (items) => this.$emit('update:items', items)
    return h('div', [
        h('span', this.items.map((item) => item.name).join('|')),
        h('span', JSON.stringify(this.errors)),
        h('button', { onClick: () => update(this.items.slice(0, 1).map(item => ({ ...item,
            nameConfirmed: true, quantity: '1', unit: 'bowl' }))) }, 'Keep first'),
        h('button', { onClick: () => update(this.items.map(item => ({ ...item, name: 'Rice' }))) }, 'Shorten name'),
    ])
} }`)
    const recognition = bindings(name, ['recognizer', 'sampleScenario', 'SAMPLE_SCENARIOS', 'SAMPLE_SOURCE', 'canRetry', 'failureText'])
    const status = await componentUrl('../src/components/food/AnalysisStatus.vue', {
        '../../services/recognition/index.js': recognition,
    })
    const { default: Flow } = await import(await componentUrl('../src/components/food/FoodEntryFlow.vue', {
        'vue-router': bindings(name, ['useRoute', 'useRouter', 'onBeforeRouteLeave', 'onBeforeRouteUpdate']),
        '../../api/index.js': bindings(name, ['auth', 'dietaryNeeds', 'dietaryNeedsApi', 'foodRecords', 'goals', 'goalApi', 'foodRecordApi', 'ApiError']),
        '../../services/reminders/index.js': moduleUrl('export const loadReminderRules = async () => [], allowSampleRules = false;'),
        '../../services/recognition/index.js': recognition,
        '../../services/explore/index.js': moduleUrl('export const findExploreItem = () => null;'),
        '../ui/GlassCard.vue': glass,
        './PhotoStep.vue': photos, './FoodItemsEditor.vue': editor, './AnalysisStatus.vue': status,
    }))
    const { root, unmount } = mount(Flow, { method: 'photo', date: '2026-11-29' })
    return { root, calls, saves, revoked, switchSession, unmount }
}

test('three live photos: partial results, single retry, no candidate truncation, and save without photo data', async (t) => {
    const long = 'X'.repeat(81)
    const { root, calls, saves, unmount } = await liveFlow(t, async (photo, _options, attempts) => {
        if (photo.id === 'p2' && attempts.length === 2) throw new RecognitionError('service')
        if (photo.id === 'p1') return [suggestion(long), ...Array.from({ length: 10 }, (_, i) => suggestion('Food ' + i))]
        return [suggestion('From ' + photo.id)]
    })
    try {
        click(root, 'Pick fixtures')
        await settle()
        await click(root, 'Analyse photos')
        await settle()
        assert.deepEqual(calls.map(({ photo }) => photo.id), photoIds)
        assert.match(textOf(root), /Unable to analyse/)
        assert.match(textOf(root), /Food 9/)
        assert.match(textOf(root), /From p3/)
        assert.equal(button(root, 'Continue to nutrition review').props.disabled, true)
        await click(root, 'Try again')
        await settle()
        assert.deepEqual(calls.map(({ photo }) => photo.id), [...photoIds, 'p2'])
        assert.match(textOf(root), /From p2/)
        click(root, 'Keep first')
        await settle()
        await click(root, 'Continue to nutrition review')
        await settle()
        assert.match(textOf(root), /80 characters or fewer/)
        assert.match(textOf(root), new RegExp(long))
        click(root, 'Shorten name')
        await settle()
        await click(root, 'Continue to nutrition review')
        await settle()
        await click(root, 'Confirm and save')
        assert.equal(saves.length, 1)
        assert.deepEqual(saves[0].photos, [])
        assert.deepEqual(saves[0].items[0].photoIds, [])
        assert.equal(saves[0].items[0].quantity, '1')
        assert.equal(saves[0].items[0].energyKcal, '')
        assert.equal(saves[0].items[0].proteinG, '')
    } finally {
        unmount()
    }
})

test('live cancellation keeps ready suggestions, same-UID re-login clears the draft and blocks late results', async (t) => {
    const second = deferred()
    const next = deferred()
    let restarted = false
    const { root, calls, revoked, switchSession, unmount } = await liveFlow(t, (photo) => {
        if (restarted) return next.promise
        if (photo.id === 'p1') return Promise.resolve([suggestion('Ready p1')])
        return second.promise
    })
    try {
        click(root, 'Pick fixtures')
        await settle()
        const running = click(root, 'Analyse photos')
        await settle()
        click(root, 'Stop waiting')
        second.resolve([suggestion('Late')])
        await running
        await settle()
        assert.deepEqual(calls.map(({ photo }) => photo.id), ['p1', 'p2'])
        assert.equal(calls[1].signal.aborted, true)
        assert.match(textOf(root), /Ready p1/)
        assert.doesNotMatch(textOf(root), /Late/)
        assert.match(textOf(root), /server may still be analysing/)

        click(root, 'Edit photos')
        await settle()
        // A different photo set starts a new run.
        click(root, 'Pick fixtures')
        switchSession()
        await settle()
        assert.deepEqual(revoked, ['blob:p1', 'blob:p2', 'blob:p3'])
        restarted = true
        click(root, 'Pick fixtures')
        await settle()
        const pending = click(root, 'Analyse photos')
        await settle()
        switchSession()
        next.resolve([suggestion('Previous login')])
        await pending
        await settle()
        assert.doesNotMatch(textOf(root), /Previous login|Ready p1/)
        assert.equal(calls.length, 3)
        assert.equal(calls[2].signal.aborted, true)
        assert.equal(calls[2].session.isCurrent(), false)
    } finally {
        unmount()
    }
})

test('live picker re-encodes uploads as JPEG while sample picker generates its existing thumbnail', async (t) => {
    const name = '__photoPickerFixture'
    globalThis[name] = { foodRecordApi: null, storageCopy: { photos: '' } }
    const prev = { Image: globalThis.Image, document: globalThis.document }
    let canvasCalls = 0
    globalThis.Image = class {
        set src(_url) {
            this.naturalWidth = 2
            this.naturalHeight = 2
            this.onload()
        }
    }
    globalThis.document = { createElement: () => {
        canvasCalls++
        return {
            getContext: () => ({ drawImage() {} }),
            toDataURL: () => 'data:image/jpeg;base64,fixture',
            toBlob: (callback, type) => callback(new Blob(['converted photo'], { type })),
        }
    } }
    t.after(() => {
        delete globalThis[name]
        if (prev.Image === undefined) delete globalThis.Image
        else globalThis.Image = prev.Image
        if (prev.document === undefined) delete globalThis.document
        else globalThis.document = prev.document
    })
    const { default: PhotoStep } = await import(await componentUrl('../src/components/food/PhotoStep.vue', {
        '../../api/index.js': bindings(name, ['foodRecordApi']),
        '../../config/currentStorage.js': bindings(name, ['storageCopy']),
    }))
    for (const live of [true, false]) {
        const photos = reactive([])
        const { root, unmount } = mount(PhotoStep, { live, photos })
        try {
            const before = canvasCalls
            const input = find(root, (node) => node.props['data-testid'] === 'choose-input')
            input.props.onChange({ target: { files: [new File(['fixture'], 'x.png', { type: 'image/png' })] } })
            await settle()
            assert.equal(photos.length, 1)
            assert.equal(photos[0].thumbnail === null, live)
            assert.equal(canvasCalls - before, 1)
            assert.equal(photos[0].file.type, live ? 'image/jpeg' : 'image/png')
            if (live) assert.equal(await photos[0].file.text(), 'converted photo')
        } finally {
            for (const photo of photos) URL.revokeObjectURL(photo.url)
            unmount()
        }
    }
})

test('webcam capture supports retake and confirmation, and stops a stream granted after closing', async (t) => {
    const name = '__webcamFixture'
    globalThis[name] = { foodRecordApi: null, storageCopy: { photos: '' } }
    const pending = deferred()
    let stops = 0
    let request = 0
    const track = { stop() { stops++ }, addEventListener() {} }
    const stream = { getTracks: () => [track], getVideoTracks: () => [track] }
    const globals = {
        navigator: {
            userAgent: 'Desktop browser',
            mediaDevices: {
                async getUserMedia() {
                    request++
                    if (request === 1) return stream
                    if (request === 2) return pending.promise
                    throw new DOMException('Permission denied', 'NotAllowedError')
                },
            },
        },
        isSecureContext: true,
        Image: class {
            set src(_url) {
                this.naturalWidth = 640
                this.naturalHeight = 480
                this.onload()
            }
        },
        document: {
            createElement: () => ({
                getContext: () => ({ drawImage() {} }),
                toBlob: (callback, type) => callback(new Blob(['camera fixture'], { type })),
            }),
        },
    }
    for (const [key, value] of Object.entries(globals)) {
        const previous = Object.getOwnPropertyDescriptor(globalThis, key)
        Object.defineProperty(globalThis, key, { value, configurable: true })
        t.after(() => {
            if (previous) Object.defineProperty(globalThis, key, previous)
            else delete globalThis[key]
        })
    }
    t.after(() => { delete globalThis[name] })
    const { default: PhotoStep } = await import(await componentUrl('../src/components/food/PhotoStep.vue', {
        '../../api/index.js': bindings(name, ['foodRecordApi']),
        '../../config/currentStorage.js': bindings(name, ['storageCopy']),
    }))
    const photos = reactive([])
    const { root, unmount } = mount(PhotoStep, { live: true, photos })
    try {
        const opened = click(root, 'Open camera')
        await Promise.resolve()
        const video = find(root, (node) => node.type === 'video')
        Object.assign(video, { videoWidth: 640, videoHeight: 480, play: async () => video.props.onPlaying() })
        await opened
        await settle()
        assert.equal(video.srcObject, stream)
        await click(root, 'Capture')
        await settle()
        assert.equal(photos.length, 0)
        click(root, 'Retake')
        await settle()
        assert.ok(!video.props.hidden)
        await click(root, 'Capture')
        await settle()
        click(root, 'Use photo')
        await settle()
        assert.equal(photos[0].file.type, 'image/jpeg')
        assert.equal(stops, 1)

        const reopening = click(root, 'Open camera')
        await settle()
        click(root, 'Close camera')
        pending.resolve(stream)
        await reopening
        assert.equal(stops, 2)

        await click(root, 'Open camera')
        await settle()
        assert.match(textOf(root), /Camera access was blocked/)
        assert.equal(button(root, 'Upload photo').props.disabled, false)

        const input = find(root, (node) => node.props['data-testid'] === 'choose-input')
        input.props.onChange({
            target: { files: [new File(['HEIC fixture'], 'meal.HEIC', { type: 'image/heic' })] },
        })
        await settle()
        assert.equal(photos[1].file.name, 'meal.jpg')
        assert.equal(photos[1].mimeType, 'image/jpeg')
        assert.equal(photos[1].file.type, 'image/jpeg')
    } finally {
        for (const photo of photos) URL.revokeObjectURL(photo.url)
        unmount()
    }
})

test('no-food results offer manual logging and let the user reopen the photo picker', async (t) => {
    const { root, unmount } = await liveFlow(t, async () => { throw new RecognitionError('no-food') })
    try {
        click(root, 'Pick fixtures')
        await click(root, 'Analyse photos')
        await settle()
        assert.match(textOf(root), /No food detected/)
        assert.ok(button(root, 'Log food manually'))
        click(root, 'Retake or upload')
        await settle()
        assert.ok(button(root, 'Pick fixtures'))
    } finally {
        unmount()
    }
})

test('a live timeout pauses the queue and lets the user retry a skipped photo individually', async (t) => {
    const { root, calls, unmount } = await liveFlow(t, async (photo) => {
        if (photo.id === 'p1') throw new RecognitionError('timeout')
        return [suggestion(photo.id)]
    })
    try {
        click(root, 'Pick fixtures')
        await settle()
        await click(root, 'Analyse photos')
        await settle()
        assert.deepEqual(calls.map(({ photo }) => photo.id), ['p1'])
        assert.match(textOf(root), /took too long/)
        const retry = find(root, (node) => node.props['aria-label'] === 'Try photo 2 again')
        assert.ok(retry)
        await retry.props.onClick()
        await settle()
        assert.deepEqual(calls.map(({ photo }) => photo.id), ['p1', 'p2'])
    } finally {
        unmount()
    }
})

test('recognition mode defaults to sample independently of the data API and forces Demo to sample', async () => {
    const file = new URL('../src/services/recognition/index.js', import.meta.url)
    const source = await readFile(file, 'utf8')
    const modeFor = async (env, available = false, demo = false) => {
        const api = moduleUrl(`export const dataMode = '${demo ? 'demo' : 'personal'}', auth = { available: ${available} };`)
        const code = source.replaceAll('import.meta.env', JSON.stringify(env)).replace(/(['"])(\.[./][^'"]+\.js|vue)\1/g,
            (_match, _quote, specifier) => JSON.stringify(specifier.endsWith('/api/index.js') ? api
                : specifier === 'vue' ? import.meta.resolve('vue') : new URL(specifier, file).href))
        return (await import(moduleUrl(code))).recognizer.kind
    }
    assert.equal(await modeFor({ VITE_API_MODE: 'http' }), 'sample')
    assert.equal(await modeFor({ VITE_RECOGNITION_MODE: 'live' }, false, true), 'sample')
    await assert.rejects(modeFor({ VITE_RECOGNITION_MODE: 'live' }), /requires Firebase Auth/)
    await assert.rejects(modeFor({ VITE_RECOGNITION_MODE: 'live', VITE_API_BASE_URL: 'ftp://example.test' }, true), /valid HTTP/)
    assert.equal(await modeFor({ VITE_RECOGNITION_MODE: 'live', VITE_API_BASE_URL: 'http://127.0.0.1:8000' }, true), 'live')
})
