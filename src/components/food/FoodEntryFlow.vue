<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { onBeforeRouteLeave, onBeforeRouteUpdate, useRoute, useRouter } from 'vue-router'
import GlassCard from '../ui/GlassCard.vue'
import ConfirmDialog from '../ui/ConfirmDialog.vue'
import FoodItemsEditor from './FoodItemsEditor.vue'
import PersonalReminders from './PersonalReminders.vue'
import NutritionReview from './NutritionReview.vue'
import PhotoStep from './PhotoStep.vue'
import AnalysisStatus from './AnalysisStatus.vue'
import RepeatHint from './RepeatHint.vue'
import { recognizer, sampleScenario, SAMPLE_SCENARIOS, SAMPLE_SOURCE } from '../../services/recognition/index.js'
import { draftFromSuggestion, findRepeatGroups, reviewState } from '../../utils/suggestions.js'
import { loadReminderRules, allowSampleRules } from '../../services/reminders/index.js'
import { PHOTOS_NOT_AVAILABLE } from '../../config/storageCopy.js'
import { dietaryNeeds, dietaryNeedsApi, goals, goalApi, auth, foodRecords, foodRecordApi, ApiError } from '../../api/index.js'
import { blankItem, draftFromItem, markBasis, validateDraftItems, draftSignature, toRecordItem, exploreDraftItem } from '../../utils/foodDraft.js'
import { findExploreItem } from '../../services/explore/index.js'
import { CLOUD_FOOD_ITEM_LIMIT, validateFoodItem } from '../../utils/foodValidation.js'
import { localToday, isCalendarDate, isFutureDate } from '../../utils/dates.js'
import { formatLongDate, formatShortDate } from '../../utils/format.js'

/**
 * Add and edit flow on /meal-records (plan v2 C-8).
 *   add:  ?mode=new&method=manual|photo&step=…
 *   edit: ?edit=<record id>&step=…   (F5, A1 Decision 2)
 * Steps: [Photos (F6)] → Review foods & portions → Nutrition Review.
 * The draft lives in memory only; the saved record is replaced only by a successful save.
 * Leaving with changes asks first (D-070), including the browser Back button and closing
 * the tab. Editing keeps the date unless the user changes it on purpose (D-066).
 */
const props = defineProps({
    date: { type: String, required: true }, // local calendar date of the log (D-073)
    method: { type: String, default: 'manual' }, // 'manual' | 'photo' (add only)
    recordId: { type: String, default: null }, // set when editing a saved record
    exploreItemId: { type: String, default: null }, // method 'explore': the Explore food to add (DH-REC-001 §12)
})
const emit = defineEmits(['cancel', 'saved', 'deleted'])

const route = useRoute()
const router = useRouter()
let foodBinding = foodRecordApi?.capture()
let disposed = false
const foodCurrent = () => !disposed && (!foodRecordApi || Boolean(foodBinding?.session.isCurrent()))
const isEdit = computed(() => Boolean(props.recordId))

// ---- the draft ----
const entryDate = ref(props.date)
const isPhoto = !props.recordId && props.method === 'photo'
const livePhoto = isPhoto && recognizer.kind === 'live'
const photoEpoch = ref(0)
const hasItemLimit = Boolean(foodRecordApi || livePhoto)
// Add to Food Log from Explore (REC-D6): the existing review flow with one documented serving
// prefilled; nothing is saved before Confirm and save. Only items through the publication gate.
const isExplore = !props.recordId && props.method === 'explore'
const exploreSource = isExplore ? findExploreItem(String(props.exploreItemId ?? '')) : null
// the photo path starts with no food items: they come from the demo suggestions or the user
const items = ref(props.recordId || isPhoto ? [] : isExplore ? (exploreSource ? [exploreDraftItem(exploreSource)] : []) : [blankItem()])
const tfdaPending = computed(() => items.value.some((item) => item.tfda?.pending))
const photos = ref([]) // in memory for this draft only (D-075)
const signature = () => `${entryDate.value}|${photos.value.map((p) => p.id).join(',')}|${draftSignature(items.value)}`
const initialSignature = ref(signature())
const isDirty = computed(() => signature() !== initialSignature.value)

// ---- the saved record (edit) ----
const original = ref(null)
const originalPhotos = ref([])
const recordLoading = ref(Boolean(props.recordId))
const recordError = ref(isExplore && !exploreSource ? 'This food is not available in Explore.' : '')

async function loadRecord() {
    recordLoading.value = true
    recordError.value = ''
    try {
        const record = (await foodRecords.getFoodRecord(props.recordId, { binding: foodBinding })).data
        if (!foodCurrent()) return
        original.value = record
        originalPhotos.value = record.photos ?? []
        entryDate.value = record.date
        items.value = record.items.map(draftFromItem)
        initialSignature.value = signature()
        changingDate.value = false
        conflict.value = false
        saveError.value = ''
    } catch (error) {
        if (foodCurrent()) recordError.value = error instanceof ApiError ? error.message : 'This record could not be loaded.'
    } finally {
        if (foodCurrent()) recordLoading.value = false
    }
}

// Explore foods are saved as manual entries: the record contract has no Explore source yet (§12.6)
const recordMethod = computed(() => (isEdit.value ? original.value?.method ?? 'manual' : isExplore ? 'manual' : props.method))

// ---- validation ----
const attempted = ref(false)
const validation = computed(() => validateDraftItems(items.value))
const errors = computed(() => (attempted.value ? validation.value.errors : {}))
const checks = computed(() => (attempted.value ? validation.value.checks : {}))
const tooManyFoods = computed(() => hasItemLimit && items.value.length > CLOUD_FOOD_ITEM_LIMIT)
const problemCount = computed(() => Object.keys(errors.value).length + Object.keys(checks.value).length)

// ---- steps ----
const steps = computed(() => (!isEdit.value && props.method === 'photo'
    ? [{ key: 'photos', label: 'Photos' }, { key: 'items', label: 'Foods & portions' }, { key: 'review', label: 'Nutrition review' }]
    : [{ key: 'items', label: 'Foods & portions' }, { key: 'review', label: 'Nutrition review' }]))
