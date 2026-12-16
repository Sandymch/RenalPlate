<script setup>
import { onMounted, onUnmounted, ref } from 'vue'
import GlassCard from '../ui/GlassCard.vue'
import ChipSelect from '../ui/ChipSelect.vue'
import { auth, dietaryNeeds, dietaryNeedsApi, ApiError } from '../../api/index.js'
import { ALLERGEN_LIST_SOURCE } from '../../config/allergenCategories.js'
import { formatDate, formatTimestampDate } from '../../utils/format.js'
import { browserTimeZone, todayInTimeZone } from '../../utils/dates.js'

/**
 * Dietary Needs & Preferences (D-015). Optional; loads and saves through the API on its own.
 * Allergy status keeps "not provided" and "no known allergies" apart (scope update §3A).
 */

const loading = ref(true)
const loadError = ref('')
const needs = ref(null)
const categories = ref([])

const editing = ref(false)
const draft = ref(null)
const errors = ref({})
const saving = ref(false)
const feedback = ref('')

const metadata = ref(null)
const hasConflict = ref(false)
const saveUnconfirmed = ref(false)
const latestLoaded = ref(false)
const refreshPending = ref(false)
const timeZone = ref(browserTimeZone())
const today = () => todayInTimeZone(timeZone.value)
let session
let edit
let stopSession
let disposed = false
const isCurrent = (binding) => !disposed && (!dietaryNeedsApi || binding === session && binding?.session.isCurrent())
const clone = (value) => JSON.parse(JSON.stringify(value))

async function load({ keepDraft = false, readOnly = false } = {}) {
    const binding = session
    if (!isCurrent(binding)) return
    loading.value = true
    loadError.value = ''
    try {
        const [n, c] = await Promise.all([dietaryNeeds.getDietaryNeeds(binding), dietaryNeeds.getAllergenCategories()])
        if (!isCurrent(binding)) return
        needs.value = n.data
        metadata.value = n.meta
        categories.value = c.data
        refreshPending.value = false
        if (keepDraft) {
            latestLoaded.value = true
            feedback.value = 'Latest saved dietary needs loaded below. Review them before replacing them with your draft.'
        }
        if (readOnly) feedback.value = 'Saved dietary needs refreshed.'
    } catch (error) {
        if (isCurrent(binding)) {
            const message = error instanceof ApiError ? error.message : 'Dietary needs could not be loaded.'
            if (keepDraft || readOnly) feedback.value = message
            else loadError.value = message
        }
    } finally {
        if (isCurrent(binding)) loading.value = false
    }
}

onMounted(() => {
    if (!dietaryNeedsApi) return void load()
    stopSession = auth.subscribeToSession((uid) => {
        session = undefined
        needs.value = null
        metadata.value = null
        cancel()
        feedback.value = ''
        saving.value = false
        refreshPending.value = false
        loading.value = false
        loadError.value = ''
        if (!uid) {
            loadError.value = 'Log in to view your dietary needs.'
            return
        }
        session = { expectedUid: uid, session: auth.captureSession(uid) }
        void load()
    })
})
onUnmounted(() => {
    disposed = true
    stopSession?.()
})

const allergyStatusText = {
    unanswered: 'Not provided yet',
    unknown: 'Not sure',
    none_known: 'No known food allergies',
    specified: 'Food allergies recorded',
}

const typeLabels = { limit: 'Limit', avoid: 'Avoid' }
const sourceLabels = { care_team: 'Care team', other: 'Other professional' }

function draftFromNeeds(data) {
    return {
        allergyStatus: data.allergies.status,
        allergyItems: clone(data.allergies.items),
        avoidFoods: data.avoidFoods.map(({ label }) => ({ code: 'other', label, custom: true })),
        restrictions: data.restrictions.map(({ id, item, type, threshold, unit, source, effectiveDate, confirmed }) => ({
            id, item, type, threshold: threshold === null ? '' : String(threshold),
            unit: unit ?? '', source, effectiveDate, confirmed,
        })),
    }
}

function startEdit() {
    const original = clone(needs.value)
    timeZone.value = browserTimeZone()
    edit = { binding: session, version: metadata.value?.dietaryNeedsVersion, original }
    draft.value = draftFromNeeds(original)
    errors.value = {}
    feedback.value = ''
    editing.value = true
}

function cancel() {
    edit = undefined
    draft.value = null
    editing.value = false
    hasConflict.value = false
    saveUnconfirmed.value = false
    latestLoaded.value = false
    errors.value = {}
}

