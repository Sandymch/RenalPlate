<script setup>
import { computed, ref } from 'vue'
import ScreenLayout from '../components/ScreenLayout/ScreenLayout.vue'
import GlassCard from '../components/ui/GlassCard.vue'
import EmptyState from '../components/ui/EmptyState.vue'
import CurrentGoalsSummary from '../components/goals/CurrentGoalsSummary.vue'

const storageKey = 'renalplate:nutrition-goals:v1'
const emptyProfile = { height: null, weight: null, age: null, stage: '', dialysis: '', conditions: '' }
const emptyCareTeam = { energy: null, protein: null, note: '' }

function readSaved() {
    try {
        return JSON.parse(localStorage.getItem(storageKey)) ?? {}
    } catch {
        return {}
    }
}

const saved = readSaved()
const profile = ref({ ...emptyProfile, ...saved.profile })
const careTeam = ref({ ...emptyCareTeam, ...saved.careTeam })
const history = ref(Array.isArray(saved.history) ? saved.history : [])
const draft = ref({})
const editing = ref('')
const energySource = ref('')
const proteinSource = ref('')
const feedback = ref('')
const feedbackSection = ref('') // which card shows the feedback (D-022)
const errors = ref({})

function validateNumber(field, raw, { label, min, max, decimal = false, optional = false }) {
    const text = String(raw ?? '').trim()
    if (!text) {
        if (!optional) errors.value[field] = `Enter ${label}.`
        return null
    }

    const format = decimal ? /^\d+(?:\.\d)?$/ : /^\d+$/
    if (!format.test(text)) {
        errors.value[field] = decimal
            ? 'Enter a number with up to one decimal place.'
            : 'Enter a whole number.'
        return null
    }

    const value = Number(text)
    if (!Number.isFinite(value) || value < min || (max !== undefined && value > max)) {
        errors.value[field] = max === undefined
            ? `Enter a value of at least ${min}.`
            : `Enter a value from ${min} to ${max}.`
        return null
    }
    return value
}

function validateText(field, raw, limit) {
    const text = String(raw ?? '').trim()
    if (text.length > limit) errors.value[field] = `Use ${limit} characters or fewer.`
    return text
}
const stages = ['G1', 'G2', 'G3a', 'G3b', 'G4', 'G5']
const current = computed(() => history.value[0])
const careRecommendation = computed(() => {
    const { energy, protein, note } = careTeam.value
    return energy || protein || note ? { energy, protein, note: note || null } : null
})

const reference = computed(() => {
    const { age, weight, stage, dialysis } = profile.value
    if (!(age >= 18 && weight > 0 && dialysis === 'no' && stages.slice(2).includes(stage))) {
        return null
    }
    return {
        energy: [Math.round(weight * 25), Math.round(weight * 35)],
        protein: Math.round(weight * 0.8 * 10) / 10,
    }
})

const energy = computed(() => energySource.value === 'care-team' ? careTeam.value.energy : null)
const protein = computed(() => {
    if (proteinSource.value === 'care-team') return careTeam.value.protein
    if (proteinSource.value === 'reference') return reference.value?.protein
    return null
})

function persist(nextProfile, nextCareTeam, nextHistory) {
    try {
        localStorage.setItem(storageKey, JSON.stringify({
            profile: nextProfile, careTeam: nextCareTeam, history: nextHistory,
        }))
        return true
    } catch {
        feedback.value = 'Browser storage is unavailable. Your changes could not be saved.'
        return false
    }
}

function edit(section, values) {
    editing.value = section
    draft.value = { ...values }
    errors.value = {}
    feedback.value = ''
}