const step = computed(() => (steps.value.some((s) => s.key === route.query.step) ? route.query.step : steps.value[0].key))
const reminderRules = ref([])
const remindersUnavailable = ref(false)
watch(step, async (current, _, onCleanup) => {
    reminderRules.value = []
    remindersUnavailable.value = false
    if (current !== 'review') return
    let active = true
    onCleanup(() => { active = false })
    try {
        const rules = await loadReminderRules()
        if (active) reminderRules.value = rules
    } catch {
        if (active) remindersUnavailable.value = true
    }
}, { immediate: true })
const stepIndex = computed(() => steps.value.findIndex((s) => s.key === step.value))

const title = computed(() => (isEdit.value ? 'Edit record' : props.method === 'photo' ? 'Food photo' : isExplore ? 'Add from Explore' : 'Manual log'))
const dateLabel = computed(() => formatLongDate(entryDate.value))
const subtitle = computed(() => (isEdit.value ? `Logged for ${dateLabel.value}` : `For ${dateLabel.value}`))

const summary = ref(null)

// ---- explicit date change while editing (D-066) ----
const today = localToday()
const changingDate = ref(false)
const dateInput = ref(null)
const dateMoved = computed(() => isEdit.value && original.value && entryDate.value !== original.value.date)

async function startDateChange() {
    changingDate.value = true
    await nextTick()
    dateInput.value?.focus()
}

function onDateInput(event) {
    const value = event.target.value
    if (isCalendarDate(value) && !isFutureDate(value, today)) entryDate.value = value
}

function keepOriginalDate() {
    entryDate.value = original.value.date
    changingDate.value = false
}

// Read only the active session's existing Dietary Needs. A slow or failed
// lookup never holds up the meal. Discard late results even for same-UID sign-ins.
const needs = ref(null)
const needsUnavailable = ref(false)
const sessionEpoch = ref(0)
watch([step, sessionEpoch], async ([current], _, onCleanup) => {
    needs.value = null
    needsUnavailable.value = false
    if (current === 'photos' || !foodCurrent()) return
    let active = true
    onCleanup(() => { active = false })
    const uid = auth.account?.value?.uid
    let session
    try {
        if (dietaryNeedsApi) {
            if (!uid) {
                needsUnavailable.value = true
                return
            }
            session = auth.captureSession(uid)
        }
        const result = await dietaryNeeds.getDietaryNeeds(session ? { expectedUid: uid, session } : undefined)
        if (!active || !foodCurrent() || (session && !session.isCurrent())) return
        const data = result?.data
        if (!Array.isArray(data?.allergies?.items) || !Array.isArray(data?.avoidFoods)
            || (session && result.meta?.uid && result.meta.uid !== uid)) {
            needsUnavailable.value = true
            return
        }
        needs.value = data
    } catch {
        if (active && foodCurrent()) needsUnavailable.value = true
    }
}, { immediate: true, flush: 'sync' })

// Saved records and goal for the Nutrition Review.
const context = ref({ loading: true, error: '', records: [], plan: null })

let contextRevision = 0
async function loadContext() {
    const revision = ++contextRevision
    const uid = auth.account?.value?.uid
    const isCurrent = () => foodCurrent() && revision === contextRevision
        && (!goalApi || auth.isCurrentAccount(uid))
    if (goalApi && !uid) return
    context.value = { ...context.value, loading: true, error: '' }
    try {
        const dates = [...new Set([entryDate.value, original.value?.date].filter(Boolean))]
        const [lists, g] = await Promise.all([
            Promise.all(dates.map((date) => foodRecords.listFoodRecords({ date }))),
            goals.listGoalPlans(),
        ])
        if (!isCurrent()) return
        context.value = {
            loading: false, error: '',
            records: lists.flatMap((r) => r.data.items),
            plan: g.data.items.find((p) => p.id === g.data.activePlanId) ?? null,
        }
    } catch (error) {
        if (!isCurrent()) return
        context.value = { ...context.value, loading: false,
            error: error instanceof ApiError ? error.message : 'The review could not be loaded.' }
    }
}

if (goalApi || dietaryNeedsApi) {
    let initialized = false
    const stop = auth.subscribeToSession(() => {
        if (!initialized) {
            initialized = true
            return
        }
        sessionEpoch.value++
        const hadContextRequest = contextRevision > 0
        contextRevision++
        context.value = { loading: true, error: '', records: [], plan: null }
        if (hadContextRequest && step.value === 'review') void loadContext()
    })
    onBeforeUnmount(stop)
}

// ---- photo path (DH-SPEC-001 §9, §10; DH-SPEC-002 §3, §4; D-133) ----
// One request per photo, in order. Suggestions are added as each photo finishes; the user can
// review them while the rest are analysed. Cancel stops waiting and ignores late answers (the
// remote job may still finish; the app does not claim it stopped).
const isSample = recognizer.kind === 'sample'
const analysis = ref(null) // { statuses: { photoId: { state, kind?, count? } } }
const analysing = ref(false)
const analysisNote = ref('')
let runId = 0
let controller = null
let suggestedFor = null // photo ids the current suggestions were made for
let suggestedSignature = null // the item list right after the suggestions arrived
const photoError = ref('')
const confirmReplace = ref(null)

const photoIds = () => photos.value.map((p) => p.id).join(',')
const goToItems = () => router.push({ query: { ...route.query, step: 'items' } })
const setStatus = (photoId, status) => { analysis.value.statuses = { ...analysis.value.statuses, [photoId]: status } }

function captureRecognitionSession() {
    if (!livePhoto) return null
    const uid = auth.account.value?.uid
    try {
        return auth.captureSession(uid)
    } catch {
        photoError.value = 'Sign in again to analyse your photos.'
        return null
    }
}