// DH-NG-006 §5: the page asks before leaving this module with unsaved changes
const hasUnsavedChanges = () => editing.value
    && JSON.stringify(draft.value) !== JSON.stringify(draftFromNeeds(edit.original))
defineExpose({ hasUnsavedChanges, cancel })

function addRestriction() {
    draft.value.restrictions.push({
        id: null, item: '', type: 'limit', threshold: '', unit: '', source: 'care_team',
        effectiveDate: today(), confirmed: true,
    })
}

function removeRestriction(index) {
    draft.value.restrictions.splice(index, 1)
    errors.value = {}
}

function reviewLatest() {
    const currentIds = new Set(needs.value.restrictions.map((row) => row.id))
    const removed = draft.value.restrictions.filter((row) => row.id && !currentIds.has(row.id))
    if (removed.length) {
        feedback.value = 'Some draft restrictions were removed from the saved version. Remove those rows from your draft before confirming.'
        return
    }
    edit = { ...edit, original: clone(needs.value), version: metadata.value.dietaryNeedsVersion }
    hasConflict.value = false
    feedback.value = 'You can now save your reviewed draft.'
}

async function save() {
    if (saving.value || hasConflict.value || !edit || !isCurrent(edit.binding)) return
    const binding = edit.binding
    errors.value = {}
    feedback.value = ''
    saving.value = true
    const d = draft.value
    const body = {
        allergies: { status: d.allergyStatus, items: d.allergyStatus === 'specified' ? d.allergyItems : [] },
        avoidFoods: d.avoidFoods.map((f) => ({ label: f.label })),
        restrictions: d.restrictions,
    }
    try {
        const result = await dietaryNeeds.putDietaryNeeds(clone(body), {
            ...binding, expectedVersion: edit.version, timeZone: timeZone.value,
        })
        if (!isCurrent(binding)) return
        needs.value = result.data
        metadata.value = result.meta
        refreshPending.value = Boolean(result.meta?.refreshPending)
        cancel()
        feedback.value = refreshPending.value
            ? 'Dietary needs saved. The latest saved details could not be refreshed.'
            : 'Dietary needs saved.'
    } catch (error) {
        if (!isCurrent(binding)) return
        if (dietaryNeedsApi && error.status === 409) {
            hasConflict.value = true
            latestLoaded.value = false
        }
        saveUnconfirmed.value = error.code === 'OUTCOME_UNKNOWN'
        if (error instanceof ApiError && error.fieldErrors) {
            errors.value = Object.fromEntries(Object.entries(error.fieldErrors).map(([path, messages]) => {
                const [section, index, field] = path.split('.')
                const key = section === 'restrictions' && index !== undefined
                    ? (field ? `restriction-${index}-${field}` : 'restrictions')
                    : section
                return [key, Array.isArray(messages) ? messages.join(' ') : messages]
            }))
        }
        feedback.value = error instanceof ApiError ? error.message : 'Something went wrong. Try again.'
    } finally {
        if (isCurrent(binding)) saving.value = false
    }
}

const rowError = (i, field) => errors.value[`restriction-${i}-${field}`]
const restrictionText = (r) =>
    `${typeLabels[r.type]} ${r.item}${r.threshold !== null ? `: ${r.threshold} ${r.unit}` : ''}`

</script>