function saveDetails() {
    errors.value = {}
    feedback.value = ''
    feedbackSection.value = 'details'
    const { stage, dialysis } = draft.value
    const height = validateNumber('height', draft.value.height, { label: 'your height', min: 1, max: 300, decimal: true })
    const weight = validateNumber('weight', draft.value.weight, { label: 'your weight', min: 1, max: 700, decimal: true })
    const age = validateNumber('age', draft.value.age, { label: 'your age', min: 1, max: 130 })
    const conditions = validateText('conditions', draft.value.conditions, 500)
    if (!stages.includes(stage)) errors.value.stage = 'Select a valid CKD stage.'
    if (!['yes', 'no', 'unknown'].includes(dialysis)) errors.value.dialysis = 'Select your dialysis status.'
    if (Object.keys(errors.value).length) return

    const next = { height, weight, age, stage, dialysis, conditions }
    if (!persist(next, careRecommendation.value, history.value)) return
    profile.value = next
    proteinSource.value = ''
    editing.value = ''
    feedback.value = 'Details saved.'
}

function saveCareTeam() {
    errors.value = {}
    feedback.value = ''
    feedbackSection.value = 'care'
    const next = {
        energy: validateNumber('energy', draft.value.energy, { min: 1, optional: true }),
        protein: validateNumber('protein', draft.value.protein, { min: 0.1, decimal: true, optional: true }),
        note: validateText('note', draft.value.note, 1000) || null,
    }
    if (Object.keys(errors.value).length) return
    const recommendation = next.energy || next.protein || next.note ? next : null
    if (!persist(profile.value, recommendation, history.value)) return
    careTeam.value = { ...emptyCareTeam, ...recommendation, note: next.note ?? '' }
    energySource.value = ''
    proteinSource.value = ''
    editing.value = ''
    feedback.value = 'Care team recommendation updated.'
}

function saveGoal() {
    delete errors.value.energySource
    delete errors.value.proteinSource
    feedback.value = ''
    feedbackSection.value = 'goal'
    if (!(energy.value > 0)) errors.value.energySource = careTeam.value.energy
        ? 'Select an energy goal.'
        : 'Add an energy value under Care team recommendation first.'
    if (!(protein.value > 0)) errors.value.proteinSource = (careTeam.value.protein || reference.value)
        ? 'Select a protein goal.'
        : 'Add a care team protein value or check whether a reference is available.'
    if (errors.value.energySource || errors.value.proteinSource) return
    const next = [{
        id: crypto.randomUUID(),
        effectiveAt: new Date().toISOString(),
        energy: { value: energy.value, source: energySource.value },
        protein: { value: protein.value, source: proteinSource.value },
        profile: { ...profile.value },
        careTeamRecommendation: careRecommendation.value,
        reference: reference.value,
    }, ...history.value]
    if (!persist(profile.value, careRecommendation.value, next)) return
    history.value = next
    energySource.value = ''
    proteinSource.value = ''
    feedback.value = 'Current goal saved.'
}

function sourceLabel(source) {
    return source === 'care-team' ? 'Care team' : 'System reference'
}

function feedbackFor(section) {
    return feedbackSection.value === section ? feedback.value : ''
}

const dialysisLabels = { no: 'No', yes: 'Yes', unknown: 'Not sure' }
</script>

