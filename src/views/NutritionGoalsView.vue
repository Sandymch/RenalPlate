<script setup>
import { computed, nextTick, onMounted, ref, watch } from 'vue'
import ScreenLayout from '../components/ScreenLayout/ScreenLayout.vue'
import GlassCard from '../components/ui/GlassCard.vue'
import EmptyState from '../components/ui/EmptyState.vue'
import CurrentGoalsSummary from '../components/goals/CurrentGoalsSummary.vue'
import DietaryNeedsCard from '../components/goals/DietaryNeedsCard.vue'
import { api, ApiError } from '../api/index.js'
import { CKD_STAGES, RULES_VERSION, nutritionRules } from '../config/nutritionRules.js'
import { calculateReferencePlan } from '../services/nutritionCalculator.js'
import { localToday } from '../utils/dates.js'
import {
    energyText, proteinText, formatKg, formatExchanges, formatDate, formatDateTime, formatTimestampDate,
    nutrientStatusText, SOURCE_LABELS,
} from '../utils/format.js'

const stages = CKD_STAGES
const sexLabels = { male: 'Male', female: 'Female', prefer_not_to_say: 'Prefer not to say' }
const dialysisLabels = { no: 'No', yes: 'Yes', unknown: 'Not sure' }
const today = () => localToday() // local calendar day, not the UTC day (D-073)

// ---- data loaded through the API (mock now, teammate's backend later; D-047) ----
const loading = ref(true)
const loadError = ref('')
const profile = ref(null)
const careTeam = ref({ items: [], total: 0 })
const plans = ref({ items: [], activePlanId: null })
const customGoal = ref(null)

async function loadAll() {
    loading.value = true
    loadError.value = ''
    try {
        const [p, c, g, u] = await Promise.all([
            api.getProfile(),
            api.listCareTeamRecommendations({ limit: 3 }),
            api.listGoalPlans(),
            api.getCustomGoal(),
        ])
        profile.value = p.data
        careTeam.value = c.data
        plans.value = g.data
        customGoal.value = u.data
    } catch (error) {
        loadError.value = error instanceof ApiError ? error.message : 'Your goals could not be loaded.'
    } finally {
        loading.value = false
    }
}
onMounted(loadAll)

const current = computed(() => plans.value.items.find((plan) => plan.id === plans.value.activePlanId) ?? null)

// ---- editing state shared by the cards ----
const editing = ref('') // 'details' | 'care-new' | 'care:<id>'
const draft = ref({})
const errors = ref({})
const saving = ref('')
const feedback = ref('')
const feedbackSection = ref('') // which card shows the feedback (D-022)

function feedbackFor(section) {
    return feedbackSection.value === section ? feedback.value : ''
}

function startEdit(section, values) {
    carePrompt.value = null
    editing.value = section
    draft.value = { ...values }
    errors.value = {}
    feedback.value = ''
}

function cancelEdit() {
    editing.value = ''
    errors.value = {}
}

async function submit(section, request, successMessage) {
    errors.value = {}
    feedback.value = ''
    feedbackSection.value = section
    saving.value = section
    try {
        await request()
        editing.value = ''
        feedback.value = successMessage
        return true
    } catch (error) {
        if (error instanceof ApiError && error.fieldErrors) errors.value = { ...error.fieldErrors }
        feedback.value = error instanceof ApiError ? error.message : 'Something went wrong. Try again.'
        return false
    } finally {
        saving.value = ''
    }
}

// ---- Health Details ----
const asText = (value) => (value === null || value === undefined ? '' : String(value))

function editDetails() {
    const p = profile.value
    startEdit('details', {
        heightCm: asText(p.heightCm), weightKg: asText(p.weightKg), age: asText(p.age),
        sex: p.sex ?? '', ckdStage: p.ckdStage ?? '', dialysis: p.dialysis ?? '', otherConditions: p.otherConditions ?? '',
    })
}

function saveDetails() {
    return submit('details', async () => {
        profile.value = (await api.putProfile(draft.value)).data
    }, 'Health details saved.')
}

// ---- Calculated reference (frontend preview; the server recomputes on save, D-047) ----
const reference = computed(() => {
    if (!profile.value) return null
    const { heightCm, age, sex, ckdStage, dialysis } = profile.value
    return calculateReferencePlan({ heightCm, age, sex, ckdStage, dialysis }, nutritionRules)
})

const missingLabels = { heightCm: 'height', age: 'age', sex: 'sex', ckdStage: 'CKD stage', dialysis: 'dialysis status' }
const referenceMessage = computed(() => {
    const r = reference.value
    if (!r) return ''
    if (r.reasons.includes('unsupported:dialysis')) {
        return 'This reference is for people who are not on dialysis. Your care team will set your targets.'
    }
    if (r.reasons.includes('unsupported:dialysis-unknown')) {
        return 'Tell us whether you are on dialysis to see this reference.'
    }
    if (r.reasons.includes('unsupported:age')) return 'This reference is for adults aged 18 and over.'
    if (r.status === 'missing') {
        const missing = Object.keys(missingLabels)
            .filter((field) => r.reasons.includes(`missing:${field}`))
            .map((field) => missingLabels[field])
        const list = missing.length > 1 ? `${missing.slice(0, -1).join(', ')} and ${missing.at(-1)}` : missing[0]
        return `Add your ${list} in Health Details to see a reference.`
    }
    return ''
})

const referenceEnergyNote = computed(() => {
    const r = reference.value
    if (!r || r.energy) return ''
    if (r.reasons.includes('unsupported:sex')) return 'Energy reference is not available when sex is not specified.'
    return 'Add your sex in Health Details to see energy.'
})

// ---- Care team recommendations (dated records, latest 3, Show all; D-032, D-034, D-038) ----
const careShowAll = ref(false)
const careAll = ref([])
const careLoadingAll = ref(false)
const carePrompt = ref(null) // record just added, waiting for "Use it as your current goal?" (D-038)
const carePromptEl = ref(null)

const careRecords = computed(() => (careShowAll.value ? careAll.value : careTeam.value.items))