<template>
    <GlassCard icon="pi-heart" title="Dietary Needs & Preferences"
        subtitle="Optional. Record allergies, foods to avoid, and dietary restrictions.">
        <template #actions>
            <button v-if="!editing && needs && !loading && !refreshPending" class="secondary" type="button" aria-label="Edit dietary needs" @click="startEdit">
                <i class="pi pi-pencil" aria-hidden="true"></i>
                Edit
            </button>
        </template>

        <p v-if="loading" class="info-bar" role="status">
            <i class="pi pi-spin pi-spinner" aria-hidden="true"></i>
            <span>Loading…</span>
        </p>

        <div v-else-if="loadError" class="info-bar info-bar--error" role="alert">
            <span>{{ loadError }}</span>
            <button class="secondary" type="button" @click="load()">Try again</button>
        </div>

        <form v-else-if="editing" novalidate @submit.prevent="save">
            <fieldset class="needs-section" :disabled="saving || saveUnconfirmed">
                <legend class="needs-section__title">Food allergies</legend>
                <div class="radio-list" :aria-describedby="errors.allergies ? 'allergies-error' : undefined">
                    <label class="radio-row">
                        <input v-model="draft.allergyStatus" type="radio" name="allergy-status" value="unknown" @change="delete errors.allergies">
                        <span>I'm not sure</span>
                    </label>
                    <label class="radio-row">
                        <input v-model="draft.allergyStatus" type="radio" name="allergy-status" value="none_known" @change="delete errors.allergies">
                        <span>No known food allergies</span>
                    </label>
                    <label class="radio-row">
                        <input v-model="draft.allergyStatus" type="radio" name="allergy-status" value="specified" @change="delete errors.allergies">
                        <span>Yes, I have food allergies</span>
                    </label>
                </div>
                <div v-if="draft.allergyStatus === 'specified'" class="needs-section__chips">
                    <p class="needs-section__question">Which foods are you allergic to?</p>
                    <p id="allergen-source" class="field-hint">Common allergen categories. {{ ALLERGEN_LIST_SOURCE }}.</p>
                    <ChipSelect v-model="draft.allergyItems" :options="categories" group-label="Allergens"
                        add-label="Add another allergy" add-placeholder="Add another food or ingredient"
                        described-by="allergen-source" @update:model-value="delete errors.allergies" />
                </div>
                <p v-if="errors.allergies" id="allergies-error" class="field-error" role="alert">{{ errors.allergies }}</p>
            </fieldset>

            <fieldset class="needs-section" :disabled="saving || saveUnconfirmed">
                <legend class="needs-section__title">Foods you prefer or need to avoid</legend>
                <p class="field-hint">This can include foods you dislike or choose to avoid. It does not automatically mean you have an allergy.</p>
                <ChipSelect v-model="draft.avoidFoods" group-label="Foods to avoid" add-label="Add a food to avoid"
                    add-placeholder="e.g. bitter melon" @update:model-value="delete errors.avoidFoods" />
                <p v-if="errors.avoidFoods" class="field-error" role="alert">{{ errors.avoidFoods }}</p>
            </fieldset>

            <fieldset class="needs-section" :disabled="saving || saveUnconfirmed">
                <legend class="needs-section__title">Dietary restrictions</legend>
                <p class="field-hint">Record dietary guidance from your care team or another professional. RenalPlate won't automatically assign restrictions based on your CKD stage.</p>

                <div v-for="(row, i) in draft.restrictions" :key="row.id ?? `new-${i}`" class="restriction-row">
                    <div class="fields fields--three">
                        <div class="field">
                            <label class="field-label" :for="`r-${i}-item`">Item <span class="req" aria-hidden="true">*</span></label>
                            <input :id="`r-${i}-item`" v-model="row.item" type="text" required placeholder="e.g. potassium"
                                :aria-invalid="Boolean(rowError(i, 'item'))" :aria-describedby="rowError(i, 'item') ? `r-${i}-item-error` : undefined">
                            <span v-if="rowError(i, 'item')" :id="`r-${i}-item-error`" class="field-error" role="alert">{{ rowError(i, 'item') }}</span>
                        </div>
                        <div class="field">
                            <label class="field-label" :for="`r-${i}-type`">Type <span class="req" aria-hidden="true">*</span></label>
                            <select :id="`r-${i}-type`" v-model="row.type" :aria-invalid="Boolean(rowError(i, 'type'))">
                                <option value="limit">Limit</option>
                                <option value="avoid">Avoid</option>
                            </select>
                        </div>
                        <div class="field">
                            <label class="field-label" :for="`r-${i}-date`">Since <span class="req" aria-hidden="true">*</span></label>
                            <input :id="`r-${i}-date`" v-model="row.effectiveDate" type="date" required :max="today()"
                                :aria-invalid="Boolean(rowError(i, 'effectiveDate'))"
                                :aria-describedby="rowError(i, 'effectiveDate') ? `r-${i}-date-error` : undefined">
                            <span v-if="rowError(i, 'effectiveDate')" :id="`r-${i}-date-error`" class="field-error" role="alert">{{ rowError(i, 'effectiveDate') }}</span>
                        </div>
                        <div class="field">
                            <label class="field-label" :for="`r-${i}-amount`">Amount <small>Optional</small></label>
                            <input :id="`r-${i}-amount`" v-model="row.threshold" type="text" inputmode="decimal"
                                :aria-invalid="Boolean(rowError(i, 'threshold'))"
                                :aria-describedby="rowError(i, 'threshold') ? `r-${i}-amount-error` : undefined">
                            <span v-if="rowError(i, 'threshold')" :id="`r-${i}-amount-error`" class="field-error" role="alert">{{ rowError(i, 'threshold') }}</span>
                        </div>
                        <div class="field">
                            <label class="field-label" :for="`r-${i}-unit`">Unit <small>If amount given</small></label>
                            <input :id="`r-${i}-unit`" v-model="row.unit" type="text" placeholder="e.g. mg/day"
                                :aria-invalid="Boolean(rowError(i, 'unit'))"
                                :aria-describedby="rowError(i, 'unit') ? `r-${i}-unit-error` : undefined">
                            <span v-if="rowError(i, 'unit')" :id="`r-${i}-unit-error`" class="field-error" role="alert">{{ rowError(i, 'unit') }}</span>
                        </div>
                        <div class="field">
                            <label class="field-label" :for="`r-${i}-source`">{{ row.confirmed ? 'Confirmed by' : 'Source' }} <span class="req" aria-hidden="true">*</span></label>
                            <select :id="`r-${i}-source`" v-model="row.source" :aria-invalid="Boolean(rowError(i, 'source'))">
                                <option value="care_team">Care team</option>
                                <option value="other">Other professional</option>
                            </select>
                        </div>
                    </div>
                    <p v-if="rowError(i, 'id')" class="field-error" role="alert">{{ rowError(i, 'id') }}</p>
                    <button type="button" class="link-button" :aria-label="`Remove restriction ${i + 1}`" @click="removeRestriction(i)">Remove</button>
                </div>

                <button type="button" class="secondary" @click="addRestriction">
                    <i class="pi pi-plus" aria-hidden="true"></i>
                    Add restriction
                </button>
            </fieldset>

            <p v-if="errors.restrictions" class="field-error" role="alert">{{ errors.restrictions }}</p>
            <div class="form-actions">
                <button class="primary" :disabled="saving || hasConflict">{{ saving ? 'Saving…' : saveUnconfirmed ? 'Retry the same save' : 'Save dietary needs' }}</button>
                <button class="secondary" type="button" :disabled="saving" @click="cancel">Cancel</button>
                <button v-if="hasConflict" class="secondary" type="button" @click="load({ keepDraft: true })">Load latest saved dietary needs</button>
                <button v-if="hasConflict && latestLoaded" class="secondary" type="button" @click="reviewLatest">Confirm review of latest saved version</button>
            </div>
        </form>

        <h3 v-if="editing && latestLoaded && !loading">Latest saved dietary needs</h3>
        <dl v-if="needs && (!editing || latestLoaded) && !loading && !loadError" class="needs-view">
            <div class="needs-view__row">
                <dt>Food allergies</dt>
                <dd>
                    <span class="status-badge" :class="`status-badge--${needs.allergies.status}`">{{ allergyStatusText[needs.allergies.status] }}</span>
                    <ul v-if="needs.allergies.status === 'specified'" class="chip-list" aria-label="Recorded allergies">
                        <li v-for="item in needs.allergies.items" :key="item.label" class="chip-static">{{ item.label }}</li>
                    </ul>
                </dd>
            </div>
            <div class="needs-view__row">
                <dt>Foods you prefer or need to avoid</dt>
                <dd>
                    <ul v-if="needs.avoidFoods.length" class="chip-list" aria-label="Foods to avoid">
                        <li v-for="food in needs.avoidFoods" :key="food.label" class="chip-static">{{ food.label }}</li>
                    </ul>
                    <span v-else class="is-empty">None added</span>
                </dd>
            </div>
            <div class="needs-view__row">
                <dt>Dietary restrictions</dt>
                <dd>
                    <ul v-if="needs.restrictions.length" class="restriction-list">
                        <li v-for="r in needs.restrictions" :key="r.id">
                            <strong>{{ restrictionText(r) }}</strong>
                            <span class="field-hint"> · {{ r.confirmed ? sourceLabels[r.source] : 'Unconfirmed source: ' + sourceLabels[r.source] }} · since {{ formatDate(r.effectiveDate) }}</span>
                        </li>
                    </ul>
                    <span v-else class="is-empty">None added</span>
                </dd>
            </div>
        </dl>

        <p v-if="needs && !editing" class="needs-updated">
            Last updated:
            <strong v-if="needs.updatedAt" class="tabular">{{ formatTimestampDate(needs.updatedAt) }}</strong>
            <span v-else class="is-empty">not available</span>
        </p>

        <p v-if="needs && !editing" class="info-bar needs-safety">
            <i class="pi pi-info-circle" aria-hidden="true"></i>
            <span>Food Review checks recorded allergies and foods to avoid against available food names and ingredients. A missing warning does not mean a food is safe.</span>
        </p>

        <button v-if="refreshPending && !loading" class="secondary" type="button" @click="load({ readOnly: true })">Refresh saved dietary needs</button>
        <p class="section-feedback" role="status">{{ feedback }}</p>
    </GlassCard>