<template>
    <ScreenLayout>
        <div class="goal-page">
            <header class="page-intro">
                <p class="eyebrow">Personal nutrition</p>
                <h1>Nutrition Goals</h1>
                <p class="page-lead">Manage your personal details, reference estimates, and daily nutrition goals.</p>
            </header>

            <CurrentGoalsSummary :goal="current ?? null" :source-label="sourceLabel" />

            <div class="goal-layout">
                <div class="goal-main">
                    <GlassCard icon="pi-user" title="Your details"
                        subtitle="Personal information used for nutrition reference estimates.">
                        <template #actions>
                            <button v-if="editing !== 'details'" class="secondary" type="button"
                                aria-label="Edit your details" @click="edit('details', profile)">
                                <i class="pi pi-pencil" aria-hidden="true"></i>
                                Edit
                            </button>
                        </template>

                        <form v-if="editing === 'details'" novalidate @submit.prevent="saveDetails">
                            <p class="form-hint"><span class="req" aria-hidden="true">*</span> Required</p>
                            <div class="fields fields--three">
                                <label>
                                    <span class="field-label">Height (cm) <span class="req" aria-hidden="true">*</span></span>
                                    <input v-model="draft.height" type="text" required inputmode="decimal"
                                        :aria-invalid="Boolean(errors.height)"
                                        :aria-describedby="errors.height ? 'height-error' : undefined"
                                        @input="delete errors.height">
                                    <span v-if="errors.height" id="height-error" class="field-error" role="alert">
                                        {{ errors.height }}
                                    </span>
                                </label>

                                <label>
                                    <span class="field-label">Weight (kg) <span class="req" aria-hidden="true">*</span></span>
                                    <input v-model="draft.weight" type="text" required inputmode="decimal"
                                        :aria-invalid="Boolean(errors.weight)"
                                        :aria-describedby="errors.weight ? 'weight-error' : undefined"
                                        @input="delete errors.weight">
                                    <span v-if="errors.weight" id="weight-error" class="field-error" role="alert">
                                        {{ errors.weight }}
                                    </span>
                                </label>

                                <label>
                                    <span class="field-label">Age <span class="req" aria-hidden="true">*</span></span>
                                    <input v-model="draft.age" type="text" required inputmode="numeric"
                                        :aria-invalid="Boolean(errors.age)"
                                        :aria-describedby="errors.age ? 'age-error' : undefined"
                                        @input="delete errors.age">
                                    <span v-if="errors.age" id="age-error" class="field-error" role="alert">
                                        {{ errors.age }}
                                    </span>
                                </label>

                                <label>
                                    <span class="field-label">CKD stage <span class="req" aria-hidden="true">*</span></span>
                                    <select v-model="draft.stage" required
                                        :aria-invalid="Boolean(errors.stage)"
                                        :aria-describedby="errors.stage ? 'stage-error' : undefined"
                                        @input="delete errors.stage">
                                        <option value="" disabled>Select a stage</option>
                                        <option v-for="stage in stages" :key="stage">{{ stage }}</option>
                                    </select>
                                    <span v-if="errors.stage" id="stage-error" class="field-error" role="alert">
                                        {{ errors.stage }}
                                    </span>
                                </label>

                                <label>
                                    <span class="field-label">On dialysis? <span class="req" aria-hidden="true">*</span></span>
                                    <select v-model="draft.dialysis" required
                                        :aria-invalid="Boolean(errors.dialysis)"
                                        :aria-describedby="errors.dialysis ? 'dialysis-error' : undefined"
                                        @input="delete errors.dialysis">
                                        <option value="" disabled>Select an option</option>
                                        <option value="no">No</option>
                                        <option value="yes">Yes</option>
                                        <option value="unknown">Not sure</option>
                                    </select>
                                    <span v-if="errors.dialysis" id="dialysis-error" class="field-error"
                                        role="alert">{{ errors.dialysis }}</span>
                                </label>

                                <label>
                                    <span class="field-label">Other chronic conditions <small>Optional</small></span>
                                    <input v-model="draft.conditions" type="text" placeholder="e.g. diabetes, hypertension"
                                        :aria-invalid="Boolean(errors.conditions)"
                                        :aria-describedby="errors.conditions ? 'conditions-error' : undefined"
                                        @input="delete errors.conditions">
                                    <span v-if="errors.conditions" id="conditions-error" class="field-error" role="alert">
                                        {{ errors.conditions }}
                                    </span>
                                </label>
                            </div>

                            <div class="form-actions">
                                <button class="primary">Save details</button>
                                <button class="secondary" type="button" @click="editing = ''">Cancel</button>
                            </div>
                        </form>

                        <dl v-else class="detail-grid">
                            <div class="detail-tile">
                                <dt>Height (cm)</dt>
                                <dd :class="{ 'is-empty': !profile.height }">{{ profile.height ? profile.height + ' cm' : 'Not set' }}</dd>
                            </div>
                            <div class="detail-tile">
                                <dt>Weight (kg)</dt>
                                <dd :class="{ 'is-empty': !profile.weight }">{{ profile.weight ? profile.weight + ' kg' : 'Not set' }}</dd>
                            </div>
                            <div class="detail-tile">
                                <dt>Age</dt>
                                <dd :class="{ 'is-empty': profile.age == null }">{{ profile.age ?? 'Not set' }}</dd>
                            </div>
                            <div class="detail-tile">
                                <dt>CKD stage</dt>
                                <dd :class="{ 'is-empty': !profile.stage }">{{ profile.stage || 'Not set' }}</dd>
                            </div>
                            <div class="detail-tile">
                                <dt>On dialysis?</dt>
                                <dd :class="{ 'is-empty': !profile.dialysis }">{{ dialysisLabels[profile.dialysis] || 'Not set' }}</dd>
                            </div>
                            <div class="detail-tile">
                                <dt>Other chronic conditions</dt>
                                <dd :class="{ 'is-empty': !profile.conditions }">{{ profile.conditions || 'None added' }}</dd>
                            </div>
                        </dl>

                        <p class="section-feedback" role="status">{{ feedbackFor('details') }}</p>
                    </GlassCard>

                    <GlassCard icon="pi-calculator" title="Calculated reference"
                        subtitle="Estimated daily requirements based on your details.">
                        <template v-if="reference">
                            <div class="reference-values">
                                <div class="value-tile">
                                    <span class="value-tile__label">Energy</span>
                                    <strong class="value-tile__value tabular">{{ reference.energy.join('–') }} kcal/day</strong>
                                    <span class="value-tile__source">KDOQI 2020 reference range for metabolically stable adults.</span>
                                </div>
                                <div class="value-tile">
                                    <span class="value-tile__label">Protein</span>
                                    <strong class="value-tile__value tabular">{{ reference.protein }} g/day</strong>
                                    <span class="value-tile__source">KDIGO 2024 reference, based on 0.8 g/kg/day.</span>
                                </div>
                            </div>
                            <p class="info-bar">
                                <i class="pi pi-info-circle" aria-hidden="true"></i>
                                <span>Use your care team's energy target to set a daily goal. Discuss the reference values
                                    with your care team before changing your intake.</span>
                            </p>
                        </template>

                        <p v-else class="info-bar">
                            <i class="pi pi-info-circle" aria-hidden="true"></i>
                            <span>Enter your details to see the reference for adults with CKD G3–G5 who are not on
                                dialysis. You can also record your care team's advice below.</span>
                        </p>
                    </GlassCard>

                    <GlassCard icon="pi-users" title="Care team recommendation"
                        subtitle="Optional targets or notes from your care team.">
                        <template #actions>
                            <button v-if="editing !== 'care'" class="secondary" type="button"
                                aria-label="Edit care team recommendation" @click="edit('care', careTeam)">
                                <i class="pi pi-pencil" aria-hidden="true"></i>
                                Edit
                            </button>
                        </template>

                        <form v-if="editing === 'care'" novalidate @submit.prevent="saveCareTeam">
                            <div class="fields fields--two">
                                <label>
                                    <span class="field-label">Energy (kcal/day) <small>Optional</small></span>
                                    <input v-model="draft.energy" type="text" inputmode="numeric"
                                        :aria-invalid="Boolean(errors.energy)"
                                        :aria-describedby="errors.energy ? 'energy-error' : undefined"
                                        @input="delete errors.energy">
                                    <span v-if="errors.energy" id="energy-error" class="field-error" role="alert">
                                        {{ errors.energy }}
                                    </span>
                                </label>

                                <label>
                                    <span class="field-label">Protein (g/day) <small>Optional</small></span>
                                    <input v-model="draft.protein" type="text" inputmode="decimal"
                                        :aria-invalid="Boolean(errors.protein)"
                                        :aria-describedby="errors.protein ? 'protein-error' : undefined"
                                        @input="delete errors.protein">
                                    <span v-if="errors.protein" id="protein-error" class="field-error" role="alert">
                                        {{ errors.protein }}
                                    </span>
                                </label>
                            </div>

                            <label class="notes-field">
                                <span class="field-label">Notes <small>Optional</small></span>
                                <textarea v-model="draft.note" :aria-invalid="Boolean(errors.note)"
                                    :aria-describedby="errors.note ? 'note-error' : undefined"
                                    @input="delete errors.note">
                                </textarea>
                                <span v-if="errors.note" id="note-error" class="field-error" role="alert">{{ errors.note }}</span>
                            </label>

                            <div class="form-actions">
                                <button class="primary">Save recommendation</button>
                                <button class="secondary" type="button" @click="editing = ''">Cancel</button>
                            </div>
                        </form>

                        <dl v-else-if="careRecommendation" class="detail-grid detail-grid--two">
                            <div v-if="careTeam.energy" class="detail-tile">
                                <dt>Energy</dt>
                                <dd class="tabular">{{ careTeam.energy }} kcal/day</dd>
                            </div>
                            <div v-if="careTeam.protein" class="detail-tile">
                                <dt>Protein</dt>
                                <dd class="tabular">{{ careTeam.protein }} g/day</dd>
                            </div>
                            <div v-if="careTeam.note" class="detail-tile detail-tile--wide">
                                <dt>Notes</dt>
                                <dd>{{ careTeam.note }}</dd>
                            </div>
                        </dl>

                        <p v-else class="inset-note">No recommendation added.</p>

                        <p class="section-feedback" role="status">{{ feedbackFor('care') }}</p>
                    </GlassCard>

                    <GlassCard icon="pi-bullseye" title="Set current goal"
                        subtitle="Choose the source for your daily targets and save as your current goal.">
                        <form novalidate @submit.prevent="saveGoal">
                            <div class="fields fields--two">
                                <label>
                                    <span class="field-label">Energy <span class="req" aria-hidden="true">*</span></span>
                                    <select v-model="energySource" required
                                        :aria-invalid="Boolean(errors.energySource)"
                                        :aria-describedby="errors.energySource ? 'energySource-error' : undefined"
                                        @input="delete errors.energySource">
                                        <option value="" disabled>Select energy goal</option>
                                        <option v-if="careTeam.energy" value="care-team">Care team · {{ careTeam.energy }}
                                            kcal/day</option>
                                    </select>
                                    <span v-if="errors.energySource" id="energySource-error" class="field-error" role="alert">
                                        {{ errors.energySource }}
                                    </span>
                                </label>

                                <label>
                                    <span class="field-label">Protein <span class="req" aria-hidden="true">*</span></span>
                                    <select v-model="proteinSource" required
                                        :aria-invalid="Boolean(errors.proteinSource)"
                                        :aria-describedby="errors.proteinSource ? 'proteinSource-error' : undefined"
                                        @input="delete errors.proteinSource">
                                        <option value="" disabled>Select protein goal</option>
                                        <option v-if="careTeam.protein" value="care-team">Care team · {{ careTeam.protein }}
                                            g/day</option>
                                        <option v-if="reference" value="reference">System reference · {{ reference.protein }}
                                            g/day</option>
                                    </select>
                                    <span v-if="errors.proteinSource" id="proteinSource-error" class="field-error" role="alert">
                                        {{ errors.proteinSource }}
                                    </span>
                                </label>
                            </div>

                            <div class="form-actions">
                                <button class="primary">Save as current goal</button>
                            </div>
                        </form>

                        <p class="section-feedback" role="status">{{ feedbackFor('goal') }}</p>
                    </GlassCard>
                </div>

                <aside class="goal-side">
                    <GlassCard icon="pi-history" title="Goal history" subtitle="Past goal records, newest first.">
                        <EmptyState v-if="!current" icon="pi-file" message="No goals saved yet." />
                        <ol v-else class="goal-history">
                            <li v-for="goal in history" :key="goal.id" class="history-item">
                                <div class="history-item__head">
                                    <strong>{{ new Date(goal.effectiveAt).toLocaleString() }}</strong>
                                    <span v-if="goal.id === current.id" class="pill">Current</span>
                                </div>
                                <p class="tabular">{{ goal.energy.value }} kcal/day · {{ sourceLabel(goal.energy.source) }}</p>
                                <p class="tabular">{{ goal.protein.value }} g/day · {{ sourceLabel(goal.protein.source) }}</p>

                                <details>
                                    <summary>Saved details</summary>
                                    <p>
                                        {{ goal.profile.stage || 'Stage not set' }} · {{ goal.profile.weight ?
                                            goal.profile.weight + ' kg' :
                                            'Weight not set' }} · {{ goal.profile.height ? goal.profile.height + ' cm' : 'Height not set' }}
                                    </p>
                                    <p v-if="goal.careTeamRecommendation?.note">{{ goal.careTeamRecommendation.note }}</p>
                                </details>
                            </li>
                        </ol>
                    </GlassCard>
                </aside>
            </div>
        </div>
    </ScreenLayout>
