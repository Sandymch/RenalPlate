<script setup>
import { computed, ref } from 'vue'
import ScreenLayout from '../components/ScreenLayout/ScreenLayout.vue'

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
</script>

<template>
    <ScreenLayout>
        <div class="goal-page">
            <h1>Nutrition Goals</h1>
            <section class="goal-card">
                <div class="card-heading">
                    <h2>Your details</h2>
                    <button v-if="editing !== 'details'" class="secondary"
                        @click="edit('details', profile)">Edit</button>
                </div>

                <form v-if="editing === 'details'" novalidate @submit.prevent="saveDetails">
                    <div class="fields">
                        <label>
                            <span>Height (cm) <small>Required</small></span>

                            <input v-model="draft.height" type="text" required inputmode="decimal"
                                :aria-invalid="Boolean(errors.height)"
                                :aria-describedby="errors.height ? 'height-error' : undefined"
                                @input="delete errors.height">
                            <span v-if="errors.height" id="height-error" class="field-error" role="alert">
                                {{ errors.height }}
                            </span>
                        </label>

                        <label><span>Weight (kg) <small>Required</small></span>
                            <input v-model="draft.weight" type="text" required inputmode="decimal"
                                :aria-invalid="Boolean(errors.weight)"
                                :aria-describedby="errors.weight ? 'weight-error' : undefined"
                                @input="delete errors.weight">
                            <span v-if="errors.weight" id="weight-error" class="field-error" role="alert">
                                {{ errors.weight }}
                            </span>
                        </label>

                        <label><span>Age <small>Required</small></span>
                            <input v-model="draft.age" type="text" required
                                inputmode="numeric" :aria-invalid="Boolean(errors.age)"
                                :aria-describedby="errors.age ? 'age-error' : undefined"
                                @input="delete errors.age">
                            <span v-if="errors.age" id="age-error" class="field-error" role="alert">
                                {{ errors.age }}
                            </span>
                        </label>

                        <label><span>CKD stage <small>Required</small></span>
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

                        <label><span>On dialysis? <small>Required</small></span>
                            <select v-model="draft.dialysis"
                                required :aria-invalid="Boolean(errors.dialysis)"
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

                        <label><span>Other chronic conditions <small>Optional</small></span>
                            <input
                                v-model="draft.conditions" type="text" :aria-invalid="Boolean(errors.conditions)"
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

                <dl v-else class="fields details">
                    <div>
                        <dt>Height</dt>
                        <dd>{{ profile.height ? profile.height + ' cm' : '—' }}</dd>
                    </div>
                    <div>
                        <dt>Weight</dt>
                        <dd>{{ profile.weight ? profile.weight + ' kg' : '—' }}</dd>
                    </div>
                    <div>
                        <dt>Age</dt>
                        <dd>{{ profile.age ?? '—' }}</dd>
                    </div>
                    <div>
                        <dt>CKD stage</dt>
                        <dd>{{ profile.stage || '—' }}</dd>
                    </div>
                    <div>
                        <dt>Dialysis</dt>
                        <dd>{{ profile.dialysis || '—' }}</dd>
                    </div>
                    <div>
                        <dt>Other chronic conditions</dt>
                        <dd>{{ profile.conditions || '—' }}</dd>
                    </div>
                </dl>
            </section>

            <section class="goal-card">
                <h2>Calculated reference</h2>
                <template v-if="reference">
                    <p><strong>{{ reference.energy.join('–') }} kcal/day</strong> · KDOQI 2020 reference range for
                        metabolically stable adults.</p>

                    <p><strong>{{ reference.protein }} g/day</strong> · KDIGO 2024 reference, based on 0.8 g/kg/day.</p>

                    <p>Use your care team's energy target to set a daily goal. Discuss the reference values with your
                        care team before changing your intake.</p>
                </template>

                <p v-else>Enter your details to see the reference for adults with CKD G3–G5 who are not on dialysis. You
                    can also record
                    your care team's advice below.</p>
            </section>

            <section class="goal-card">
                <div class="card-heading">
                    <h2>Care team recommendation</h2>
                    <button v-if="editing !== 'care'" class="secondary" @click="edit('care', careTeam)">Edit</button>
                </div>

                <form v-if="editing === 'care'" novalidate @submit.prevent="saveCareTeam">
                    <div class="fields">
                        <label><span>Energy (kcal/day) <small>Optional</small></span>
                            <input v-model="draft.energy" type="text" inputmode="numeric" :aria-invalid="Boolean(errors.energy)"
                                :aria-describedby="errors.energy ? 'energy-error' : undefined"
                                @input="delete errors.energy">
                            <span v-if="errors.energy" id="energy-error" class="field-error" role="alert">
                                {{ errors.energy }}
                            </span>
                        </label>

                        <label><span>Protein (g/day) <small>Optional</small></span>
                            <input v-model="draft.protein" type="text" inputmode="decimal" :aria-invalid="Boolean(errors.protein)"
                                :aria-describedby="errors.protein ? 'protein-error' : undefined"
                                @input="delete errors.protein">
                                <span v-if="errors.protein" id="protein-error" class="field-error" role="alert">
                                {{ errors.protein }}
                            </span>
                        </label>
                    </div>

                    <label class="notes-field"><span>Notes <small>Optional</small></span>
                        <textarea v-model="draft.note"
                            :aria-invalid="Boolean(errors.note)"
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

                <template v-else-if="careRecommendation">
                    <p v-if="careTeam.energy">Energy · {{ careTeam.energy }} kcal/day</p>
                    <p v-if="careTeam.protein">Protein · {{ careTeam.protein }} g/day</p>
                    <p v-if="careTeam.note">{{ careTeam.note }}</p>
                </template>

                <p v-else>No recommendation added.</p>
            </section>

            <section class="goal-card">
                <h2>Set current goal</h2>
                <form novalidate @submit.prevent="saveGoal">
                    <div class="fields">
                        <label><span>Energy <small>Required</small></span>
                            <select v-model="energySource" required
                                :aria-invalid="Boolean(errors.energySource)"
                                :aria-describedby="errors.energySource ? 'energySource-error' : undefined"
                                @input="delete errors.energySource">
                                <option value="" disabled>Select energy goal</option>
                                <option v-if="careTeam.energy" value="care-team">Care team · {{ careTeam.energy }}
                                    kcal/day</option>
                            </select>
                            
                            <span v-if="errors.energySource" id="energySource-error" class="field-error" role="alert">
                                {{errors.energySource }}
                            </span>
                        </label>

                        <label><span>Protein <small>Required</small></span>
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
                                {{errors.proteinSource }}
                            </span>
                        </label>
                    </div>

                    <button class="primary">Save as current goal</button>
                </form>
            </section>

            <p v-if="feedback" role="status">{{ feedback }}</p>

            <section class="goal-card">
                <h2>Goal history</h2>
                <p v-if="!current">No goals saved yet.</p>
                <ol v-else class="goal-history">
                    <li v-for="goal in history" :key="goal.id">
                        <strong>{{ new Date(goal.effectiveAt).toLocaleString() }}</strong>
                        <span v-if="goal.id === current.id"> · Current</span>
                        <p>{{ goal.energy.value }} kcal/day · {{ sourceLabel(goal.energy.source) }}</p>
                        <p>{{ goal.protein.value }} g/day · {{ sourceLabel(goal.protein.source) }}</p>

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
            </section>
        </div>
    </ScreenLayout>