async function analysePhotos() {
    photoError.value = ''
    analysisNote.value = ''
    if (!photos.value.length) {
        photoError.value = 'Add at least one photo, or enter your food manually.'
        return
    }
    const session = captureRecognitionSession()
    if (livePhoto && !session) return
    // same photos as last time: keep the list the user is working on
    if (suggestedFor === photoIds() && items.value.length) return goToItems()
    // new photos, but the user already edited the list: ask before replacing it
    const edited = items.value.length && draftSignature(items.value) !== suggestedSignature
    if (edited) {
        const replace = await confirmReplace.value?.ask()
        if (session && !session.isCurrent()) return
        if (!replace) return goToItems()
    }
    items.value = []
    resolvedRepeats.value = []
    removedRepeat.value = null
    suggestedFor = photoIds()
    analysis.value = { statuses: Object.fromEntries(photos.value.map((p) => [p.id, { state: 'waiting' }])) }
    await run(photos.value.map((photo, i) => ({ photo, number: i + 1 })), session)
}

async function retryPhoto(photoId) {
    const i = photos.value.findIndex((p) => p.id === photoId)
    if (i === -1 || analysing.value) return
    const session = captureRecognitionSession()
    if (livePhoto && !session) return
    await run([{ photo: photos.value[i], number: i + 1 }], session)
}

async function run(targets, session) {
    if (!foodCurrent()) return
    const id = ++runId
    const isCurrent = () => id === runId && foodCurrent() && (!session || session.isCurrent())
    controller?.abort()
    controller = new AbortController()
    const { signal } = controller
    analysing.value = true
    targets.forEach(({ photo }) => setStatus(photo.id, { state: 'waiting' }))
    for (const { photo, number } of targets) {
        if (!isCurrent()) return
        setStatus(photo.id, { state: 'analysing' })
        try {
            const found = await recognizer.recognize(photo, { signal, session, photoNumber: number })
            if (!isCurrent()) return // cancelled or replaced: a late answer never touches the draft
            // the model sees one photo at a time (photoIndex 0); map to the real photo here
            items.value.push(...found.map((s) => draftFromSuggestion(s, photo, number)))
            suggestedSignature = draftSignature(items.value)
            setStatus(photo.id, { state: 'ready', count: found.length })
            attempted.value = false
            if (step.value === 'photos') goToItems()
        } catch (error) {
            if (!isCurrent()) return
            setStatus(photo.id, { state: 'failed', kind: error?.kind ?? 'service' })
            if (livePhoto && ['sign-in', 'timeout'].includes(error?.kind)) {
                for (const [photoId, status] of Object.entries(analysis.value.statuses)) {
                    if (status.state === 'waiting') setStatus(photoId, { state: 'cancelled' })
                }
                break
            }
        }
    }
    if (id === runId) analysing.value = false
}

function cancelAnalysis() {
    runId += 1
    controller?.abort()
    analysing.value = false
    for (const [photoId, status] of Object.entries(analysis.value?.statuses ?? {})) {
        if (status.state === 'waiting' || status.state === 'analysing') setStatus(photoId, { state: 'cancelled' })
    }
    analysisNote.value = livePhoto
        ? 'Stopped waiting. The server may still be analysing the current photo. Completed suggestions are kept.'
        : items.value.length
        ? 'Analysis cancelled. The suggestions that were ready are kept.'
        : 'Analysis cancelled. You can try again or enter your food manually.'
}

if (livePhoto) {
    let initialized = false
    const stop = auth.subscribeToSession((uid) => {
        if (!initialized) {
            initialized = true
            return
        }
        runId++
        contextRevision++
        controller?.abort()
        if (foodRecordApi) foodBinding = uid ? foodRecordApi.capture() : null
        for (const photo of photos.value) URL.revokeObjectURL(photo.url)
        photos.value = []
        photoEpoch.value++
        items.value = []
        resolvedRepeats.value = []
        removedRepeat.value = null
        suggestedFor = null
        suggestedSignature = ''
        analysis.value = null
        analysing.value = false
        analysisNote.value = ''
        photoError.value = ''
        initialSignature.value = signature()
        saving.value = false
        saveError.value = ''
        pendingSave = undefined
        retryingSave.value = false
        nameCheck.value = false
        if (step.value !== 'photos') router.replace({ query: { ...route.query, step: 'photos' } })
    })
    onBeforeUnmount(stop)
}

/** Skip or leave the analysis and type the foods (photos stay with the draft). */
function addFoodsYourself() {
    if (analysing.value) cancelAnalysis()
    if (!items.value.length) items.value = [blankItem()]
    goToItems()
}

// ---- possible repeats across photos (DH-SPEC-002 §3): Keep both / Remove one, never combine ----
const resolvedRepeats = ref([]) // signatures the user answered; a changed name or list shows it again
const removedRepeat = ref(null) // { item, index } for Undo
const repeatGroups = computed(() => findRepeatGroups(items.value)
    .filter((g) => !resolvedRepeats.value.includes(g.signature))
    .map((g) => ({
        signature: g.signature,
        items: g.keys.map((key) => {
            const item = items.value.find((it) => it.key === key)
            return { key, name: item.name.trim(), photoNumber: item.ai.photoNumber }
        }),
    })))

function keepRepeats(signature) {
    resolvedRepeats.value = [...resolvedRepeats.value, signature]
    nextTick(() => document.getElementById('foods-heading')?.focus())
}

async function removeRepeat(key) {
    const index = items.value.findIndex((it) => it.key === key)
    if (index === -1) return
    const [item] = items.value.splice(index, 1)
    removedRepeat.value = { item, index }
    await nextTick()
    document.getElementById('undo-remove')?.focus()
}

async function undoRemove() {
    const { item, index } = removedRepeat.value
    items.value.splice(Math.min(index, items.value.length), 0, item)
    removedRepeat.value = null
    await nextTick()
    document.getElementById(`food-${item.key}-name`)?.focus()
}

// grey "one more check" before Nutrition Review: an AI name the user has not confirmed (§4.3)
const unconfirmedNames = computed(() => items.value.filter((it) => reviewState(it) === 'name').length)
const nameCheck = ref(false)

/** "Camera not working": switch to the Manual log path, keeping the date (v0.1 §2.4). */
function switchToManual() {
    router.push({ query: { date: entryDate.value, mode: 'new', method: 'manual', ...(route.query.from ? { from: route.query.from } : {}) } })
}