</template>

<style scoped>
.page-intro {
    margin-bottom: 1.5rem;
}

.eyebrow {
    margin: 0 0 0.25rem;
    color: var(--rp-muted);
    font-size: 0.8125rem;
    font-weight: 650;
    letter-spacing: 0.08em;
    text-transform: uppercase;
}

h1 {
    margin: 0;
}

.page-lead {
    margin: 0.5rem 0 0;
    color: var(--rp-text);
    font-size: 1rem;
}

.goal-layout {
    display: grid;
    grid-template-columns: minmax(0, 7fr) minmax(0, 3fr);
    align-items: start;
    gap: 1.25rem;
    margin-top: 1.25rem;
}

.goal-main {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 1.25rem;
}

.goal-side {
    position: sticky;
    top: 6.5rem;
}

/* view mode: soft tiles, edit mode: real inputs */
.detail-grid {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 0.75rem;
    margin: 0;
}

.detail-grid--two {
    grid-template-columns: repeat(2, minmax(0, 1fr));
}

.detail-tile {
    display: grid;
    align-content: start;
    gap: 0.25rem;
    padding: 0.75rem 1rem;
    border: 1px solid rgb(255 255 255 / 85%);
    border-radius: 16px;
    background: rgb(255 255 255 / 72%);
}