</template>

<style scoped>
.goal-page {
    max-width: 52rem;
}

.goal-card {
    margin-block: 1rem;
    padding: clamp(1rem, 3vw, 1.5rem);
    border: 1px solid var(--line, #dce1ea);
    border-radius: var(--radius, 18px);
    background: var(--surface, #fff);
}

h2 {
    margin: 0 0 .75rem;
    font-size: 1.2rem;
}

.card-heading {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: 1rem;
}

.fields {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(100%, 12rem), 1fr));
    gap: .75rem;
    margin-block: .75rem;
}

label {
    display: grid;
    gap: .25rem;
}

input,
select,
textarea {
    width: 100%;
    min-height: 44px;
    padding: .5rem;
    border: 1px solid var(--line, #dce1ea);
    border-radius: 8px;
    background: var(--canvas, #f8fafc);
}

.notes-field {
    margin-bottom: .75rem;
}

label small {
    margin-inline-start: .25rem;
    color: var(--muted, #535f76);
}

.field-error {
    color: var(--avoid-ink, #8e2335);
    font-size: .875rem;
}

[aria-invalid="true"] {
    border-color: var(--avoid-ink, #8e2335);
}

.form-actions {
    display: flex;
    flex-wrap: wrap;
    gap: .75rem;
}

@media (max-width: 480px) {
    .form-actions {
        flex-direction: column;
    }

    .form-actions button {
        width: 100%;
    }
}

.details dt {
    color: var(--muted, #535f76);
}

.details dd {
    margin: 0;
    font-weight: 600;
    overflow-wrap: anywhere;
}

.goal-history {
    padding-inline-start: 1.25rem;
}

.goal-history li+li {
    margin-top: 1rem;
}

.goal-history p {
    margin: .25rem 0;
}

summary {
    cursor: pointer;
}
</style>