function backToPhotos() {
    router.push({ query: { ...route.query, step: 'photos' } })
}

function editFailedPhotos() {
    analysis.value = null
    analysisNote.value = ''
    photoError.value = ''
}

const photoRefs = () => photos.value.map((p) => ({
    id: p.id, status: 'preview_only', storageRef: null,
    mimeType: p.mimeType, sizeBytes: p.sizeBytes, width: p.width, height: p.height, addedAt: p.addedAt,
    thumbnail: p.thumbnail ?? null, // small device preview (D-082)
}))

// the draft as numbers, the way it will be saved (empty stays null, 0 stays 0)
const reviewItems = computed(() => items.value.map((d, i) => ({ ...validateFoodItem(d, i).value, key: d.key })))

// ---- save ----
const saving = ref(false)
const saveError = ref('')
const conflict = ref(false)
const saveErrorEl = ref(null)
const conflictRecord = ref(null)
const retryingSave = ref(false)
let pendingSave
let pendingDelete

function outcomeUnknown(error) {
    return ['aborted', 'cancelled', 'deadline-exceeded', 'internal', 'unavailable', 'unknown'].includes(error?.code)
}


async function save() {
    if (saving.value || !foodCurrent() || (foodRecordApi && conflict.value)
        || (livePhoto && (analysing.value || tooManyFoods.value || !items.value.length
            || Object.keys(validation.value.errors).length || Object.keys(validation.value.checks).length || unconfirmedNames.value))) return
    const epoch = photoEpoch.value
    const saveIsCurrent = () => foodCurrent() && photoEpoch.value === epoch
    saving.value = true
    saveError.value = ''
    conflict.value = false
    try {
        const body = {
            date: entryDate.value,
            method: recordMethod.value,
            items: items.value.map((item) => toRecordItem(livePhoto ? { ...item, photoIds: [] } : item)),
            ...(foodRecordApi ? {} : { photos: isEdit.value ? originalPhotos.value : livePhoto ? [] : photoRefs() }),
        }
        if (foodRecordApi && !pendingSave) {
            const operation = await foodRecordApi.prepare(body, { binding: foodBinding, original: original.value })
            if (!saveIsCurrent()) return
            pendingSave = operation
        }
        const response = isEdit.value
            ? await foodRecords.updateFoodRecord(props.recordId, body, { expectedVersion: original.value.version, operation: pendingSave })
            : await foodRecords.createFoodRecord(body, { operation: pendingSave })
        if (!saveIsCurrent()) return
        pendingSave = null
        retryingSave.value = false
        allowLeave = true
        emit('saved', response.data, {
            edited: isEdit.value,
            movedFrom: dateMoved.value ? original.value.date : null,
            thumbnailsSkipped: Boolean(response.thumbnailsSkipped),
        })
    } catch (error) {
        if (!saveIsCurrent()) return
        const uncertain = Boolean(foodRecordApi && pendingSave && outcomeUnknown(error))
        retryingSave.value = uncertain
        if (!uncertain) pendingSave = null
        conflict.value = error instanceof ApiError && error.status === 409
        const fields = Object.values(error.fieldErrors ?? {}).flat().join(' ')
        saveError.value = uncertain
            ? 'The save could not be confirmed. Retry to check the same submission.'
            : fields || (error instanceof ApiError ? error.message : 'Saving failed. Try again.')
        await nextTick()
        if (saveIsCurrent()) saveErrorEl.value?.focus()
    } finally {
        if (saveIsCurrent()) saving.value = false
    }
}

async function reloadRecord() {
    if (!foodRecordApi) {
        await loadRecord()
        router.replace({ query: { ...route.query, step: 'items' } })
        return
    }
    try {
        const result = await foodRecordApi.getFoodRecord(props.recordId, { binding: foodBinding })
        if (foodCurrent()) conflictRecord.value = result.data
    } catch {
        if (foodCurrent()) {
            const message = 'The saved record could not be loaded. Your changes are still here.'
            if (step.value === 'review') saveError.value = message
            else deleteError.value = message
        }
    }
}

async function reviewAgainstLatest() {
    if (!conflictRecord.value || !foodCurrent()) return
    const matchesSavedDate = entryDate.value === original.value.date
    original.value = conflictRecord.value
    if (matchesSavedDate) entryDate.value = original.value.date
    conflictRecord.value = null
    conflict.value = false
    deleteError.value = ''
    saveError.value = ''
    await loadContext()
}

// ---- delete (D-066) ----
const confirmDelete = ref(null)
const deleting = ref(false)
const deleteError = ref('')
const retryingDelete = ref(false)

async function deleteRecord() {
    if (deleting.value || !foodCurrent() || (foodRecordApi && conflict.value)) return
    deleteError.value = ''
    if (!pendingDelete && (await confirmDelete.value?.ask()) !== true) return
    if (!foodCurrent()) return
    deleting.value = true
    try {
        const options = pendingDelete ?? {
            binding: foodBinding, expectedVersion: original.value.version, date: original.value.date,
        }
        const result = await foodRecords.deleteFoodRecord(props.recordId, options)
        if (!foodCurrent()) return
        pendingDelete = null
        retryingDelete.value = false
        allowLeave = true
        emit('deleted', result?.data ?? { id: props.recordId, date: original.value.date })
    } catch (error) {
        if (!foodCurrent()) return
        if (foodRecordApi && outcomeUnknown(error)) {
            retryingDelete.value = true
            pendingDelete = { binding: foodBinding, expectedVersion: original.value.version, date: original.value.date, allowMissing: true }
            deleteError.value = 'Deletion could not be confirmed. Retry to check the same record.'
        } else {
            pendingDelete = null
            retryingDelete.value = false
            conflict.value = Boolean(foodRecordApi && error.status === 409)
            deleteError.value = error instanceof ApiError ? error.message : 'The record could not be deleted. Try again.'
        }
    } finally {
        if (foodCurrent()) deleting.value = false
    }
}