</template>

<style scoped>
.needs-section {
    display: grid;
    min-width: 0;
    grid-template-columns: minmax(0, 1fr);
    gap: 0.625rem;
    margin: 0 0 1.25rem;
    padding: 0 0 1.25rem;
    border: 0;
    border-bottom: 1px solid var(--rp-border);
}

.needs-section__question {
    margin: 0.25rem 0 0;
    color: var(--rp-ink);
    font-weight: 650;
}

/* its own timestamp, separate from Health Details (DH-NG-004 §10) */
.needs-updated {
    margin: 0.75rem 0 0;
    color: var(--rp-text);
    font-size: 0.9375rem;
}

.needs-updated .is-empty {
    color: var(--rp-muted);
    font-style: italic;
}

.needs-section__title {
    margin-bottom: 0.25rem;
    padding: 0;
    color: var(--rp-ink);
    font-family: var(--font-display);
    font-weight: 700;
}

.needs-section__chips {
    display: grid;
    gap: 0.5rem;
}

.radio-list {
    display: grid;
    gap: 0.25rem;
}

.radio-row {
    display: flex;
    align-items: center;
    gap: 0.625rem;
    min-height: 44px;
    color: var(--rp-ink);
    cursor: pointer;
}

.radio-row input {
    width: 1.125rem;
    height: 1.125rem;
    margin: 0;
    accent-color: var(--rp-lavender-strong);
}

