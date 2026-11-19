<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, ref } from 'vue'
import { onBeforeRouteLeave, onBeforeRouteUpdate, useRoute, useRouter } from 'vue-router'
import GlassCard from '../ui/GlassCard.vue'
import ConfirmDialog from '../ui/ConfirmDialog.vue'
import FoodItemsEditor from './FoodItemsEditor.vue'
import NutritionReview from './NutritionReview.vue'
import { api, ApiError } from '../../api/index.js'
import { blankItem, draftFromItem, markBasis, validateDraftItems, draftSignature, toRecordItem } from '../../utils/foodDraft.js'
import { validateFoodItem } from '../../utils/foodValidation.js'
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
})
const emit = defineEmits(['cancel', 'saved', 'deleted'])

const route = useRoute()
const router = useRouter()
const isEdit = computed(() => Boolean(props.recordId))

// ---- the draft ----
const entryDate = ref(props.date)
const items = ref(props.recordId ? [] : [blankItem()])
const signature = () => `${entryDate.value}|${draftSignature(items.value)}`
const initialSignature = ref(signature())
const isDirty = computed(() => signature() !== initialSignature.value)

// ---- the saved record (edit) ----
const original = ref(null)
const recordLoading = ref(Boolean(props.recordId))
const recordError = ref('')

async function loadRecord() {
    recordLoading.value = true
    recordError.value = ''
    try {
        const record = (await api.getFoodRecord(props.recordId)).data
        original.value = record
        entryDate.value = record.date
        items.value = record.items.map(draftFromItem)
        initialSignature.value = signature()
        changingDate.value = false
        conflict.value = false
        saveError.value = ''
    } catch (error) {
        recordError.value = error instanceof ApiError ? error.message : 'This record could not be loaded.'
    } finally {
        recordLoading.value = false
    }
}

const recordMethod = computed(() => (isEdit.value ? original.value?.method ?? 'manual' : props.method))

// ---- validation ----
const attempted = ref(false)
const validation = computed(() => validateDraftItems(items.value))
const errors = computed(() => (attempted.value ? validation.value.errors : {}))
const checks = computed(() => (attempted.value ? validation.value.checks : {}))
const problemCount = computed(() => Object.keys(errors.value).length + Object.keys(checks.value).length)

// ---- steps ----
const steps = computed(() => (!isEdit.value && props.method === 'photo'
    ? [{ key: 'photos', label: 'Photos' }, { key: 'items', label: 'Foods & portions' }, { key: 'review', label: 'Nutrition review' }]
    : [{ key: 'items', label: 'Foods & portions' }, { key: 'review', label: 'Nutrition review' }]))
const step = computed(() => (steps.value.some((s) => s.key === route.query.step) ? route.query.step : 'items'))
const stepIndex = computed(() => steps.value.findIndex((s) => s.key === step.value))

const title = computed(() => (isEdit.value ? 'Edit record' : props.method === 'photo' ? 'Food photo' : 'Manual log'))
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

// ---- context for the Nutrition Review: saved records of the dates involved, goal, dietary needs ----
const context = ref({ loading: true, error: '', records: [], plan: null, dietaryNeeds: null })

async function loadContext() {
    context.value = { ...context.value, loading: true, error: '' }
    try {
        const dates = [...new Set([entryDate.value, original.value?.date].filter(Boolean))]
        const [lists, g, d] = await Promise.all([
            Promise.all(dates.map((date) => api.listFoodRecords({ date }))),
            api.listGoalPlans(),
            api.getDietaryNeeds(),
        ])
        context.value = {
            loading: false, error: '',
            records: lists.flatMap((r) => r.data.items),
            plan: g.data.items.find((p) => p.id === g.data.activePlanId) ?? null,
            dietaryNeeds: d.data,
        }
    } catch (error) {
        context.value = { ...context.value, loading: false,
            error: error instanceof ApiError ? error.message : 'The review could not be loaded.' }
    }
}

// the draft as numbers, the way it will be saved (empty stays null, 0 stays 0)
const reviewItems = computed(() => items.value.map((d, i) => ({ ...validateFoodItem(d, i).value, key: d.key })))
const demoAlerts = import.meta.env?.VITE_API_MODE !== 'http'

// ---- save ----
const saving = ref(false)
const saveError = ref('')
const conflict = ref(false)
const saveErrorEl = ref(null)