// ---- moving between steps ----
async function continueToReview() {
    if (tooManyFoods.value || tfdaPending.value || !foodCurrent() || ((foodRecordApi || livePhoto) && analysing.value) || (foodRecordApi && retryingDelete.value)) return
    if (unconfirmedNames.value) {
        nameCheck.value = true
        await nextTick()
        document.getElementById('name-check')?.focus()
        return
    }
    nameCheck.value = false
    attempted.value = true
    const { errors: e, checks: c } = validation.value
    if (Object.keys(e).length || Object.keys(c).length) {
        await nextTick()
        // move focus to the first field that needs attention; the summary is announced
        const first = document.querySelector('.items-editor [aria-invalid="true"], .items-editor .prompt button, .items-editor .check-banner button')
        if (first) first.focus()
        else summary.value?.focus()
        return
    }
    // the values are now confirmed for these portions (D-064)
    items.value.forEach(markBasis)
    attempted.value = false
    saveError.value = ''
    loadContext()
    router.push({ query: { ...route.query, step: 'review' } })
}

function backToItems() {
    if (retryingSave.value || saving.value) return
    router.push({ query: { ...route.query, step: 'items' } })
}

// a reload loses the in-memory draft (and photos), so a deep link restarts at the first step
onMounted(() => {
    if (step.value !== steps.value[0].key) router.replace({ query: { ...route.query, step: steps.value[0].key } })
    if (props.recordId) loadRecord()
    window.addEventListener('beforeunload', onBeforeUnload)
})
onBeforeUnmount(() => {
    disposed = true
    contextRevision++
    runId += 1 // late recognition answers are ignored once the flow is gone
    controller?.abort()
    window.removeEventListener('beforeunload', onBeforeUnload)
    photos.value.forEach((p) => URL.revokeObjectURL(p.url))
})

function onBeforeUnload(event) {
    if (foodCurrent() && isDirty.value) {
        event.preventDefault()
        event.returnValue = ''
    }
}

// ---- leaving the flow with unsaved changes (D-070) ----
const confirmDiscard = ref(null)
let allowLeave = false

async function guard(to) {
    const leavingFlow = to.name !== route.name || to.query.mode !== route.query.mode ||
        to.query.method !== route.query.method || to.query.edit !== route.query.edit
    if (!foodCurrent()) return true
    if (!leavingFlow && retryingSave.value && to.query.step !== 'review') return false
    if (!leavingFlow || allowLeave || !isDirty.value) return true
    return (await confirmDiscard.value?.ask()) === true
}
onBeforeRouteUpdate(guard)
onBeforeRouteLeave(guard)
</script>