.restriction-row {
    padding: 0.875rem 1rem 0.25rem;
    border: 1px solid rgb(255 255 255 / 85%);
    border-radius: 16px;
    background: rgb(255 255 255 / 55%);
}

.fields {
    display: grid;
    gap: 0.75rem 1rem;
}

.fields--three {
    grid-template-columns: repeat(3, minmax(0, 1fr));
}

input,
select {
    width: 100%;
    min-width: 0;
    min-height: 46px;
    padding: 0.625rem 0.875rem;
    border: 1px solid var(--rp-field-border);
    border-radius: 12px;
    color: var(--rp-ink);
    background-color: var(--glass-field-bg);
}

.radio-row input {
    min-height: 0;
    padding: 0;
}

input:focus-visible,
select:focus-visible {
    outline: none;
    border-color: var(--rp-lavender-strong);
    box-shadow: 0 0 0 3px rgb(106 82 158 / 25%);
}

[aria-invalid="true"] {
    border-color: var(--avoid-ink);
}

.field-hint {
    margin: 0;
}

.field-error {
    margin: 0;
}

.link-button {
    min-height: 44px;
    padding: 0;
}

.needs-view {
    display: grid;
    gap: 0.75rem;
    margin: 0;
}

.needs-view__row {
    display: grid;
    gap: 0.375rem;
    padding: 0.75rem 1rem;
    border: 1px solid rgb(255 255 255 / 85%);
    border-radius: 16px;
    background: rgb(255 255 255 / 72%);
}

.needs-view dt {
    color: var(--rp-ink);
    font-size: 0.875rem;
    font-weight: 650;
}

.needs-view dd {
    display: grid;
    gap: 0.5rem;
    justify-items: start;
    margin: 0;
}

.is-empty {
    color: var(--rp-muted);
}

.status-badge {
    padding: 0.125rem 0.75rem;
    border-radius: 999px;
    font-size: 0.8125rem;
    font-weight: 650;
}

.status-badge--unanswered,
.status-badge--unknown {
    color: var(--unknown-ink);
    background: var(--unknown-bg);
}

.status-badge--none_known,
.status-badge--specified {
    color: var(--rp-lavender-strong);
    background: var(--rp-lavender-soft);
}

.chip-list {
    display: flex;
    flex-wrap: wrap;
    gap: 0.375rem;
    margin: 0;
    padding: 0;
    list-style: none;
}

.chip-static {
    padding: 0.25rem 0.75rem;
    border: 1px solid rgb(106 82 158 / 30%);
    border-radius: 999px;
    color: var(--rp-ink);
    background: var(--rp-white);
    font-size: 0.875rem;
}

.restriction-list {
    display: grid;
    gap: 0.25rem;
    margin: 0;
    padding: 0;
    list-style: none;
}

.info-bar {
    margin: 0.875rem 0 0;
    font-size: 0.9375rem;
}

@media (max-width: 767px) {
    .fields--three {
        grid-template-columns: repeat(2, minmax(0, 1fr));
    }
}

@media (max-width: 520px) {
    .fields--three {
        grid-template-columns: minmax(0, 1fr);
    }

    .form-actions {
        flex-direction: column;
    }

    .form-actions button {
        width: 100%;
    }
}
</style>