async function refreshCareTeam() {
    careTeam.value = (await api.listCareTeamRecommendations({ limit: 3 })).data
    if (careShowAll.value) careAll.value = (await api.listCareTeamRecommendations()).data.items
}

async function toggleCareShowAll() {
    if (careShowAll.value) {
        careShowAll.value = false
        return
    }
    careLoadingAll.value = true
    feedbackSection.value = 'care'
    feedback.value = ''
    try {
        careAll.value = (await api.listCareTeamRecommendations()).data.items
        careShowAll.value = true
    } catch (error) {
        feedback.value = error instanceof ApiError ? error.message : 'Recommendations could not be loaded.'
    } finally {
        careLoadingAll.value = false
    }
}

function editCareTeam(record) {
    if (record) {
        startEdit(`care:${record.id}`, {
            recommendedOn: record.recommendedOn ?? '', energyKcal: asText(record.energyKcal),
            proteinG: asText(record.proteinG), note: record.note ?? '',
        })
    } else {
        startEdit('care-new', { recommendedOn: today(), energyKcal: '', proteinG: '', note: '' })
    }
}

async function saveCareTeam() {
    const id = editing.value.startsWith('care:') ? editing.value.slice(5) : null
    let created = null
    const ok = await submit('care', async () => {
        if (id) await api.updateCareTeamRecommendation(id, draft.value)
        else created = (await api.createCareTeamRecommendation(draft.value)).data
        await refreshCareTeam()
    }, id ? 'Recommendation updated.' : 'Recommendation added.')
    // D-038: a new recommendation never replaces the current goal by itself; ask first
    if (ok && created) {
        carePrompt.value = created
        await nextTick()
        carePromptEl.value?.focus()
    }
}

function dismissCarePrompt() {
    carePrompt.value = null
    feedback.value = ''
    nextTick(() => document.getElementById('care-add-button')?.focus())
}

async function reviewCarePrompt() {
    const record = carePrompt.value
    carePrompt.value = null
    feedback.value = ''
    reviewedCare.value = record
    selectedMethod.value = 'care_team'
    selectedCareId.value = record.id
    goalError.value = ''
    await nextTick()
    const reduceMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    document.getElementById('set-goal-card')?.scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth', block: 'start' })
    document.getElementById('goal-method-care_team')?.focus({ preventScroll: true })
}

// ---- Custom goal: user-defined, both values required (D-033) ----
function editCustomGoal() {
    const g = customGoal.value
    startEdit('custom', { energyKcal: asText(g?.energyKcal), proteinG: asText(g?.proteinG), note: g?.note ?? '' })
}

function saveCustomGoal() {
    return submit('custom', async () => {
        customGoal.value = (await api.putCustomGoal(draft.value)).data
    }, 'Custom goal saved. Choose it in Set current goal to use it.')
}

// ---- Set current goal: choose, preview, confirm (D-022, D-041, D-050) ----
const isUsableCare = (r) => Boolean(r.recommendedOn) && (r.energyKcal != null || r.proteinG != null)
const reviewedCare = ref(null) // a record opened from the D-038 prompt that may be older than the latest 3
const selectedCareId = ref('')

// newest dated record first, the other recent ones selectable (D-032)
const careChoices = computed(() => {
    const list = careTeam.value.items.filter(isUsableCare)
    const extra = reviewedCare.value
    if (extra && isUsableCare(extra) && !list.some((r) => r.id === extra.id)) list.push(extra)
    return list
})

// the newest record is the default; a record opened from the prompt keeps its selection
watch(careChoices, (list, previous) => {
    const newestChanged = list[0]?.id !== previous?.[0]?.id
    const keepReviewed = reviewedCare.value && selectedCareId.value === reviewedCare.value.id
    if ((newestChanged && !keepReviewed) || !list.some((r) => r.id === selectedCareId.value)) {
        selectedCareId.value = list[0]?.id ?? ''
    }
}, { immediate: true })

const selectedCare = computed(() => careChoices.value.find((r) => r.id === selectedCareId.value) ?? null)

function careChoiceLabel(record, index) {
    const values = [
        record.energyKcal != null ? `${record.energyKcal} kcal` : null,
        record.proteinG != null ? `${record.proteinG} g protein` : null,
    ].filter(Boolean).join(', ')
    return `${formatDate(record.recommendedOn)} · ${values}${index === 0 ? ' (newest)' : ''}`
}

const goalOptions = computed(() => {
    const r = reference.value
    const calculatedUsable = r && (r.status === 'ok' || r.status === 'partial') &&
        (r.energy || r.protein?.kind === 'value' || r.protein?.kind === 'range')
    const care = selectedCare.value
    const custom = customGoal.value
    const active = current.value
    return [
        {
            value: 'calculated',
            title: 'Calculated reference',
            energy: calculatedUsable ? energyText(r.energy) : null,
            protein: calculatedUsable ? proteinText(r.protein) : null,
            energyNote: calculatedUsable && !r.energy ? 'Not available' : null,
            proteinNote: calculatedUsable && r.protein?.kind === 'pending' ? 'Pending confirmation' : null,
            meta: `Team-provided workbook · ${RULES_VERSION}`,
            disabledReason: calculatedUsable ? '' : (referenceMessage.value || 'Add your health details first.'),
            isCurrent: Boolean(calculatedUsable && active?.sourceType === 'calculated' &&
                energyText(active.energy) === energyText(r.energy) && proteinText(active.protein) === proteinText(r.protein)),
        },
        {
            value: 'care_team',
            title: 'Care team recommendation',
            energy: care?.energyKcal != null ? String(care.energyKcal) : null,
            protein: care?.proteinG != null ? String(care.proteinG) : null,
            proteinNote: care && care.proteinG == null ? 'Not provided by care team' : null,
            energyNote: care && care.energyKcal == null ? 'Not provided by care team' : null,
            meta: care ? `Recommended on ${formatDate(care.recommendedOn)}` : '',
            disabledReason: care ? '' : (careTeam.value.items.length
                ? 'Add a date to your care team recommendation first.'
                : 'Add a dated care team recommendation first.'),
            careTeamRecommendationId: care?.id ?? null,
            isCurrent: Boolean(care && active?.sourceType === 'care_team' &&
                active.sourceRef?.careTeamRecommendationId === care.id),
        },
        {
            value: 'custom',
            title: 'Your own goal',
            energy: custom ? String(custom.energyKcal) : null,
            protein: custom ? String(custom.proteinG) : null,
            meta: custom ? `User-defined · saved ${formatTimestampDate(custom.updatedAt)}` : '',
            disabledReason: custom ? '' : 'Add your own goal first.',
            isCurrent: Boolean(custom && active?.sourceType === 'custom' &&
                active.energy?.value === custom.energyKcal && active.protein?.value === custom.proteinG),
        },
    ]
})