<template>
    <div class="entry-flow">
        <GlassCard :icon="isEdit ? 'pi-file-edit' : (isPhoto ? 'pi-camera' : isExplore ? 'pi-compass' : 'pi-pencil')" :title="title" :subtitle="subtitle">
            <p v-if="recordLoading" class="info-bar" role="status">
                <i class="pi pi-spin pi-spinner" aria-hidden="true"></i>
                <span>Loading this record…</span>
            </p>
            <div v-else-if="recordError" class="info-bar info-bar--error" role="alert">
                <i class="pi pi-exclamation-circle" aria-hidden="true"></i>
                <span>{{ recordError }}</span>
                <button class="secondary" type="button" @click="emit('cancel')">{{ isExplore ? 'Back to Explore' : 'Back to Food Log' }}</button>
            </div>

            <template v-else>
                <ol class="stepper" aria-label="Steps">
                    <li v-for="(s, i) in steps" :key="s.key" :class="['stepper__step', { 'is-current': i === stepIndex, 'is-done': i < stepIndex }]"
                        :aria-current="i === stepIndex ? 'step' : undefined">
                        <span class="stepper__num" aria-hidden="true">{{ i + 1 }}</span>
                        <span>{{ s.label }}</span>
                    </li>
                </ol>

                <template v-if="step === 'photos'">
                    <h2 class="step-title">Photos</h2>
                    <AnalysisStatus v-if="analysing || (analysis && !items.length && Object.values(analysis.statuses).some((x) => x.state === 'failed'))"
                        :photos="photos" :live="livePhoto" :statuses="analysis.statuses" :running="analysing"
                        @cancel="cancelAnalysis" @retry="retryPhoto" @manual="addFoodsYourself" @edit-photos="editFailedPhotos" />
                    <template v-else>
                        <PhotoStep :key="photoEpoch" v-model:photos="photos" :live="livePhoto" @manual="switchToManual" />

                        <div v-if="isSample" class="demo-scenario">
                            <label class="demo-scenario__label" for="demo-scenario">Test scenario</label>
                            <select id="demo-scenario" v-model="sampleScenario" aria-describedby="demo-scenario-hint">
                                <option v-for="d in SAMPLE_SCENARIOS" :key="d.code" :value="d.code">{{ d.label }}</option>
                            </select>
                            <p id="demo-scenario-hint" class="demo-scenario__hint">
                                For testing only. Live photo analysis is not connected yet, so every photo gets the same saved sample result.
                            </p>
                        </div>
                    </template>

                    <p v-if="photoError" class="field-error" role="alert">{{ photoError }}</p>
                    <div v-if="analysisNote && !analysing" class="info-bar" role="status">
                        <i class="pi pi-info-circle" aria-hidden="true"></i>
                        <span>{{ analysisNote }}</span>
                        <button class="secondary" type="button" @click="addFoodsYourself">Enter food manually</button>
                    </div>
                </template>

                <template v-else-if="step === 'items'">
                    <ul v-if="photos.length" class="photo-strip" aria-label="Your photos">
                        <li v-for="(photo, i) in photos" :key="photo.id"><img :src="photo.url" :alt="`Food photo ${i + 1}`" width="56" height="56"></li>
                        <li><button class="link-button" type="button" @click="backToPhotos">Edit photos</button></li>
                    </ul>
                    <template v-else-if="isEdit && original?.photos?.length">
                        <ul v-if="original.photos.some((p) => p.url)" class="photo-strip" aria-label="Photos of this record">
                            <li v-for="(photo, i) in original.photos" :key="photo.id">
                                <img v-if="photo.url" :src="photo.url" :alt="`Food photo ${i + 1}`" width="56" height="56">
                                <span v-else class="photo-strip__missing" :aria-label="`Photo ${i + 1} preview not available`"><i class="pi pi-image" aria-hidden="true"></i></span>
                            </li>
                        </ul>
                        <p v-else class="photo-strip__stored">
                            <i class="pi pi-image" aria-hidden="true"></i>
                            {{ original.photos.length }} {{ original.photos.length === 1 ? 'photo' : 'photos' }}. {{ PHOTOS_NOT_AVAILABLE }}
                        </p>
                    </template>

                    <AnalysisStatus v-if="analysis && (analysing || Object.values(analysis.statuses).some((x) => x.state === 'failed' || x.state === 'cancelled'))"
                        compact :photos="photos" :live="livePhoto" :statuses="analysis.statuses" :running="analysing"
                        @cancel="cancelAnalysis" @retry="retryPhoto" @manual="addFoodsYourself" />
                    <p v-if="isSample && items.some((it) => it.ai)" class="demo-banner">
                        <span class="tag tag--demo">{{ SAMPLE_SOURCE.label }}</span>
                        {{ SAMPLE_SOURCE.note }} Check, rename or remove each suggestion before saving.
                    </p>
                    <p v-if="analysisNote && !analysing" class="info-bar" role="status">
                        <i class="pi pi-info-circle" aria-hidden="true"></i>
                        <span>{{ analysisNote }}</span>
                    </p>

                    <div v-if="isEdit" class="date-row">
                        <template v-if="!changingDate">
                            <span class="date-row__label">Log date</span>
                            <span class="date-row__value">{{ dateLabel }}</span>
                            <button class="link-button" type="button" @click="startDateChange">Change date</button>
                        </template>
                        <template v-else>
                            <label class="date-row__label" for="edit-log-date">Log date</label>
                            <input id="edit-log-date" ref="dateInput" type="date" :value="entryDate" :max="today"
                                aria-describedby="edit-log-date-hint" @change="onDateInput">
                            <button class="link-button" type="button" @click="keepOriginalDate">Keep original date</button>
                            <p id="edit-log-date-hint" class="date-row__hint">
                                {{ dateMoved ? `This record will move from ${formatLongDate(original.date)}. Both days' totals will update.` : 'Pick a past date or today.' }}
                            </p>
                        </template>
                    </div>

                    <!-- Explore: the user confirms the date the food was eaten (§12.1) -->
                    <div v-if="isExplore" class="date-row">
                        <label class="date-row__label" for="explore-log-date">Date eaten</label>
                        <input id="explore-log-date" type="date" :value="entryDate" :max="today" aria-describedby="explore-log-date-hint" @change="onDateInput">
                        <p id="explore-log-date-hint" class="date-row__hint">Pick a past date or today.</p>
                    </div>

                    <h2 id="foods-heading" class="step-title" tabindex="-1">Review foods &amp; portions</h2>

                    <RepeatHint v-for="g in repeatGroups" :key="g.signature" :group="g" @keep="keepRepeats" @remove="removeRepeat" />
                    <p v-if="removedRepeat" class="info-bar undo-bar" role="status">
                        <span>Removed Photo {{ removedRepeat.item.ai?.photoNumber }} suggestion · {{ removedRepeat.item.name.trim() }}.</span>
                        <button id="undo-remove" class="secondary" type="button" @click="undoRemove">Undo</button>
                    </p>
                    <div v-if="nameCheck && unconfirmedNames" id="name-check" class="review-check" role="alert" tabindex="-1">
                        <p class="review-check__heading">One more check</p>
                        <p>Review the remaining details before saving your food: confirm or change {{ unconfirmedNames === 1 ? 'the food name' : `${unconfirmedNames} food names` }} suggested by AI.</p>
                    </div>

                    <p v-if="problemCount" ref="summary" class="error-summary" role="alert" tabindex="-1">
                        <i class="pi pi-exclamation-circle" aria-hidden="true"></i>
                        Check the highlighted {{ problemCount === 1 ? 'field' : 'fields' }} before continuing.
                    </p>

                    <p v-if="livePhoto && tooManyFoods" class="field-error" role="alert">Review and remove extra suggestions before continuing. You can save up to {{ CLOUD_FOOD_ITEM_LIMIT }} foods.</p>
                    <p v-else-if="!livePhoto && foodRecordApi && items.length >= CLOUD_FOOD_ITEM_LIMIT" class="field-error" role="alert">Cloud records can hold up to {{ CLOUD_FOOD_ITEM_LIMIT }} foods.</p>
                    <PersonalReminders v-if="needs" :items="items" :needs="needs" />
                    <p v-else-if="needsUnavailable" class="info-bar" role="status">Unable to check your allergies and foods to avoid.</p>
                    <FoodItemsEditor v-model:items="items" :errors="errors" :checks="checks"
                        :max-items="hasItemLimit ? CLOUD_FOOD_ITEM_LIMIT : undefined" />

                    <div v-if="isEdit" class="danger-zone">
                        <button class="delete-button" type="button" :disabled="deleting || Boolean(foodRecordApi && conflict)" @click="deleteRecord">
                            <i class="pi pi-trash" aria-hidden="true"></i>
                            {{ deleting ? 'Deleting...' : retryingDelete ? 'Retry deletion' : 'Delete record' }}
                        </button>
                        <p v-if="deleteError" class="field-error" role="alert">{{ deleteError }}</p>
                        <button v-if="foodRecordApi && conflict" type="button" class="secondary" @click="reloadRecord">Load latest saved record</button>
                    </div>
                </template>

                <template v-else-if="step === 'review'">
                    <ul v-if="photos.length" class="photo-strip" aria-label="Your photos">
                        <li v-for="(photo, i) in photos" :key="photo.id"><img :src="photo.url" :alt="`Food photo ${i + 1}`" width="56" height="56"></li>
                    </ul>
                    <template v-if="isExplore">
                        <h2 class="step-title">Review your food</h2>
                        <p class="step-intro">Check the date, amount and nutrition information before saving.</p>
                    </template>
                    <h2 v-else class="step-title">Nutrition review</h2>
                    <p v-if="context.loading" class="info-bar" role="status">
                        <i class="pi pi-spin pi-spinner" aria-hidden="true"></i>
                        <span>Preparing your review…</span>
                    </p>
                    <div v-else-if="context.error" class="info-bar info-bar--error" role="alert">
                        <span>{{ context.error }}</span>
                        <button class="secondary" type="button" @click="loadContext">Try again</button>
                    </div>
                    <NutritionReview v-else :date="entryDate" :items="reviewItems" :records="context.records"
                        :plan="context.plan" :dietary-needs="needs" :dietary-needs-unavailable="needsUnavailable"
                        :reminder-items="items" :reminder-rules="reminderRules" :reminders-unavailable="remindersUnavailable" :allow-sample-rules="allowSampleRules"
                        :editing-id="isEdit ? recordId : null" @review-foods="backToItems" />

                    <div v-if="saveError" ref="saveErrorEl" class="error-summary save-error" role="alert" tabindex="-1">
                        <i class="pi pi-exclamation-circle" aria-hidden="true"></i>
                        <span>
                            {{ saveError }}
                            {{ conflict ? (foodRecordApi ? 'Load the latest saved record to review it alongside your draft.' : 'Reloading shows the saved version and replaces your changes.') : 'Your draft is still here.' }}
                        </span>
                        <button v-if="conflict" class="secondary" type="button" @click="reloadRecord">{{ foodRecordApi ? 'Load latest saved record' : 'Reload record' }}</button>
                    </div>
                </template>
            </template>
            <p v-if="foodRecordApi && original?.method === 'photo'" class="field-hint">Photos were not kept with this record.</p>
            <section v-if="conflictRecord" class="info-bar" aria-label="Latest saved record">
                <div>
                    <strong>Latest saved record for {{ formatLongDate(conflictRecord.date) }}</strong>
                    <ul>
                        <li v-for="item in conflictRecord.items" :key="item.id">
                            {{ item.name }} &middot; {{ item.quantity }} {{ item.unit }} &middot;
                            {{ item.energyKcal ?? 'Unknown' }} kcal &middot; {{ item.proteinG ?? 'Unknown' }} g protein
                        </li>
                    </ul>
                    <button type="button" class="secondary" @click="reviewAgainstLatest">Keep draft and review against this version</button>
                </div>
            </section>
        </GlassCard>

        <div v-if="!recordLoading && !recordError" class="action-bar">
            <button class="secondary" type="button" @click="emit('cancel')">Cancel</button>
            <button v-if="step === 'photos'" class="primary" type="button" :disabled="analysing" @click="analysePhotos">
                <i :class="['pi', analysing ? 'pi-spin pi-spinner' : 'pi-sparkles']" aria-hidden="true"></i>
                {{ analysing ? 'Analysing…' : 'Analyse photos' }}
            </button>
            <button v-else-if="step === 'items'" class="primary" type="button" :disabled="tooManyFoods || tfdaPending || Boolean((foodRecordApi || livePhoto) && analysing) || Boolean(foodRecordApi && retryingDelete)" @click="continueToReview">
                Continue to nutrition review
                <i class="pi pi-arrow-right" aria-hidden="true"></i>
            </button>
            <div v-else class="action-bar__end">
                <button class="secondary" type="button" aria-label="Back to foods" :disabled="saving || retryingSave" @click="backToItems">
                    <i class="pi pi-arrow-left" aria-hidden="true"></i>
                    <span>Back<span class="label-extra"> to foods</span></span>
                </button>
                <button class="primary" type="button" :disabled="saving || context.loading || Boolean(context.error) || Boolean(foodRecordApi && conflict)"
                    :aria-describedby="'save-date'" @click="save">
                    <i :class="['pi', saving ? 'pi-spin pi-spinner' : 'pi-check']" aria-hidden="true"></i>
                    {{ saving ? 'Saving…' : (retryingSave ? 'Retry same save' : isEdit ? 'Save changes' : 'Confirm and save') }}
                </button>
                <span id="save-date" class="save-date">Saves to {{ formatShortDate(entryDate) }}</span>
            </div>
        </div>

        <ConfirmDialog ref="confirmDiscard" :title="isEdit ? 'Discard changes?' : 'Discard this entry?'"
            :message="isEdit ? 'Your changes are not saved. The saved record stays as it was.' : 'The foods you added are not saved yet. If you leave now, they will be lost.'"
            :confirm-label="isEdit ? 'Discard changes' : 'Discard'" cancel-label="Keep editing" />
        <ConfirmDialog ref="confirmReplace" title="Replace your food list?"
            message="You changed the photos. New suggestions will replace the foods in your list."
            confirm-label="Replace foods" cancel-label="Keep my list" />
        <ConfirmDialog ref="confirmDelete" title="Delete this record?"
            :message="`It will be removed from ${original ? formatLongDate(original.date) : 'this day'} and the day total will update. This can't be undone.`"
            confirm-label="Delete record" cancel-label="Keep record" />
    </div>