.detail-tile--wide {
    grid-column: 1 / -1;
}

.detail-tile dt {
    color: var(--rp-ink);
    font-size: 0.875rem;
    font-weight: 650;
}

.detail-tile dd {
    margin: 0;
    color: var(--rp-ink);
    font-weight: 500;
    overflow-wrap: anywhere;
}

.detail-tile dd.is-empty {
    color: var(--rp-muted);
    font-weight: 400;
}

.fields {
    display: grid;
    gap: 0.875rem 1rem;
    margin-block: 0.25rem 1rem;
}

.fields--three {
    grid-template-columns: repeat(3, minmax(0, 1fr));
}

.fields--two {
    grid-template-columns: repeat(2, minmax(0, 1fr));
}

label {
    display: grid;
    align-content: start;
    gap: 0.375rem;
}

.field-label {
    color: var(--rp-ink);
    font-size: 0.875rem;
    font-weight: 650;
}

.field-label small {
    margin-inline-start: 0.25rem;
    color: var(--rp-muted);
    font-size: 0.8125rem;
    font-weight: 500;
}

.req {
    color: var(--avoid-ink);
}

.form-hint {
    margin: 0 0 0.75rem;
    color: var(--rp-muted);
    font-size: 0.8125rem;
}

input,
select,
textarea {
    width: 100%;
    min-width: 0;
    min-height: 46px;
    padding: 0.625rem 0.875rem;
    border: 1px solid var(--rp-field-border);
    border-radius: 12px;
    color: var(--rp-ink);
    background-color: var(--glass-field-bg);
    transition: border-color 160ms ease, box-shadow 160ms ease;
}