const selectedMethod = ref('')
const goalError = ref('')
const previewOpen = ref(false)
const previewHeading = ref(null)

const selectedOption = computed(() => goalOptions.value.find((o) => o.value === selectedMethod.value) ?? null)

// close the preview whenever the choice changes, so it never shows stale values
watch([selectedMethod, selectedCareId], () => { previewOpen.value = false })

const previewNotes = computed(() => {
    const option = selectedOption.value
    if (!option) return []
    const notes = []
    if (!option.energy) notes.push(`Energy: ${option.energyNote || 'Not available'}. Home will not show an energy bar.`)
    if (!option.protein) notes.push(`Protein: ${option.proteinNote || 'Not available'}. Home will not show a protein bar.`)
    if (option.value === 'calculated') {
        notes.push('Reference only, from the team-provided workbook. Check these targets with your care team.')
    }
    if (option.value === 'custom') notes.push('You set these values yourself. Check them with your care team when you can.')
    return notes
})

async function reviewGoal() {
    goalError.value = ''
    feedback.value = ''
    const option = selectedOption.value
    if (!option || option.disabledReason) {
        goalError.value = 'Choose where your goal comes from.'
        return
    }
    if (option.isCurrent) {
        goalError.value = 'This is already your current goal.'
        return
    }
    previewOpen.value = true
    await nextTick()
    previewHeading.value?.focus()
}

function backFromPreview() {
    previewOpen.value = false
    nextTick(() => document.getElementById(`goal-method-${selectedMethod.value}`)?.focus())
}

async function confirmGoal() {
    const option = selectedOption.value
    if (!option || option.disabledReason) return
    const body = {
        calculated: { sourceType: 'calculated', rulesVersion: RULES_VERSION },
        care_team: { sourceType: 'care_team', sourceRef: { careTeamRecommendationId: option.careTeamRecommendationId } },
        custom: { sourceType: 'custom' },
    }[option.value]
    carePrompt.value = null
    const ok = await submit('goal', async () => {
        await api.createGoalPlan(body)
        plans.value = (await api.listGoalPlans()).data
    }, 'Current goal saved. History updated.')
    if (ok) {
        previewOpen.value = false
        selectedMethod.value = ''
        reviewedCare.value = null
        await nextTick()
        document.getElementById('goal-feedback')?.focus()
    }
}

// D-039: a migrated goal stays current, with a notice
const isLegacyCurrent = computed(() => current.value?.sourceType === 'legacy')

function goToSetGoal() {
    const reduceMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    document.getElementById('set-goal-card')?.scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth', block: 'start' })
    // focus the first option that can be chosen; if none can, the card heading (its reasons explain why)
    const target = document.querySelector('#set-goal-card input[name="goal-method"]:not(:disabled)') ??
        document.querySelector('#set-goal-card h2')
    if (target && target.tagName === 'H2') target.setAttribute('tabindex', '-1')
    target?.focus({ preventScroll: true })
}

// ---- History ----
function historyLine(plan, nutrient) {
    const text = nutrient === 'energy' ? energyText(plan.energy) : proteinText(plan.protein)
    const unit = nutrient === 'energy' ? 'kcal/day' : 'g/day'
    const status = nutrientStatusText(plan, nutrient)
    if (!text) return status
    // the source is already shown above each record; repeat it only for legacy plans with mixed sources
    return plan.sourceType === 'legacy' ? `${text} ${unit} · ${status}` : `${text} ${unit}`
}
</script>