</template>

<style scoped>
.review-check {
    display: grid;
    gap: 0.25rem;
    margin-bottom: 1rem;
    padding: 0.75rem 0.875rem;
    border: 1px solid rgb(90 90 100 / 28%);
    border-radius: 12px;
    background: rgb(240 240 243 / 85%);
    color: var(--rp-text);
}

.review-check p {
    margin: 0;
}

.review-check__heading {
    color: var(--rp-ink);
    font-weight: 700;
}

.undo-bar button {
    min-height: 44px;
}

.demo-scenario {
    display: grid;
    gap: 0.375rem;
    margin-top: 1.25rem;
    padding: 0.75rem 1rem;
    border: 1px dashed rgb(105 66 0 / 30%);
    border-radius: 14px;
    background: rgb(255 241 201 / 35%);
}

.demo-scenario__label {
    color: var(--rp-ink);
    font-size: 0.875rem;
    font-weight: 650;
}

.demo-scenario select {
    width: 100%;
    max-width: 18rem;
    min-width: 0;
    min-height: 44px;
    padding: 0.375rem 0.75rem;
    border: 1px solid var(--rp-field-border);
    border-radius: 12px;
    color: var(--rp-ink);
    background: var(--glass-field-bg);
}

.demo-scenario__hint {
    margin: 0;
    color: var(--rp-text);
    font-size: 0.8125rem;
}