async function save() {
    if (saving.value) return // no double submit
    saving.value = true
    saveError.value = ''
    conflict.value = false
    try {
        const body = {
            date: entryDate.value,
            method: recordMethod.value,
            items: items.value.map(toRecordItem),
            photos: isEdit.value ? original.value.photos ?? [] : [],
        }
        const saved = isEdit.value
            ? (await api.updateFoodRecord(props.recordId, body, { expectedVersion: original.value.version })).data
            : (await api.createFoodRecord(body)).data
        allowLeave = true
        emit('saved', saved, { edited: isEdit.value, movedFrom: dateMoved.value ? original.value.date : null })
    } catch (error) {
        // the draft stays; the saved record and its day total are unchanged (v0.1 §7)
        conflict.value = error instanceof ApiError && error.status === 409
        saveError.value = error instanceof ApiError ? error.message : 'Saving failed. Try again.'
        await nextTick()
        saveErrorEl.value?.focus()
    } finally {
        saving.value = false
    }
}

async function reloadRecord() {
    await loadRecord()
    router.replace({ query: { ...route.query, step: 'items' } })
}

// ---- delete (D-066) ----
const confirmDelete = ref(null)
const deleting = ref(false)
const deleteError = ref('')

async function deleteRecord() {
    deleteError.value = ''
    if ((await confirmDelete.value?.ask()) !== true) return
    deleting.value = true
    try {
        await api.deleteFoodRecord(props.recordId)
        allowLeave = true
        emit('deleted', { id: props.recordId, date: original.value.date })
    } catch (error) {
        deleteError.value = error instanceof ApiError ? error.message : 'The record could not be deleted. Try again.'
    } finally {
        deleting.value = false
    }
}

// ---- moving between steps ----
async function continueToReview() {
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
    router.push({ query: { ...route.query, step: 'items' } })
}

// a reload loses the in-memory draft, so a deep link to the review step starts at the list
onMounted(() => {
    if (step.value === 'review') router.replace({ query: { ...route.query, step: 'items' } })
    if (props.recordId) loadRecord()
    window.addEventListener('beforeunload', onBeforeUnload)
})
onBeforeUnmount(() => window.removeEventListener('beforeunload', onBeforeUnload))