<template>
    <ScreenLayout>
        <div class="goal-page">
            <header class="page-intro">
                <p class="eyebrow">Personal nutrition</p>
                <h1>Nutrition Goals</h1>
                <p class="page-lead">Manage your personal details, reference estimates, and daily nutrition goals.</p>
            </header>

            <p v-if="loading" class="info-bar" role="status">
                <i class="pi pi-spin pi-spinner" aria-hidden="true"></i>
                <span>Loading your goals…</span>
            </p>

            <div v-else-if="loadError" class="info-bar info-bar--error" role="alert">
                <i class="pi pi-exclamation-circle" aria-hidden="true"></i>
                <span>{{ loadError }}</span>
                <button class="secondary" type="button" @click="loadAll">Try again</button>
            </div>

            <template v-else>
                <CurrentGoalsSummary :plan="current" :reference-protein="reference?.protein ?? null" />

                <div v-if="isLegacyCurrent" class="info-bar legacy-notice">
                    <i class="pi pi-info-circle" aria-hidden="true"></i>
                    <span>
                        Your current goal was set with the previous method. You can keep it, or choose a calculated reference,
                        a care team recommendation or your own goal.
                    </span>
                    <button class="secondary" type="button" @click="goToSetGoal">Review options</button>
                </div>

                <div class="goal-layout">
                    <div class="goal-main">
                        <GlassCard icon="pi-user" title="Health Details"
                            subtitle="Personal information used for nutrition reference estimates.">
                            <template #actions>
                                <button v-if="editing !== 'details'" class="secondary" type="button"
                                    aria-label="Edit health details" @click="editDetails">
                                    <i class="pi pi-pencil" aria-hidden="true"></i>
                                    Edit
                                </button>
                            </template>

                            <form v-if="editing === 'details'" novalidate @submit.prevent="saveDetails">
                                <p class="form-hint"><span class="req" aria-hidden="true">*</span> Required</p>
                                <div class="fields fields--three">
                                    <div class="field">
                                        <label class="field-label" for="field-heightCm">Height (cm) <span class="req" aria-hidden="true">*</span></label>
                                        <input id="field-heightCm" v-model="draft.heightCm" type="text" required inputmode="decimal"
                                            :aria-invalid="Boolean(errors.heightCm)"
                                            :aria-describedby="errors.heightCm ? 'heightCm-error' : undefined"
                                            @input="delete errors.heightCm">
                                        <span v-if="errors.heightCm" id="heightCm-error" class="field-error" role="alert">{{ errors.heightCm }}</span>
                                    </div>

                                    <div class="field">
                                        <label class="field-label" for="field-weightKg">Weight (kg) <span class="req" aria-hidden="true">*</span></label>
                                        <input id="field-weightKg" v-model="draft.weightKg" type="text" required inputmode="decimal"
                                            :aria-invalid="Boolean(errors.weightKg)"
                                            :aria-describedby="errors.weightKg ? 'weightKg-error' : undefined"
                                            @input="delete errors.weightKg">
                                        <span v-if="errors.weightKg" id="weightKg-error" class="field-error" role="alert">{{ errors.weightKg }}</span>
                                    </div>

                                    <div class="field">
                                        <label class="field-label" for="field-age">Age <span class="req" aria-hidden="true">*</span></label>
                                        <input id="field-age" v-model="draft.age" type="text" required inputmode="numeric"
                                            :aria-invalid="Boolean(errors.age)"
                                            :aria-describedby="errors.age ? 'age-error' : undefined"
                                            @input="delete errors.age">
                                        <span v-if="errors.age" id="age-error" class="field-error" role="alert">{{ errors.age }}</span>
                                    </div>

                                    <div class="field">
                                        <label class="field-label" for="field-sex">Sex <span class="req" aria-hidden="true">*</span></label>
                                        <select id="field-sex" v-model="draft.sex" required
                                            :aria-invalid="Boolean(errors.sex)"
                                            :aria-describedby="errors.sex ? 'sex-error' : 'sex-hint'"
                                            @change="delete errors.sex">
                                            <option value="" disabled>Select an option</option>
                                            <option value="male">Male</option>
                                            <option value="female">Female</option>
                                            <option value="prefer_not_to_say">Prefer not to say</option>
                                        </select>
                                        <span v-if="errors.sex" id="sex-error" class="field-error" role="alert">{{ errors.sex }}</span>
                                        <span v-else id="sex-hint" class="field-hint">Used for the energy reference.</span>
                                    </div>

                                    <div class="field">
                                        <label class="field-label" for="field-ckdStage">CKD stage <span class="req" aria-hidden="true">*</span></label>
                                        <select id="field-ckdStage" v-model="draft.ckdStage" required
                                            :aria-invalid="Boolean(errors.ckdStage)"
                                            :aria-describedby="errors.ckdStage ? 'ckdStage-error' : undefined"
                                            @change="delete errors.ckdStage">
                                            <option value="" disabled>Select a stage</option>
                                            <option v-for="stage in stages" :key="stage">{{ stage }}</option>
                                        </select>
                                        <span v-if="errors.ckdStage" id="ckdStage-error" class="field-error" role="alert">{{ errors.ckdStage }}</span>
                                    </div>

                                    <div class="field">
                                        <label class="field-label" for="field-dialysis">On dialysis? <span class="req" aria-hidden="true">*</span></label>
                                        <select id="field-dialysis" v-model="draft.dialysis" required
                                            :aria-invalid="Boolean(errors.dialysis)"
                                            :aria-describedby="errors.dialysis ? 'dialysis-error' : undefined"
                                            @change="delete errors.dialysis">
                                            <option value="" disabled>Select an option</option>
                                            <option value="no">No</option>
                                            <option value="yes">Yes</option>
                                            <option value="unknown">Not sure</option>
                                        </select>
                                        <span v-if="errors.dialysis" id="dialysis-error" class="field-error" role="alert">{{ errors.dialysis }}</span>
                                    </div>
                                </div>

                                <div class="field notes-field">
                                    <label class="field-label" for="field-otherConditions">Other chronic conditions <small>Optional</small></label>
                                    <input id="field-otherConditions" v-model="draft.otherConditions" type="text" placeholder="e.g. diabetes, hypertension"
                                        :aria-invalid="Boolean(errors.otherConditions)"
                                        :aria-describedby="errors.otherConditions ? 'otherConditions-error' : undefined"
                                        @input="delete errors.otherConditions">
                                    <span v-if="errors.otherConditions" id="otherConditions-error" class="field-error" role="alert">{{ errors.otherConditions }}</span>
                                </div>

                                <div class="form-actions">
                                    <button class="primary" :disabled="saving === 'details'">
                                        {{ saving === 'details' ? 'Saving…' : 'Save details' }}
                                    </button>
                                    <button class="secondary" type="button" @click="cancelEdit">Cancel</button>
                                </div>
                            </form>

                            <dl v-else class="detail-grid">
                                <div class="detail-tile">
                                    <dt>Height (cm)</dt>
                                    <dd :class="{ 'is-empty': profile.heightCm == null }">{{ profile.heightCm != null ? profile.heightCm + ' cm' : 'Not set' }}</dd>
                                </div>
                                <div class="detail-tile">
                                    <dt>Weight (kg)</dt>
                                    <dd :class="{ 'is-empty': profile.weightKg == null }">{{ profile.weightKg != null ? profile.weightKg + ' kg' : 'Not set' }}</dd>
                                </div>
                                <div class="detail-tile">
                                    <dt>Age</dt>
                                    <dd :class="{ 'is-empty': profile.age == null }">{{ profile.age ?? 'Not set' }}</dd>
                                </div>
                                <div class="detail-tile">
                                    <dt>Sex</dt>
                                    <dd :class="{ 'is-empty': !profile.sex }">{{ sexLabels[profile.sex] || 'Not set' }}</dd>
                                </div>
                                <div class="detail-tile">
                                    <dt>CKD stage</dt>
                                    <dd :class="{ 'is-empty': !profile.ckdStage }">{{ profile.ckdStage || 'Not set' }}</dd>
                                </div>
                                <div class="detail-tile">
                                    <dt>On dialysis?</dt>
                                    <dd :class="{ 'is-empty': !profile.dialysis }">{{ dialysisLabels[profile.dialysis] || 'Not set' }}</dd>
                                </div>
                                <div class="detail-tile detail-tile--wide">
                                    <dt>Other chronic conditions</dt>
                                    <dd :class="{ 'is-empty': !profile.otherConditions }">{{ profile.otherConditions || 'None added' }}</dd>
                                </div>
                            </dl>

                            <p class="section-feedback" role="status">{{ feedbackFor('details') }}</p>
                        </GlassCard>

                        <DietaryNeedsCard />

                        <GlassCard icon="pi-calculator" title="Calculated reference"
                            subtitle="Estimated daily requirements based on your details.">
                            <p v-if="referenceMessage" class="info-bar">
                                <i class="pi pi-info-circle" aria-hidden="true"></i>
                                <span>{{ referenceMessage }}</span>
                            </p>

                            <template v-else-if="reference">
                                <div class="reference-values reference-values--three">
                                    <div class="value-tile">
                                        <span class="value-tile__label">Ideal body weight</span>
                                        <strong class="value-tile__value tabular">{{ formatKg(reference.ibwKg) }} kg</strong>
                                        <span class="value-tile__source">22 × height (m)²</span>
                                    </div>
                                    <div class="value-tile">
                                        <span class="value-tile__label">Energy</span>
                                        <strong v-if="reference.energy" class="value-tile__value tabular">{{ energyText(reference.energy) }} kcal/day</strong>
                                        <strong v-else class="value-tile__value value-tile__value--muted">Not available</strong>
                                        <span class="value-tile__source">
                                            {{ reference.energy
                                                ? `${reference.energy.coefficients[0]}–${reference.energy.coefficients[1]} kcal per kg ideal body weight`
                                                : referenceEnergyNote }}
                                        </span>
                                    </div>
                                    <div class="value-tile">
                                        <span class="value-tile__label">Protein</span>
                                        <template v-if="reference.protein?.kind === 'value'">
                                            <strong class="value-tile__value tabular">{{ proteinText(reference.protein) }} g/day</strong>
                                            <span class="value-tile__source">About {{ formatExchanges(reference.protein.value) }} exchanges (7 g each) · {{ reference.protein.factor }} g per kg ideal body weight</span>
                                        </template>
                                        <template v-else>
                                            <strong class="value-tile__value value-tile__value--muted">Pending confirmation</strong>
                                            <span class="value-tile__source">The protein rule for this stage is still being confirmed.</span>
                                        </template>
                                    </div>
                                </div>
                                <p class="info-bar">
                                    <i class="pi pi-info-circle" aria-hidden="true"></i>
                                    <span>Reference only, not a personal prescription. Sodium: less than {{ nutritionRules.sodium.maxSodiumGPerDay }} g a day (about {{ nutritionRules.sodium.maxSaltGPerDay }} g salt).
                                        Source: team-provided CKD nutrition workbook ({{ RULES_VERSION }}). Discuss these values with your care team.</span>
                                </p>
                            </template>
                        </GlassCard>

                        <GlassCard icon="pi-users" title="Care team recommendation"
                            subtitle="Dated targets or notes from your care team, newest first.">
                            <template #actions>
                                <button v-if="!editing.startsWith('care')" id="care-add-button" class="secondary" type="button"
                                    aria-label="Add care team recommendation" @click="editCareTeam(null)">
                                    <i class="pi pi-plus" aria-hidden="true"></i>
                                    Add
                                </button>
                            </template>

                            <form v-if="editing.startsWith('care')" class="care-form" novalidate @submit.prevent="saveCareTeam">
                                <p class="form-hint">Enter the date and at least one value your care team gave you.</p>
                                <div class="fields fields--three">
                                    <div class="field">
                                        <label class="field-label" for="field-recommendedOn">Recommendation date <span class="req" aria-hidden="true">*</span></label>
                                        <input id="field-recommendedOn" v-model="draft.recommendedOn" type="date" required :max="today()"
                                            :aria-invalid="Boolean(errors.recommendedOn)"
                                            :aria-describedby="errors.recommendedOn ? 'recommendedOn-error' : undefined"
                                            @input="delete errors.recommendedOn">
                                        <span v-if="errors.recommendedOn" id="recommendedOn-error" class="field-error" role="alert">{{ errors.recommendedOn }}</span>
                                    </div>
                                    <div class="field">
                                        <label class="field-label" for="field-energyKcal">Energy (kcal/day) <small>Optional</small></label>
                                        <input id="field-energyKcal" v-model="draft.energyKcal" type="text" inputmode="numeric"
                                            :aria-invalid="Boolean(errors.energyKcal || errors.values)"
                                            :aria-describedby="errors.energyKcal ? 'energyKcal-error' : (errors.values ? 'values-error' : undefined)"
                                            @input="delete errors.energyKcal; delete errors.values">
                                        <span v-if="errors.energyKcal" id="energyKcal-error" class="field-error" role="alert">{{ errors.energyKcal }}</span>
                                    </div>
                                    <div class="field">
                                        <label class="field-label" for="field-proteinG">Protein (g/day) <small>Optional</small></label>
                                        <input id="field-proteinG" v-model="draft.proteinG" type="text" inputmode="decimal"
                                            :aria-invalid="Boolean(errors.proteinG || errors.values)"
                                            :aria-describedby="errors.proteinG ? 'proteinG-error' : (errors.values ? 'values-error' : undefined)"
                                            @input="delete errors.proteinG; delete errors.values">
                                        <span v-if="errors.proteinG" id="proteinG-error" class="field-error" role="alert">{{ errors.proteinG }}</span>
                                    </div>
                                </div>
                                <p v-if="errors.values" id="values-error" class="field-error" role="alert">{{ errors.values }}</p>

                                <div class="field notes-field">
                                    <label class="field-label" for="field-note">Notes <small>Optional</small></label>
                                    <textarea id="field-note" v-model="draft.note" :aria-invalid="Boolean(errors.note)"
                                        :aria-describedby="errors.note ? 'note-error' : undefined"
                                        @input="delete errors.note"></textarea>
                                    <span v-if="errors.note" id="note-error" class="field-error" role="alert">{{ errors.note }}</span>
                                </div>

                                <div class="form-actions">
                                    <button class="primary" :disabled="saving === 'care'">
                                        {{ saving === 'care' ? 'Saving…' : 'Save recommendation' }}
                                    </button>
                                    <button class="secondary" type="button" @click="cancelEdit">Cancel</button>
                                </div>
                            </form>

                            <ul v-else-if="careRecords.length" id="care-record-list" class="record-list">
                                <li v-for="record in careRecords" :key="record.id" class="record">
                                    <div class="record__head">
                                        <strong v-if="record.recommendedOn">{{ formatDate(record.recommendedOn) }}</strong>
                                        <strong v-else class="record__undated">
                                            <i class="pi pi-exclamation-triangle" aria-hidden="true"></i>
                                            Date not recorded
                                        </strong>
                                        <button class="link-button" type="button"
                                            :aria-label="`Edit recommendation ${record.recommendedOn ? 'from ' + formatDate(record.recommendedOn) : 'without a date'}`"
                                            @click="editCareTeam(record)">
                                            {{ record.recommendedOn ? 'Edit' : 'Add date' }}
                                        </button>
                                    </div>
                                    <p class="tabular">
                                        Energy: {{ record.energyKcal != null ? `${record.energyKcal} kcal/day` : 'Not provided' }}
                                        · Protein: {{ record.proteinG != null ? `${record.proteinG} g/day` : 'Not provided' }}
                                    </p>
                                    <p v-if="record.note" class="record__note">{{ record.note }}</p>
                                </li>
                            </ul>

                            <p v-else class="inset-note">No recommendation added.</p>

                            <button v-if="!editing.startsWith('care') && careTeam.total > 3" class="link-button show-all" type="button"
                                aria-controls="care-record-list" :aria-expanded="careShowAll" :disabled="careLoadingAll"
                                @click="toggleCareShowAll">
                                {{ careLoadingAll ? 'Loading…' : (careShowAll ? 'Show latest 3' : `Show all (${careTeam.total})`) }}
                            </button>

                            <div v-if="carePrompt" ref="carePromptEl" class="care-prompt" role="status" tabindex="-1">
                                <p>
                                    <strong>Recommendation added.</strong>
                                    Use it as your current goal? Your current goal stays the same until you save a new one.
                                </p>
                                <div class="care-prompt__actions">
                                    <button class="primary" type="button" @click="reviewCarePrompt">Review</button>
                                    <button class="secondary" type="button" @click="dismissCarePrompt">Not now</button>
                                </div>
                            </div>
                            <p v-else class="section-feedback" role="status">{{ feedbackFor('care') }}</p>
                        </GlassCard>

                        <GlassCard icon="pi-sliders-h" title="Your own goal"
                            subtitle="Targets you set yourself. Both energy and protein are needed.">
                            <template #actions>
                                <button v-if="editing !== 'custom'" class="secondary" type="button"
                                    :aria-label="customGoal ? 'Edit your own goal' : 'Add your own goal'" @click="editCustomGoal">
                                    <i :class="['pi', customGoal ? 'pi-pencil' : 'pi-plus']" aria-hidden="true"></i>
                                    {{ customGoal ? 'Edit' : 'Add' }}
                                </button>
                            </template>

                            <form v-if="editing === 'custom'" novalidate @submit.prevent="saveCustomGoal">
                                <p class="form-hint">If your care team gave you these numbers, add them under Care team recommendation instead, so the date is kept.</p>
                                <div class="fields fields--two">
                                    <div class="field">
                                        <label class="field-label" for="field-custom-energy">Energy (kcal/day) <span class="req" aria-hidden="true">*</span></label>
                                        <input id="field-custom-energy" v-model="draft.energyKcal" type="text" inputmode="numeric" required
                                            :aria-invalid="Boolean(errors.energyKcal)"
                                            :aria-describedby="errors.energyKcal ? 'custom-energy-error' : undefined"
                                            @input="delete errors.energyKcal">
                                        <span v-if="errors.energyKcal" id="custom-energy-error" class="field-error" role="alert">{{ errors.energyKcal }}</span>
                                    </div>
                                    <div class="field">
                                        <label class="field-label" for="field-custom-protein">Protein (g/day) <span class="req" aria-hidden="true">*</span></label>
                                        <input id="field-custom-protein" v-model="draft.proteinG" type="text" inputmode="decimal" required
                                            :aria-invalid="Boolean(errors.proteinG)"
                                            :aria-describedby="errors.proteinG ? 'custom-protein-error' : undefined"
                                            @input="delete errors.proteinG">
                                        <span v-if="errors.proteinG" id="custom-protein-error" class="field-error" role="alert">{{ errors.proteinG }}</span>
                                    </div>
                                </div>
                                <div class="field notes-field">
                                    <label class="field-label" for="field-custom-note">Notes <small>Optional</small></label>
                                    <textarea id="field-custom-note" v-model="draft.note" :aria-invalid="Boolean(errors.note)"
                                        :aria-describedby="errors.note ? 'custom-note-error' : undefined" @input="delete errors.note"></textarea>
                                    <span v-if="errors.note" id="custom-note-error" class="field-error" role="alert">{{ errors.note }}</span>
                                </div>
                                <div class="form-actions">
                                    <button class="primary" :disabled="saving === 'custom'">{{ saving === 'custom' ? 'Saving…' : 'Save own goal' }}</button>
                                    <button class="secondary" type="button" @click="cancelEdit">Cancel</button>
                                </div>
                            </form>

                            <template v-else-if="customGoal">
                                <dl class="reference-values">
                                    <div class="value-tile">
                                        <dt class="value-tile__label">Energy</dt>
                                        <dd class="value-tile__value tabular">{{ customGoal.energyKcal }} <small>kcal/day</small></dd>
                                    </div>
                                    <div class="value-tile">
                                        <dt class="value-tile__label">Protein</dt>
                                        <dd class="value-tile__value tabular">{{ customGoal.proteinG }} <small>g/day</small></dd>
                                        <dd class="value-tile__source">About {{ formatExchanges(customGoal.proteinG) }} exchanges (7 g each)</dd>
                                    </div>
                                </dl>
                                <p v-if="customGoal.note" class="record__note">{{ customGoal.note }}</p>
                            </template>
                            <p v-else class="inset-note">No own goal added.</p>

                            <p class="section-feedback" role="status">{{ feedbackFor('custom') }}</p>
                        </GlassCard>

                        <GlassCard id="set-goal-card" icon="pi-bullseye" title="Set current goal"
                            subtitle="Choose where your daily targets come from, review, then confirm.">
                            <form v-if="!previewOpen" novalidate @submit.prevent="reviewGoal">
                                <fieldset class="option-group" :aria-describedby="goalError ? 'goal-error' : undefined">
                                    <legend class="sr-only">Goal method</legend>
                                    <label v-for="option in goalOptions" :key="option.value"
                                        class="option-card" :class="{ 'is-disabled': option.disabledReason, 'is-selected': selectedMethod === option.value }">
                                        <input :id="`goal-method-${option.value}`" v-model="selectedMethod" type="radio" name="goal-method" :value="option.value"
                                            :disabled="Boolean(option.disabledReason)" @change="goalError = ''">
                                        <span class="option-card__body">
                                            <span class="option-card__title">
                                                {{ option.title }}
                                                <span v-if="option.isCurrent" class="pill">Current</span>
                                            </span>
                                            <span v-if="option.disabledReason" class="option-card__reason">{{ option.disabledReason }}</span>
                                            <template v-else>
                                                <span class="option-card__values tabular">
                                                    Energy: {{ option.energy ? `${option.energy} kcal/day` : (option.energyNote || 'Not available') }}
                                                    · Protein: {{ option.protein ? `${option.protein} g/day` : (option.proteinNote || 'Not available') }}
                                                </span>
                                                <span class="option-card__meta">{{ option.meta }}</span>
                                            </template>
                                        </span>
                                    </label>
                                </fieldset>
                                <p v-if="goalError" id="goal-error" class="field-error" role="alert">{{ goalError }}</p>

                                <div v-if="selectedMethod === 'care_team' && careChoices.length > 1" class="field care-choice">
                                    <label class="field-label" for="field-care-choice">Which recommendation?</label>
                                    <select id="field-care-choice" v-model="selectedCareId">
                                        <option v-for="(record, index) in careChoices" :key="record.id" :value="record.id">
                                            {{ careChoiceLabel(record, index) }}
                                        </option>
                                    </select>
                                </div>

                                <div class="form-actions">
                                    <button class="primary">Review change</button>
                                </div>
                            </form>

                            <div v-else class="goal-preview">
                                <h3 ref="previewHeading" class="goal-preview__title" tabindex="-1">Review your new goal</h3>
                                <table class="goal-preview__table">
                                    <caption class="sr-only">Current goal compared with the new goal</caption>
                                    <thead>
                                        <tr>
                                            <th scope="col"><span class="sr-only">Nutrient</span></th>
                                            <th scope="col">Now</th>
                                            <th scope="col">New</th>
                                        </tr>
                                    </thead>
                                    <tbody class="tabular">
                                        <tr>
                                            <th scope="row">Energy</th>
                                            <td>{{ energyText(current?.energy) ? `${energyText(current.energy)} kcal/day` : 'Not set' }}</td>
                                            <td><strong>{{ selectedOption.energy ? `${selectedOption.energy} kcal/day` : (selectedOption.energyNote || 'Not available') }}</strong></td>
                                        </tr>
                                        <tr>
                                            <th scope="row">Protein</th>
                                            <td>{{ proteinText(current?.protein) ? `${proteinText(current.protein)} g/day` : 'Not set' }}</td>
                                            <td><strong>{{ selectedOption.protein ? `${selectedOption.protein} g/day` : (selectedOption.proteinNote || 'Not available') }}</strong></td>
                                        </tr>
                                        <tr>
                                            <th scope="row">Source</th>
                                            <td>{{ current ? SOURCE_LABELS[current.sourceType] : 'None' }}</td>
                                            <td><strong>{{ selectedOption.title }}</strong><br><small>{{ selectedOption.meta }}</small></td>
                                        </tr>
                                    </tbody>
                                </table>
                                <ul v-if="previewNotes.length" class="goal-preview__notes">
                                    <li v-for="note in previewNotes" :key="note">{{ note }}</li>
                                </ul>
                                <p class="field-hint">Your earlier goal stays in Goal history.</p>
                                <div class="form-actions">
                                    <button class="primary" type="button" :disabled="saving === 'goal'" @click="confirmGoal">
                                        {{ saving === 'goal' ? 'Saving…' : 'Confirm and save' }}
                                    </button>
                                    <button class="secondary" type="button" :disabled="saving === 'goal'" @click="backFromPreview">Back</button>
                                </div>
                            </div>

                            <p id="goal-feedback" class="section-feedback" role="status" tabindex="-1">{{ feedbackFor('goal') }}</p>
                        </GlassCard>
                    </div>

                    <aside class="goal-side">
                        <GlassCard icon="pi-history" title="Goal history" subtitle="Past goal records, newest first.">
                            <EmptyState v-if="!plans.items.length" icon="pi-file" message="No goals saved yet." />
                            <ol v-else class="goal-history">
                                <li v-for="plan in plans.items" :key="plan.id" class="history-item">
                                    <div class="history-item__head">
                                        <strong>{{ formatDateTime(plan.effectiveAt) }}</strong>
                                        <span v-if="plan.id === plans.activePlanId" class="pill">Current</span>
                                    </div>
                                    <p class="history-item__source">{{ SOURCE_LABELS[plan.sourceType] }}</p>
                                    <p class="tabular">{{ historyLine(plan, 'energy') }}</p>
                                    <p class="tabular">{{ historyLine(plan, 'protein') }}</p>

                                    <details v-if="plan.calculation || plan.sourceRef || plan.note">
                                        <summary>Saved details</summary>
                                        <p v-if="plan.sourceRef?.recommendedOn">Recommended on {{ formatDate(plan.sourceRef.recommendedOn) }}</p>
                                        <p v-if="plan.calculation?.version && plan.sourceType === 'calculated'">
                                            {{ plan.calculation.version }} · {{ plan.calculation.inputsSnapshot.ckdStage }} ·
                                            {{ plan.calculation.inputsSnapshot.heightCm }} cm · age {{ plan.calculation.inputsSnapshot.age }}
                                        </p>
                                        <p v-if="plan.sourceType === 'legacy'">Set with the previous method.</p>
                                        <p v-if="plan.note">{{ plan.note }}</p>
                                    </details>
                                </li>
                            </ol>
                        </GlassCard>
                    </aside>
                </div>
            </template>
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