.recognition-error {
    flex-wrap: wrap;
    margin-top: 1rem;
}

.recognition-error span {
    flex: 1 1 14rem;
}

.photo-strip {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.5rem;
    margin: 0 0 1rem;
    padding: 0;
    list-style: none;
}

.photo-strip img {
    display: block;
    width: 56px;
    height: 56px;
    border-radius: 12px;
    object-fit: cover;
}

.photo-strip__missing {
    display: grid;
    width: 56px;
    height: 56px;
    place-items: center;
    border: 1px dashed var(--rp-field-border);
    border-radius: 12px;
    color: var(--rp-muted);
    background: var(--unknown-bg);
}

.photo-strip__stored {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    margin: 0 0 1rem;
    color: var(--rp-muted);
    font-size: 0.875rem;
}

.demo-banner {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.375rem 0.625rem;
    margin: 0 0 1rem;
    padding: 0.625rem 0.875rem;
    border-radius: 14px;
    color: var(--rp-text);
    background: rgb(255 241 201 / 45%);
    font-size: 0.9375rem;
}

.tag {
    display: inline-block;
}

.date-row {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.375rem 0.75rem;
    margin: 0 0 1.25rem;
    padding: 0.75rem 1rem;
    border-radius: 14px;
    background: rgb(255 255 255 / 70%);
}

.date-row__label {
    color: var(--rp-muted);
    font-size: 0.875rem;
    font-weight: 650;
}

.date-row__value {
    color: var(--rp-ink);
    font-weight: 650;
}

.date-row input {
    min-height: 44px;
    padding: 0.375rem 0.75rem;
    border: 1px solid var(--rp-field-border);
    border-radius: 12px;
    color: var(--rp-ink);
    background: var(--glass-field-bg);
}

.date-row__hint {
    flex-basis: 100%;
    margin: 0;
    color: var(--rp-text);
    font-size: 0.875rem;
}

.link-button {
    min-height: 44px;
    padding: 0 0.25rem;
}

.danger-zone {
    display: grid;
    gap: 0.5rem;
    justify-items: start;
    margin-top: 1.5rem;
    padding-top: 1rem;
    border-top: 1px solid var(--rp-border);
}

.delete-button {
    display: inline-flex;
    align-items: center;
    gap: 0.5rem;
    min-height: 44px;
    padding: 0 1rem;
    border: 1px solid rgb(155 44 44 / 35%);
    border-radius: 14px;
    color: var(--avoid-ink);
    background: var(--rp-white);
    font-weight: 650;
}

.delete-button:hover:not(:disabled) {
    background: var(--avoid-bg);
}

.field-error {
    margin: 0;
}

.save-error {
    flex-wrap: wrap;
}

.entry-flow {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 1rem;
    width: 100%;
    max-width: 52rem; /* reading and input width (v0.1 §6) */
    margin: 0 auto;
}

.stepper {
    display: flex;
    flex-wrap: wrap;
    gap: 0.5rem 1.25rem;
    margin: 0 0 1.25rem;
    padding: 0;
    list-style: none;
    color: var(--rp-muted);
    font-size: 0.875rem;
}

.stepper__step {
    display: inline-flex;
    align-items: center;
    gap: 0.5rem;
}

.stepper__num {
    display: grid;
    width: 24px;
    height: 24px;
    place-items: center;
    border: 1px solid var(--rp-field-border);
    border-radius: 999px;
    font-size: 0.75rem;
    font-weight: 650;
}

.stepper__step.is-current {
    color: var(--rp-ink);
    font-weight: 650;
}

.stepper__step.is-current .stepper__num {
    border-color: var(--rp-lavender-strong);
    color: var(--rp-white);
    background: var(--rp-lavender-strong);
}

.stepper__step.is-done .stepper__num {
    border-color: var(--rp-lavender-strong);
    color: var(--rp-lavender-strong);
}

.step-title {
    margin: 0 0 0.75rem;
    font-size: 1.125rem;
}

.step-intro {
    margin: -0.375rem 0 0.875rem;
    color: var(--rp-text);
}

.error-summary {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    margin: 0 0 1rem;
    padding: 0.75rem 1rem;
    border-radius: 14px;
    color: var(--avoid-ink);
    background: var(--avoid-bg);
}

.info-bar {
    margin: 0;
}

.action-bar {
    display: flex;
    flex-wrap: wrap;
    align-items: flex-start;
    justify-content: space-between;
    gap: 0.75rem;
}

.action-bar__end {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: flex-end;
    gap: 0.5rem 0.75rem;
}

.save-date {
    flex-basis: 100%;
    color: var(--rp-muted);
    font-size: 0.8125rem;
    text-align: end;
}

.save-error {
    margin-top: 1rem;
}

/* narrow screens: the main action stays reachable at the bottom without covering content */
@media (max-width: 520px) {
    .action-bar {
        position: sticky;
        bottom: 0;
        z-index: 5;
        margin: 0 -1rem;
        padding: 0.75rem 1rem max(0.75rem, env(safe-area-inset-bottom));
        border-top: 1px solid var(--glass-border);
        background: var(--glass-nav-bg);
        -webkit-backdrop-filter: blur(var(--glass-blur));
        backdrop-filter: blur(var(--glass-blur));
    }

    /* main action full width on top; the secondary actions share one row below */
    .action-bar {
        gap: 0.5rem;
    }

    .action-bar button {
        white-space: nowrap;
    }

    .action-bar > button {
        flex: 1 1 0;
    }

    .action-bar > .primary {
        flex-basis: 100%;
        order: -1;
    }

    .action-bar__end {
        display: contents;
    }

    .action-bar__end .primary {
        flex-basis: 100%;
        order: -1;
    }

    .action-bar__end .secondary {
        flex: 1 1 0;
    }

    .action-bar__end .save-date {
        order: -2;
        text-align: center;
    }
}

@media (max-width: 400px) {
    .label-extra {
        display: none;
    }
}
</style>
