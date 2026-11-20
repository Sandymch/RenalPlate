<script setup>
import { computed, onMounted, ref } from 'vue'
import GlassCard from '../ui/GlassCard.vue'
import ChipSelect from '../ui/ChipSelect.vue'
import { api, ApiError } from '../../api/index.js'
import { ALLERGEN_LIST_SOURCE } from '../../config/allergenCategories.js'
import { formatDate, formatTimestampDate } from '../../utils/format.js'
import { localToday } from '../../utils/dates.js'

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
const draftSnapshot = ref('')

const today = () => localToday() // local calendar day, not the UTC day (D-073)
const clone = (value) => JSON.parse(JSON.stringify(value))

async function load() {
    loading.value = true
    loadError.value = ''
    try {
        const [n, c] = await Promise.all([api.getDietaryNeeds(), api.getAllergenCategories()])
        needs.value = n.data
        categories.value = c.data
    } catch (error) {
        loadError.value = error instanceof ApiError ? error.message : 'Dietary needs could not be loaded.'
    } finally {
        loading.value = false
    }
}
onMounted(load)

// DH-NG-004 §9: three states kept apart; "not sure" is shown only after the person saved it
const allergyStatusText = computed(() => ({
    unknown: needs.value?.updatedAt ? 'Not sure' : 'Not provided yet',
    none_known: 'No known food allergies',
    specified: 'Food allergies recorded',
}))

const typeLabels = { limit: 'Limit', avoid: 'Avoid' }
const sourceLabels = { care_team: 'Care team', other: 'Other' }

function startEdit() {
    const n = clone(needs.value)
    draft.value = {
        allergyStatus: n.allergies.status,
        allergyItems: n.allergies.items,
        avoidFoods: n.avoidFoods.map((f) => ({ code: 'other', label: f.label, custom: true })),
        restrictions: n.restrictions.map((r) => ({
            ...r,
            threshold: r.threshold === null ? '' : String(r.threshold),
            unit: r.unit ?? '',
        })),
    }
    errors.value = {}
    feedback.value = ''
    editing.value = true
    draftSnapshot.value = JSON.stringify(draft.value)
}

function cancel() {
    editing.value = false
    errors.value = {}
}

// DH-NG-006 §5: the page asks before leaving this module with unsaved changes
const hasUnsavedChanges = () => editing.value && JSON.stringify(draft.value) !== draftSnapshot.value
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

async function save() {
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
        needs.value = (await api.putDietaryNeeds(body)).data
        editing.value = false
        feedback.value = 'Dietary needs saved.'
    } catch (error) {
        if (error instanceof ApiError && error.fieldErrors) errors.value = { ...error.fieldErrors }
        feedback.value = error instanceof ApiError ? error.message : 'Something went wrong. Try again.'
    } finally {
        saving.value = false
    }
}

const rowError = (i, field) => errors.value[`restriction-${i}-${field}`]
const restrictionText = (r) =>
    `${typeLabels[r.type]} ${r.item}${r.threshold !== null ? `: ${r.threshold} ${r.unit}` : ''}`

const allergyHint = computed(() =>
    needs.value?.allergies.status === 'unknown' ? 'Allergy checks stay incomplete until you add this.' : '')
</script>

<template>
    <GlassCard icon="pi-heart" title="Dietary Needs & Preferences"
        subtitle="Optional. Used later for food alerts and suggestions.">
        <template #actions>
            <button v-if="!editing && needs" class="secondary" type="button" aria-label="Edit dietary needs" @click="startEdit">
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
            <button class="secondary" type="button" @click="load">Try again</button>
        </div>

        <form v-else-if="editing" novalidate @submit.prevent="save">
            <fieldset class="needs-section">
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

            <fieldset class="needs-section">
                <legend class="needs-section__title">Foods you prefer or need to avoid</legend>
                <p class="field-hint">This can include foods you dislike or choose to avoid. It does not automatically mean you have an allergy.</p>
                <ChipSelect v-model="draft.avoidFoods" group-label="Foods to avoid" add-label="Add a food to avoid"
                    add-placeholder="e.g. bitter melon" @update:model-value="delete errors.avoidFoods" />
                <p v-if="errors.avoidFoods" class="field-error" role="alert">{{ errors.avoidFoods }}</p>
            </fieldset>

            <fieldset class="needs-section">
                <legend class="needs-section__title">Dietary restrictions recommended by your care team</legend>
                <p class="field-hint">Add any dietary guidance you've been given. RenalPlate won't automatically assign restrictions based on your CKD stage.</p>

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
                            <label class="field-label" :for="`r-${i}-source`">Confirmed by <span class="req" aria-hidden="true">*</span></label>
                            <select :id="`r-${i}-source`" v-model="row.source" :aria-invalid="Boolean(rowError(i, 'source'))">
                                <option value="care_team">Care team</option>
                                <option value="other">Other professional</option>
                            </select>
                        </div>
                    </div>
                    <button type="button" class="link-button" :aria-label="`Remove restriction ${i + 1}`" @click="removeRestriction(i)">Remove</button>
                </div>

                <button type="button" class="secondary" @click="addRestriction">
                    <i class="pi pi-plus" aria-hidden="true"></i>
                    Add restriction
                </button>
            </fieldset>

            <div class="form-actions">
                <button class="primary" :disabled="saving">{{ saving ? 'Saving…' : 'Save dietary needs' }}</button>
                <button class="secondary" type="button" @click="cancel">Cancel</button>
            </div>
        </form>

        <dl v-else-if="needs" class="needs-view">
            <div class="needs-view__row">
                <dt>Food allergies</dt>
                <dd>
                    <span class="status-badge" :class="`status-badge--${needs.allergies.status}`">{{ allergyStatusText[needs.allergies.status] }}</span>
                    <ul v-if="needs.allergies.status === 'specified'" class="chip-list" aria-label="Recorded allergies">
                        <li v-for="item in needs.allergies.items" :key="item.label" class="chip-static">{{ item.label }}</li>
                    </ul>
                    <p v-if="allergyHint" class="field-hint">{{ allergyHint }}</p>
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
                <dt>Dietary restrictions recommended by your care team</dt>
                <dd>
                    <ul v-if="needs.restrictions.length" class="restriction-list">
                        <li v-for="r in needs.restrictions" :key="r.id">
                            <strong>{{ restrictionText(r) }}</strong>
                            <span class="field-hint"> · {{ sourceLabels[r.source] }} · since {{ formatDate(r.effectiveDate) }}</span>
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
            <span>RenalPlate checks only what you record here. No warning does not mean a food is safe.</span>
        </p>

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