.field {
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
.field-hint {
    color: var(--rp-muted);
    font-size: 0.8125rem;
}

.reference-values--three {
    grid-template-columns: repeat(3, minmax(0, 1fr));
}

.value-tile__value--muted {
    color: var(--rp-muted);
    font-size: 1.125rem;
}

.info-bar--error {
    align-items: center;
    background: var(--avoid-bg);
    color: var(--avoid-ink);
}

.info-bar--error .pi {
    color: var(--avoid-ink);
}

.record-list {
    display: grid;
    gap: 0.75rem;
    margin: 0;
    padding: 0;
    list-style: none;
}

.record {
    padding: 0.75rem 1rem;
    border: 1px solid rgb(255 255 255 / 85%);
    border-radius: 16px;
    background: rgb(255 255 255 / 72%);
}

.record__head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.5rem;
    color: var(--rp-ink);
}

.record__undated {
    display: inline-flex;
    align-items: center;
    gap: 0.375rem;
    color: var(--caution-ink);
}

.record p {
    margin: 0.25rem 0 0;
}

.record__note {
    color: var(--rp-muted);
    font-size: 0.875rem;
}

.link-button {
    min-height: 44px;
    padding: 0 0.5rem;
    border: 0;
    color: var(--rp-lavender-strong);
    background: none;
    font-weight: 650;
    text-decoration: underline;
    text-underline-offset: 3px;
}