textarea {
    min-height: 96px;
    resize: vertical;
}

input::placeholder {
    color: var(--rp-muted);
}

input:focus-visible,
select:focus-visible,
textarea:focus-visible {
    outline: none;
    border-color: var(--rp-lavender-strong);
    box-shadow: 0 0 0 3px rgb(106 82 158 / 25%);
}

.notes-field {
    margin-bottom: 1rem;
}

.field-error {
    color: var(--avoid-ink);
    font-size: 0.875rem;
}

[aria-invalid="true"] {
    border-color: var(--avoid-ink);
}

.form-actions {
    display: flex;
    flex-wrap: wrap;
    gap: 0.75rem;
}

.section-feedback {
    margin: 0;
    color: var(--rp-lavender-strong);
    font-weight: 650;
}

.section-feedback:not(:empty) {
    margin-top: 0.875rem;
}

.reference-values {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 0.75rem;
    margin-bottom: 0.875rem;
}

.value-tile {
    display: grid;
    align-content: start;
    gap: 0.25rem;
    padding: 0.875rem 1rem;
    border: 1px solid rgb(255 255 255 / 85%);
    border-radius: 16px;
    background: rgb(255 255 255 / 72%);
}

.value-tile__label {
    color: var(--rp-ink);
    font-size: 0.875rem;
    font-weight: 650;
}