function onBeforeUnload(event) {
    if (isDirty.value) {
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
    if (!leavingFlow || allowLeave || !isDirty.value) return true
    return (await confirmDiscard.value?.ask()) === true
}
onBeforeRouteUpdate(guard)
onBeforeRouteLeave(guard)
</script>

<template>
    <div class="entry-flow">
        <GlassCard :icon="isEdit ? 'pi-file-edit' : 'pi-pencil'" :title="title" :subtitle="subtitle">
            <p v-if="recordLoading" class="info-bar" role="status">
                <i class="pi pi-spin pi-spinner" aria-hidden="true"></i>
                <span>Loading this record…</span>
            </p>
            <div v-else-if="recordError" class="info-bar info-bar--error" role="alert">
                <i class="pi pi-exclamation-circle" aria-hidden="true"></i>
                <span>{{ recordError }}</span>
                <button class="secondary" type="button" @click="emit('cancel')">Back to Food Log</button>
            </div>

            <template v-else>
                <ol class="stepper" aria-label="Steps">
                    <li v-for="(s, i) in steps" :key="s.key" :class="['stepper__step', { 'is-current': i === stepIndex, 'is-done': i < stepIndex }]"
                        :aria-current="i === stepIndex ? 'step' : undefined">
                        <span class="stepper__num" aria-hidden="true">{{ i + 1 }}</span>
                        <span>{{ s.label }}</span>
                    </li>
                </ol>

                <template v-if="step === 'items'">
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

                    <h2 class="step-title">Review foods &amp; portions</h2>

                    <p v-if="problemCount" ref="summary" class="error-summary" role="alert" tabindex="-1">
                        <i class="pi pi-exclamation-circle" aria-hidden="true"></i>
                        Check the highlighted {{ problemCount === 1 ? 'field' : 'fields' }} before continuing.
                    </p>

                    <FoodItemsEditor v-model:items="items" :errors="errors" :checks="checks" />

                    <div v-if="isEdit" class="danger-zone">
                        <button class="delete-button" type="button" :disabled="deleting" @click="deleteRecord">
                            <i class="pi pi-trash" aria-hidden="true"></i>
                            {{ deleting ? 'Deleting…' : 'Delete record' }}
                        </button>
                        <p v-if="deleteError" class="field-error" role="alert">{{ deleteError }}</p>
                    </div>
                </template>

                <template v-else-if="step === 'review'">
                    <h2 class="step-title">Nutrition review</h2>
                    <p v-if="context.loading" class="info-bar" role="status">
                        <i class="pi pi-spin pi-spinner" aria-hidden="true"></i>
                        <span>Preparing your review…</span>
                    </p>
                    <div v-else-if="context.error" class="info-bar info-bar--error" role="alert">
                        <span>{{ context.error }}</span>
                        <button class="secondary" type="button" @click="loadContext">Try again</button>
                    </div>
                    <NutritionReview v-else :date="entryDate" :items="reviewItems" :records="context.records"
                        :plan="context.plan" :dietary-needs="context.dietaryNeeds" :demo-alerts="demoAlerts"
                        :editing-id="isEdit ? recordId : null" @review-foods="backToItems" />

                    <div v-if="saveError" ref="saveErrorEl" class="error-summary save-error" role="alert" tabindex="-1">
                        <i class="pi pi-exclamation-circle" aria-hidden="true"></i>
                        <span>
                            {{ saveError }}
                            {{ conflict ? 'Reloading shows the saved version and replaces your changes.' : (isEdit ? 'Your changes are still here and the saved record is unchanged.' : 'Your entry is still here.') }}
                        </span>
                        <button v-if="conflict" class="secondary" type="button" @click="reloadRecord">Reload record</button>
                    </div>
                </template>
            </template>
        </GlassCard>

        <div v-if="!recordLoading && !recordError" class="action-bar">
            <button class="secondary" type="button" @click="emit('cancel')">Cancel</button>
            <button v-if="step === 'items'" class="primary" type="button" @click="continueToReview">
                Continue to nutrition review
                <i class="pi pi-arrow-right" aria-hidden="true"></i>
            </button>
            <div v-else class="action-bar__end">
                <button class="secondary" type="button" aria-label="Back to foods" :disabled="saving" @click="backToItems">
                    <i class="pi pi-arrow-left" aria-hidden="true"></i>
                    <span>Back<span class="label-extra"> to foods</span></span>
                </button>
                <button class="primary" type="button" :disabled="saving || context.loading || Boolean(context.error)"
                    :aria-describedby="'save-date'" @click="save">
                    <i :class="['pi', saving ? 'pi-spin pi-spinner' : 'pi-check']" aria-hidden="true"></i>
                    {{ saving ? 'Saving…' : (isEdit ? 'Save changes' : 'Confirm and save') }}
                </button>
                <span id="save-date" class="save-date">Saves to {{ formatShortDate(entryDate) }}</span>
            </div>
        </div>

        <ConfirmDialog ref="confirmDiscard" :title="isEdit ? 'Discard changes?' : 'Discard this entry?'"
            :message="isEdit ? 'Your changes are not saved. The saved record stays as it was.' : 'The foods you added are not saved yet. If you leave now, they will be lost.'"
            :confirm-label="isEdit ? 'Discard changes' : 'Discard'" cancel-label="Keep editing" />
        <ConfirmDialog ref="confirmDelete" title="Delete this record?"
            :message="`It will be removed from ${original ? formatLongDate(original.date) : 'this day'} and the day total will update. This can't be undone.`"
            confirm-label="Delete record" cancel-label="Keep record" />
    </div>
</template>

<style scoped>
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
    border: 0;
    color: var(--rp-lavender-strong);
    background: none;
    font-weight: 650;
    text-decoration: underline;
    text-underline-offset: 3px;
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
    color: var(--avoid-ink);
    font-size: 0.875rem;
}

.save-error {
    flex-wrap: wrap;
}

.entry-flow {
    display: grid;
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
    display: flex;
    align-items: flex-start;
    gap: 0.625rem;
    margin: 0;
    padding: 0.75rem 1rem;
    border-radius: 14px;
    color: var(--rp-text);
    background: rgb(233 225 250 / 70%);
}

.info-bar .pi {
    margin-top: 0.2rem;
    color: var(--rp-lavender-strong);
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

.info-bar--error {
    align-items: center;
    color: var(--avoid-ink);
    background: var(--avoid-bg);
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