.show-all {
    margin-top: 0.75rem;
}

.care-prompt {
    display: grid;
    gap: 0.75rem;
    margin-top: 0.875rem;
    padding: 0.875rem 1rem;
    border: 1px solid rgb(106 82 158 / 30%);
    border-radius: 14px;
    color: var(--rp-text);
    background: rgb(233 225 250 / 70%);
}

.care-prompt:focus-visible {
    outline: 3px solid rgb(106 82 158 / 45%);
    outline-offset: 2px;
}

.care-prompt p {
    margin: 0;
}

.care-prompt__actions {
    display: flex;
    flex-wrap: wrap;
    gap: 0.75rem;
}

.legacy-notice {
    align-items: center;
    flex-wrap: wrap;
    margin-top: 1rem;
}

.legacy-notice span {
    flex: 1 1 16rem;
}

.reference-values dd {
    margin: 0;
}

.goal-preview {
    display: grid;
    gap: 0.875rem;
}

.goal-preview__title {
    margin: 0;
    font-size: 1.0625rem;
}

.goal-preview__title:focus-visible,
#goal-feedback:focus-visible {
    outline: 3px solid rgb(106 82 158 / 45%);
    outline-offset: 2px;
}

.goal-preview__table {
    width: 100%;
    border-collapse: collapse;
    border-radius: 14px;
    overflow: hidden;
    background: rgb(255 255 255 / 72%);
}