.value-tile__value {
    color: var(--rp-ink);
    font-family: var(--font-display);
    font-size: 1.375rem;
}

.value-tile__source {
    color: var(--rp-muted);
    font-size: 0.8125rem;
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
    font-size: 0.9375rem;
}

.info-bar .pi {
    margin-top: 0.2rem;
    color: var(--rp-lavender-strong);
}

.inset-note {
    margin: 0;
    padding: 0.75rem 1rem;
    border: 1px solid rgb(255 255 255 / 85%);
    border-radius: 14px;
    color: var(--rp-text);
    background: rgb(255 255 255 / 60%);
}

.goal-history {
    display: grid;
    gap: 0.75rem;
    margin: 0;
    padding: 0;
    list-style: none;
}

.history-item {
    padding: 0.875rem 1rem;
    border: 1px solid rgb(255 255 255 / 85%);
    border-radius: 16px;
    background: rgb(255 255 255 / 72%);
}

.history-item__head {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 0.5rem;
    margin-bottom: 0.375rem;
    color: var(--rp-ink);
    font-size: 0.875rem;
}

.history-item p {
    margin: 0.25rem 0;
}

.pill {
    padding: 0.125rem 0.625rem;
    border-radius: 999px;
    color: var(--rp-lavender-strong);
    background: var(--rp-lavender-soft);
    font-size: 0.75rem;
    font-weight: 650;
}

summary {
    margin-top: 0.375rem;
    color: var(--rp-lavender-strong);
    font-size: 0.875rem;
    font-weight: 600;
    cursor: pointer;
}

@media (max-width: 1023px) {
    .goal-layout {
        grid-template-columns: minmax(0, 1fr);
    }

    .goal-side {
        position: static;
    }
}

@media (max-width: 767px) {
    .detail-grid,
    .fields--three {
        grid-template-columns: repeat(2, minmax(0, 1fr));
    }
}

@media (max-width: 520px) {
    .detail-grid,
    .detail-grid--two,
    .fields--three,
    .fields--two,
    .reference-values {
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