.goal-preview__table th,
.goal-preview__table td {
    padding: 0.625rem 0.875rem;
    border-bottom: 1px solid var(--rp-border);
    text-align: start;
    vertical-align: top;
}

.goal-preview__table thead th {
    color: var(--rp-muted);
    font-size: 0.8125rem;
    font-weight: 650;
}

.goal-preview__table tbody th {
    color: var(--rp-ink);
    font-weight: 650;
}

.goal-preview__table small {
    color: var(--rp-muted);
}

.goal-preview__notes {
    display: grid;
    gap: 0.375rem;
    margin: 0;
    padding: 0.75rem 1rem 0.75rem 2rem;
    border-radius: 14px;
    color: var(--rp-text);
    background: rgb(233 225 250 / 70%);
}

.care-choice {
    margin-bottom: 1rem;
}

#set-goal-card {
    scroll-margin-top: 6rem;
}

.care-form {
    margin-bottom: 0.5rem;
}

.option-group {
    display: grid;
    min-width: 0;
    gap: 0.75rem;
    margin: 0 0 1rem;
    padding: 0;
    border: 0;
}

.option-card {
    display: flex;
    align-items: flex-start;
    gap: 0.75rem;
    padding: 0.875rem 1rem;
    border: 1px solid rgb(255 255 255 / 85%);
    border-radius: 16px;
    background: rgb(255 255 255 / 72%);
    cursor: pointer;
    transition: border-color 160ms ease, box-shadow 160ms ease;
}

.option-card.is-selected {
    border-color: var(--rp-lavender-strong);
    box-shadow: 0 0 0 3px rgb(106 82 158 / 18%);
}

.option-card.is-disabled {
    cursor: default;
    opacity: 0.85;
}

.option-card input[type="radio"] {
    width: 1.125rem;
    min-width: 1.125rem;
    min-height: 1.125rem;
    margin-top: 0.2rem;
    padding: 0;
    accent-color: var(--rp-lavender-strong);
}

.option-card__body {
    display: grid;
    gap: 0.25rem;
}

.option-card__title {
    color: var(--rp-ink);
    font-weight: 650;
}

.option-card__values {
    color: var(--rp-text);
}

.option-card__meta,
.option-card__reason {
    color: var(--rp-muted);
    font-size: 0.875rem;
}

.history-item__source {
    color: var(--rp-lavender-strong);
    font-size: 0.8125rem;
    font-weight: 650;
}

@media (max-width: 767px) {
    .reference-values--three {
        grid-template-columns: minmax(0, 1fr);
    }
}
</style>
