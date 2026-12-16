<script setup>
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import ScreenLayout from '../components/ScreenLayout/ScreenLayout.vue'
import ConfirmDialog from '../components/ui/ConfirmDialog.vue'
import { guideStep, nextGuideStep } from '../config/gettingStarted.js'
import { updateOnboarding } from '../prototype/localProfile.js'
import { safeRedirect } from '../router/entryGuard.js'
import HealthSection from '../components/goals/HealthSection.vue'
import ReferencePreview from '../components/goals/ReferencePreview.vue'
import ModuleTabs from '../components/ui/ModuleTabs.vue'
import { HEALTH_FIELDS, HEALTH_SECTIONS, PROFILE_FIELDS } from '../config/healthQuestions.js'
import { answerText, answersFrom, draftFrom, validateSection, splitPatches, sectionChanged, latestTimestamp } from '../utils/healthDetails.js'
import { canSaveGoals, profileHealthContext, reviewProfileConflict, saveProfileSection, startProfileEdit, watchProfileUser } from '../utils/profileSession.js'
import { loadHealthContext, saveHealthContext } from '../prototype/healthContext.js'
import GlassCard from '../components/ui/GlassCard.vue'
import EmptyState from '../components/ui/EmptyState.vue'
import CurrentGoalsSummary from '../components/goals/CurrentGoalsSummary.vue'
import DietaryNeedsCard from '../components/goals/DietaryNeedsCard.vue'
import { api, goals, goalApi, auth, profileApi, ApiError, storage, dataMode, dataInBrowser } from '../api/index.js'
import { FORMULA_VERSION } from '../config/calcSpecV1.js'
import { assessReference } from '../services/referenceAssessment.js'
import { describeAssessment, STATE_COPY } from '../utils/referenceDisplay.js'
import { GOAL_SOURCE_TITLES, nutrientStatusText, goalNutrientText, isSpecV1Plan } from '../utils/goalDisplay.js'
import { createUuid } from '../utils/id.js'
import ReferenceState from '../components/goals/ReferenceState.vue'
import { readGoalReview, submitGoalReview } from '../utils/goalReview.js'
import { browserTimeZone, localToday, todayInTimeZone } from '../utils/dates.js'
import {
    energyText, proteinText, formatKcal, formatGrams, formatKg, formatExchanges, formatDate, formatDateTime, formatTimestampDate,
} from '../utils/format.js'

const today = () => localToday() // local calendar day, not the UTC day (D-073)

// ---- data loaded through the API (mock now, teammate's backend later; D-047) ----
const loading = ref(true)
const loadError = ref('')
const goalLoadError = ref('')
const profileState = ref(null)
const profile = computed(() => profileState.value?.data ?? null)
const careTeam = ref({ items: [], total: 0 })
const plans = ref({ items: [], activePlanId: null })
const customGoal = ref(null)
const goalSavingAvailable = Boolean(goalApi) || (dataInBrowser && canSaveGoals(profileApi))
const goalUnavailable = 'Saving nutrition goals is unavailable in this mode.'
let profileScope
let stopWatchingProfile

const readProfile = () => (profileApi ?? api).getProfile()

async function loadAll(scope = profileScope) {
    loading.value = true
    loadError.value = ''
    goalLoadError.value = ''
    try {
        if (profileApi) {
            if (!scope?.uid) {
                loadError.value = 'Log in to view your health details.'
                return
            }
            const result = await readProfile()
            if (scope.isCurrent() && result.meta.uid === scope.uid) {
                if (profileState.value?.meta.refreshPending) feedback.value = ''
                profileState.value = result
            }
            if (!goalApi || !scope.isCurrent()) return
        }
        const [p, c, g, u] = await Promise.all([
            goalApi ? Promise.resolve(profileState.value) : readProfile(),
            goals.listCareTeamRecommendations({ limit: 3 }),
            goals.listGoalPlans(),
            goals.getCustomGoal(),
        ])
        if (scope && !scope.isCurrent()) return
        profileState.value = p
        careTeam.value = c.data
        plans.value = g.data
        customGoal.value = u.data
    } catch (error) {
        if (!scope || scope.isCurrent()) {
            const message = error instanceof ApiError ? error.message : 'Your goals could not be loaded.'
            if (goalApi && profileState.value) goalLoadError.value = message
            else loadError.value = message
        }
    } finally {
        if (!scope || scope.isCurrent()) loading.value = false
    }
}

onMounted(() => {
    if (!profileApi) return loadAll()
    stopWatchingProfile = watchProfileUser(profileApi, (scope) => {
        profileScope = scope
        profileState.value = null
        plans.value = { items: [], activePlanId: null }
        careTeam.value = { items: [], total: 0 }
        customGoal.value = null
        careAll.value = []
        careShowAll.value = false
        careLoadingAll.value = false
        reviewedCare.value = null
        selectedCareId.value = ''
        selectedMethod.value = ''
        goalError.value = ''
        goalRefreshPending.value = false
        goalOutcomeUnknown.value = false
        reviewRevision++
        reviewingGoal.value = false
        cancelEdit()
        draft.value = {}
        editSnapshot.value = ''
        saving.value = ''
        feedback.value = ''
        feedbackSection.value = ''
        previewOpen.value = false
        reviewedOption.value = null
        referenceConflict.value = null
        void loadAll(scope)
    })
})
onUnmounted(() => stopWatchingProfile?.())

const current = computed(() => plans.value.items.find((plan) => plan.id === plans.value.activePlanId) ?? null)

// ---- editing state shared by the cards ----
const editing = ref('') // 'health:<section>' | 'care-new' | 'care:<id>' | 'custom'
const draft = ref({})
const errors = ref({})
const saving = ref('')
const feedback = ref('')
const feedbackSection = ref('') // which card shows the feedback (D-022)

function feedbackFor(section) {
    return feedbackSection.value === section ? feedback.value : ''
}

let sourceEdit
const profileEdit = ref(null)
const profileConflict = ref(false)
const concurrentAnswers = ref({})
const editSnapshot = ref('') // the draft as opened, to tell real unsaved changes apart (DH-NG-006 §5)
function startEdit(section, values) {
    sourceEdit = null
    concurrentAnswers.value = {}
    carePrompt.value = null
    editing.value = section
    draft.value = { ...values }
    editSnapshot.value = JSON.stringify(draft.value)
    errors.value = {}
    feedback.value = ''
}
const hasUnsavedEdit = () => Boolean(editing.value) && JSON.stringify(draft.value) !== editSnapshot.value

function cancelEdit() {
    sourceEdit = null
    editing.value = ''
    errors.value = {}
    profileEdit.value = null
    profileConflict.value = false
    concurrentAnswers.value = {}
}

async function submit(section, request, successMessage) {
    const scope = goalApi ? profileScope : null
    errors.value = {}
    feedback.value = ''
    feedbackSection.value = section
    saving.value = section
    try {
        await request()
        if (scope && !scope.isCurrent()) return false
        editing.value = ''
        feedback.value = successMessage
        return true
    } catch (error) {
        if (scope && !scope.isCurrent()) return false
        if (error instanceof ApiError && error.fieldErrors) errors.value = { ...error.fieldErrors }
        feedback.value = error instanceof ApiError ? error.message : 'Something went wrong. Try again.'
        return false
    } finally {
        if (!scope || scope.isCurrent()) saving.value = ''
    }
}

// ---- Health Details (DH-NG-004, D-105): four sections, each saved on its own ----
const asText = (value) => (value === null || value === undefined ? '' : String(value))
const route = useRoute()

const healthContext = ref(profileApi ? null : loadHealthContext())

const answers = computed(() => {
    const saved = profile.value ?? {}
    return answersFrom(saved, profileHealthContext(profileApi, saved, () => healthContext.value))
})

const healthUpdatedAt = computed(() => latestTimestamp(profile.value?.updatedAt, healthContext.value?.updatedAt))
const latestAnswerText = (key, value) => {
    if (typeof value === 'boolean') return value ? 'Checked' : 'Unchecked'
    return answerText(key, value) ?? 'No answer'
}
const sectionTitle = (key) => HEALTH_SECTIONS.find((s) => s.key === key).title

const confirmSwitch = ref(null)

async function editSection(key) {
    const scope = profileScope
    if (saving.value) return
    if (hasUnsavedEdit() && !(await confirmSwitch.value.ask())) return
    if (profileApi && (!scope?.isCurrent() || profileState.value?.meta.uid !== scope.uid)) return
    const values = draftFrom(key, answers.value)
    startEdit(`health:${key}`, values)
    if (profileApi) {
        profileEdit.value = startProfileEdit(profileState.value, key, values)
        profileConflict.value = false
    }
}

async function reloadProfileConflict() {
    const scope = profileScope
    const edit = profileEdit.value
    if (!scope?.isCurrent() || !edit || saving.value) return
    saving.value = editing.value
    try {
        const latest = await readProfile()
        if (!scope.isCurrent() || latest.meta.uid !== edit.uid || profileEdit.value !== edit) return
        const reviewed = reviewProfileConflict(edit, draft.value, latest)
        profileState.value = latest
        draft.value = reviewed.draft
        profileEdit.value = reviewed.edit
        concurrentAnswers.value = reviewed.concurrentAnswers
        editSnapshot.value = JSON.stringify(reviewed.edit.original)
        profileConflict.value = false
        feedback.value = 'Latest health details loaded. Review your answers, then choose Save to apply your changes.'
    } catch {
        if (scope.isCurrent()) feedback.value = 'Could not load the latest details. Your draft is still here. Try again.'
    } finally {
        if (scope.isCurrent()) saving.value = ''
    }
}

async function saveCloudSection(key, values) {
    const scope = profileScope
    const edit = profileEdit.value
    if (!scope?.isCurrent() || edit?.section !== key || profileConflict.value || saving.value) return
    errors.value = {}
    saving.value = editing.value
    try {
        const result = await saveProfileSection(profileApi, edit, values)
        if (!scope.isCurrent() || profileEdit.value !== edit || result.meta.uid !== scope.uid) return
        profileState.value = result
        cancelEdit()
        feedback.value = result.meta.refreshPending
            ? 'Health details saved. The latest timestamp is unavailable. Refresh to check it.'
            : `${sectionTitle(key)} saved.`
    } catch (error) {
        if (!scope.isCurrent() || profileEdit.value !== edit) return
        profileConflict.value = error instanceof ApiError && error.code === 'CONFLICT'
        feedback.value = profileConflict.value
            ? 'Your draft is still here. Load the latest details and review your answers before saving.'
            : (error instanceof ApiError ? error.message : 'Health details could not be saved. Try again.')
    } finally {
        if (scope.isCurrent()) saving.value = ''
    }
}

const pickProfile = (p) => Object.fromEntries(PROFILE_FIELDS.map((f) => [f, p?.[f] ?? null]))
const differs = (patch, saved) => Object.entries(patch).some(([k, v]) => (saved?.[k] ?? null) !== (v ?? null))

/**
 * Save one section (Q2): check its formats only, then merge just its fields into the latest
 * saved profile (read again first, so a newer change elsewhere is not overwritten) and into the
 * prototype context. Unchanged sections write nothing, so Last updated only moves on real saves.
 */
async function saveSection(key) {
    if (saving.value || profileConflict.value || editing.value !== `health:${key}`) return
    const section = `health:${key}`
    let validationDay
    try {
        validationDay = profileApi ? todayInTimeZone(browserTimeZone()) : today()
    } catch {
        feedbackSection.value = section
        feedback.value = 'A supported time zone is required to save these details.'
        return
    }
    const { values, errors: found } = validateSection(key, draft.value, { today: validationDay })
    feedbackSection.value = section
    if (Object.keys(found).length) {
        errors.value = found
        feedback.value = 'Check the highlighted answers.'
        await nextTick()
        document.getElementById(`health-${Object.keys(found)[0]}`)?.focus()
        return
    }
    if (!sectionChanged(key, values, answers.value)) {
        cancelEdit()
        feedback.value = 'No changes to save.'
        return
    }
    if (profileApi) return saveCloudSection(key, values)
    const { profilePatch, contextPatch } = splitPatches(key, values)
    await submit(section, async () => {
        if (differs(profilePatch, profile.value)) {
            const latest = (await readProfile()).data
            profileState.value = await api.putProfile({ ...pickProfile(latest), ...profilePatch })
        }
        if (differs(contextPatch, healthContext.value)) healthContext.value = saveHealthContext(contextPatch)
    }, `${sectionTitle(key)} saved.`)
}

// ?preview=reference shows the isolated UX preview of the five reference states (Q7)
const showReferencePreview = computed(() => route.query.preview === 'reference')

// ---- My Nutrition modules (DH-NG-006): page-local tabs, ?tab= for direct links ----
const router = useRouter()
const MODULES = [
    { key: 'plans', label: 'Goal Plans', icon: 'pi-bullseye' },
    { key: 'health', label: 'Health Details', icon: 'pi-user' },
    { key: 'dietary', label: 'Dietary Needs', icon: 'pi-heart' },
    { key: 'history', label: 'Goal History', icon: 'pi-history' },
]
const moduleFromQuery = () => (MODULES.some((m) => m.key === route.query.tab) ? route.query.tab : 'plans')
const activeModule = ref(moduleFromQuery())
const tabs = ref(null)
const dietaryCard = ref(null)
const tabId = (key) => `nutrition-tab-${key}`
const panelId = (key) => `nutrition-panel-${key}`

const hasUnsavedChanges = () => hasUnsavedEdit() || Boolean(dietaryCard.value?.hasUnsavedChanges?.())

/** Switch module; unsaved edits are never dropped silently (§5). Returns false when the user stays. */
async function selectModule(key) {
    if (key === activeModule.value) return true
    if (hasUnsavedChanges() && !(await confirmSwitch.value.ask())) return false
    // any open form closes on switch, so coming back never shows a stale edit
    if (editing.value) cancelEdit()
    dietaryCard.value?.cancel?.()
    activeModule.value = key
    const query = { ...route.query, tab: key === 'plans' ? undefined : key }
    if (!query.tab) delete query.tab
    router.replace({ query })
    return true
}
// ---- Getting Started (D-111): opened from the guide, offer the way back ----
const fromGuide = computed(() => route.query.from === 'guide')
const guideNext = computed(() => nextGuideStep(guideStep(route.query.step).key))
const guideThen = computed(() => safeRedirect(route.query.after))

async function leaveFor(location) {
    if (hasUnsavedChanges() && !(await confirmSwitch.value.ask())) return
    if (editing.value) cancelEdit()
    dietaryCard.value?.cancel?.()
    router.push(location)
}

function continueGuide() {
    leaveFor({ name: 'getting-started', query: { step: guideNext.value, ...(guideThen.value ? { after: guideThen.value } : {}) } })
}

function finishGuide() {
    if (dataMode !== 'demo') {
        try {
            updateOnboarding(storage, { guideFinishedAt: new Date().toISOString() })
        } catch {
            // progress is a convenience only
        }
    }
    leaveFor(guideThen.value ?? '/home')
}

watch(() => route.query.tab, () => {
    const key = moduleFromQuery()
    if (key !== activeModule.value && !hasUnsavedChanges()) activeModule.value = key
})

/** Open Health Details, and a section's form when one is named (§5). */
async function openHealth(sectionKey) {
    const scope = profileScope
    if (!(await selectModule('health')) || (scope && !scope.isCurrent())) return
    if (sectionKey) await editSection(sectionKey)
    await nextTick()
    // the first answer in the opened form, so keyboard users land on the question
    const target = sectionKey
        ? document.querySelector(`#${panelId('health')} .health-section form :is(input, select, textarea):not([disabled])`)
        : null
    const el = target ?? document.getElementById(panelId('health'))
    el?.scrollIntoView({ block: 'start' })
    el?.focus({ preventScroll: true })
}

// from a reference state: open Health Details (at the section a reason belongs to), or choose
// another goal source (care team, own goal), or move to the source picker
function goTo(target, section = null) {
    if (target === 'health') return openHealth(null)
    if (target === 'health-error' || target === 'health-reason') return openHealth(section)
    if (target === 'care_team' || target === 'custom') {
        selectedMethod.value = target
        return nextTick(() => {
            const radio = document.getElementById(`goal-method-${target}`)
            radio?.scrollIntoView({ block: 'center' })
            radio?.focus({ preventScroll: true })
        })
    }
    const first = document.querySelector('#goal-source-picker input[name="goal-method"]')
    first?.scrollIntoView({ block: 'center' })
    first?.focus({ preventScroll: true })
}

// ---- Calculated reference, spec v1 (DH-SPEC-001 §3, §6). A live preview from the saved
// Health Details; the server recalculates on save and the user confirms first (D-047, D-128) ----
const reference = computed(() => (profile.value ? assessReference(answers.value, { today: today() }) : null))
const referenceState = computed(() => describeAssessment(reference.value))
const referenceAvailable = computed(() => reference.value?.status === 'reference-available')
// the assessment's references as GoalPlan nutrient shapes (a range and a single value, or null)
const referenceEnergy = computed(() => (referenceAvailable.value ? { kind: 'range', ...reference.value.energyReference } : null))
const referenceProtein = computed(() => (referenceAvailable.value && reference.value.proteinReference
    ? { kind: 'value', value: reference.value.proteinReference.value } : null))

// Q5: a version or details conflict on save. Nothing is saved; the new result needs a new review.
const referenceConflict = ref(null) // { reason, before: { energy, protein } }
const conflictHeading = ref(null)

// ---- Care team recommendations (dated records, latest 3, Show all; D-032, D-034, D-038) ----
const careShowAll = ref(false)
const careAll = ref([])
const careLoadingAll = ref(false)
const carePrompt = ref(null) // record just added, waiting for "Use it as your current goal?" (D-038)
const carePromptEl = ref(null)

const careRecords = computed(() => (careShowAll.value ? careAll.value : careTeam.value.items))

async function refreshCareTeam(scope = profileScope) {
    const recent = await goals.listCareTeamRecommendations({ limit: 3 })
    if (scope && !scope.isCurrent()) return
    careTeam.value = recent.data
    if (careShowAll.value) {
        const all = await goals.listCareTeamRecommendations()
        if (!scope || scope.isCurrent()) careAll.value = all.data.items
    }
}

async function toggleCareShowAll() {
    if (careShowAll.value) {
        careShowAll.value = false
        return
    }
    const scope = profileScope
    careLoadingAll.value = true
    feedbackSection.value = 'care'
    feedback.value = ''
    try {
        const result = await goals.listCareTeamRecommendations()
        if (scope && !scope.isCurrent()) return
        careAll.value = result.data.items
        careShowAll.value = true
    } catch (error) {
        if (!scope || scope.isCurrent()) feedback.value = error instanceof ApiError ? error.message : 'Recommendations could not be loaded.'
    } finally {
        if (!scope || scope.isCurrent()) careLoadingAll.value = false
    }
}

function editCareTeam(record) {
    if (goalApi && saving.value) return
    if (record) {
        startEdit(`care:${record.id}`, {
            recommendedOn: record.recommendedOn ?? '', energyKcal: asText(record.energyKcal),
            proteinG: asText(record.proteinG), note: record.note ?? '',
        })
    } else {
        startEdit('care-new', { recommendedOn: today(), energyKcal: '', proteinG: '', note: '' })
    }
    if (goalApi) sourceEdit = { uid: profileScope?.uid, version: record ? record.version : 0 }
}

async function saveCareTeam() {
    const id = editing.value.startsWith('care:') ? editing.value.slice(5) : null
    if (goalApi) {
        const scope = profileScope
        if (!scope?.isCurrent() || !sourceEdit || saving.value) return
        const options = { ...sourceEdit, timeZone: browserTimeZone() }
        let saved
        const ok = await submit('care', async () => {
            saved = id
                ? await goals.updateCareTeamRecommendation(id, draft.value, options)
                : await goals.createCareTeamRecommendation(draft.value, options)
        }, id ? 'Recommendation updated.' : 'Recommendation added.')
        if (!ok || !scope.isCurrent()) return
        if (!id) carePrompt.value = saved.data
        await refreshCareTeam(scope).catch(() => {
            if (scope.isCurrent()) feedback.value = 'Recommendation saved. The list could not be refreshed.'
        })
        return
    }
    let created = null
    const ok = await submit('care', async () => {
        if (id) await goals.updateCareTeamRecommendation(id, draft.value)
        else created = (await goals.createCareTeamRecommendation(draft.value)).data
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
    if (!goalSavingAvailable) return
    const record = carePrompt.value
    if (!record || saving.value || goalOutcomeUnknown.value) return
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
    if (goalApi && saving.value) return
    const g = customGoal.value
    startEdit('custom', { energyKcal: asText(g?.energyKcal), proteinG: asText(g?.proteinG), note: g?.note ?? '' })
    if (goalApi) sourceEdit = { uid: profileScope?.uid, version: g ? g.version : 0 }
}

function saveCustomGoal() {
    const scope = profileScope
    if (goalApi && (!scope?.isCurrent() || !sourceEdit || saving.value)) return
    return submit('custom', async () => {
        const options = goalApi ? { ...sourceEdit, timeZone: browserTimeZone() } : undefined
        const result = await goals.putCustomGoal(draft.value, options)
        if (!scope || scope.isCurrent()) customGoal.value = result.data
    }, `${GOAL_SOURCE_TITLES.custom} saved. Review it below to make it your current goal.`)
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
        record.energyKcal != null ? `${formatKcal(record.energyKcal)} kcal` : null,
        record.proteinG != null ? `${record.proteinG} g protein` : null,
    ].filter(Boolean).join(', ')
    return `${formatDate(record.recommendedOn)} · ${values}${index === 0 ? ' (newest)' : ''}`
}

const goalOptions = computed(() => {
    const r = reference.value
    const calculatedUsable = referenceAvailable.value
    const care = selectedCare.value
    const custom = customGoal.value
    const active = current.value
    return [
        {
            value: 'calculated',
            title: GOAL_SOURCE_TITLES.calculated,
            energy: calculatedUsable ? energyText(referenceEnergy.value) : null,
            protein: calculatedUsable ? proteinText(referenceProtein.value) : null,
            proteinNote: calculatedUsable && !referenceProtein.value ? 'Not set by this tool' : null, // G1, G2 (D-129)
            meta: 'Reference only · KDOQI 2020, KDIGO 2024',
            disabledReason: calculatedUsable ? '' : (r ? STATE_COPY[r.status].heading : 'Add your health details first.'),
            // an older workbook goal is never "current" for the new method, even with equal numbers
            isCurrent: Boolean(calculatedUsable && isSpecV1Plan(active) &&
                (!goalApi || (active.calculation.formulaVersion === FORMULA_VERSION && active.sourceVersion === profileState.value?.meta.profileVersion)) &&
                energyText(active.energy) === energyText(referenceEnergy.value) &&
                proteinText(active.protein) === proteinText(referenceProtein.value)),
        },
        {
            value: 'care_team',
            title: GOAL_SOURCE_TITLES.care_team,
            energy: care?.energyKcal != null ? formatKcal(care.energyKcal) : null,
            protein: care?.proteinG != null ? formatGrams(care.proteinG) : null,
            proteinNote: care && care.proteinG == null ? 'Not provided by care team' : null,
            energyNote: care && care.energyKcal == null ? 'Not provided by care team' : null,
            meta: care ? `Recommended on ${formatDate(care.recommendedOn)}` : '',
            disabledReason: care ? '' : (careTeam.value.items.length
                ? 'Add a date to your care team recommendation first.'
                : 'Add a dated care team recommendation first.'),
            careTeamRecommendationId: care?.id ?? null,
            sourceVersion: care ? (goalApi ? care.version : care.version ?? 1) : null,
            isCurrent: Boolean(care && active?.sourceType === 'care_team' &&
                active.sourceRef?.careTeamRecommendationId === care.id && (!goalApi || active.sourceVersion === care.version)),
        },
        {
            value: 'custom',
            sourceVersion: custom ? (goalApi ? custom.version : custom.version ?? 1) : null,
            title: GOAL_SOURCE_TITLES.custom,
            energy: custom ? formatKcal(custom.energyKcal) : null,
            protein: custom ? formatGrams(custom.proteinG) : null,
            meta: custom ? `Saved ${formatTimestampDate(custom.updatedAt)}` : '',
            disabledReason: custom ? '' : 'Add your own goal first.',
            isCurrent: Boolean(custom && active?.sourceType === 'custom' &&
                (goalApi ? active.sourceVersion === custom.version :
                    active.energy?.value === custom.energyKcal && active.protein?.value === custom.proteinG)),
        },
    ]
})

const selectedMethod = ref('') // the goal source being viewed and, if chosen, reviewed (one state, DH-NG-006 §4)
const goalError = ref('')
const previewOpen = ref(false)
const previewHeading = ref(null)
// what the review step shows and confirms, frozen when it opens (a later change is a conflict, Q5)
const reviewedOption = ref(null)
const goalRefreshPending = ref(false)
const goalOutcomeUnknown = ref(false)
const reviewingGoal = ref(false)
let reviewRevision = 0
const previewCurrent = computed(() => goalApi ? reviewedOption.value?.activePlan : current.value)

const selectedOption = computed(() => goalOptions.value.find((o) => o.value === selectedMethod.value) ?? null)

// the details behind an open calculated Review changed (another section saved, another tab):
// close the Review and ask for a new one, instead of confirming values the user did not see
const answersKey = computed(() => JSON.stringify(answers.value))
watch(answersKey, (now, before) => {
    if (goalApi || now === before || !previewOpen.value || reviewedOption.value?.value !== 'calculated') return
    const reviewed = reviewedOption.value
    previewOpen.value = false
    reviewedOption.value = null
    referenceConflict.value = { reason: 'inputs-changed', before: { energy: reviewed.energy, protein: reviewed.protein } }
})

// close the preview whenever the choice changes, so it never shows stale values
watch([selectedMethod, selectedCareId], () => {
    reviewRevision++
    reviewingGoal.value = false
    if (goalApi && (goalOutcomeUnknown.value || saving.value === 'goal')) return
    previewOpen.value = false
    referenceConflict.value = null
})

const previewNotes = computed(() => {
    const option = reviewedOption.value
    if (!option) return []
    const notes = []
    if (!option.energy) notes.push(`Energy: ${option.energyNote || 'Not available'}. Home will not show an energy bar.`)
    if (!option.protein) notes.push(`Protein: ${option.proteinNote || 'Not available'}. Home will not show a protein bar.`)
    if (option.value === 'calculated') {
        notes.push('Reference only. The energy reference is a range, and protein is a reference target. Check these with your care team.')
    }
    if (option.value === 'custom') notes.push('You set these values yourself. Check them with your care team when you can.')
    return notes
})

async function reviewCloudGoal() {
    const scope = profileScope
    const sourceType = selectedMethod.value
    const careId = selectedCareId.value
    if (!scope?.isCurrent() || !sourceType || (sourceType === 'care_team' && !careId) ||
        reviewingGoal.value || saving.value || goalOutcomeUnknown.value || goalRefreshPending.value) return
    const revision = ++reviewRevision
    const currentReview = () => scope.isCurrent() && revision === reviewRevision &&
        sourceType === selectedMethod.value && careId === selectedCareId.value
    reviewingGoal.value = true
    try {
        const session = auth.captureSession(scope.uid)
        const result = await readGoalReview({
            goals, readProfile, uid: scope.uid, sourceType, careId,
            rulesVersion: FORMULA_VERSION, requestId: createUuid(),
        })
        if (!currentReview() || !session.isCurrent()) return
        if (sourceType === 'calculated') profileState.value = result.source
        if (sourceType === 'custom') customGoal.value = result.source.data
        if (sourceType === 'care_team') {
            const fresh = result.source.data
            reviewedCare.value = fresh
            careTeam.value = { ...careTeam.value, items: careTeam.value.items.map((record) => record.id === fresh.id ? fresh : record) }
        }
        const option = { ...selectedOption.value }
        if (sourceType === 'calculated') {
            const assessment = assessReference(answers.value, { today: result.today })
            if (assessment.status !== 'reference-available') {
                goalError.value = STATE_COPY[assessment.status].heading
                return
            }
            option.energy = energyText({ kind: 'range', ...assessment.energyReference })
            option.protein = assessment.proteinReference ? proteinText({ kind: 'value', ...assessment.proteinReference }) : null
            option.proteinNote = option.protein ? null : 'Not set by this tool'
            option.disabledReason = ''
        }
        const version = result.body.expectedSourceVersion ?? result.body.expectedProfileVersion
        const active = result.activePlan
        if (!currentReview() || !session.isCurrent()) return
        if (option.disabledReason || (active?.sourceType === sourceType && active.sourceVersion === version &&
            (sourceType !== 'care_team' || active.sourceRef?.careTeamRecommendationId === careId) &&
            (sourceType !== 'calculated' || active.calculation?.formulaVersion === result.body.rulesVersion))) {
            goalError.value = option.disabledReason || 'This is already your current goal.'
            return
        }
        reviewedOption.value = { ...option, activePlan: active, body: result.body, session }
        previewOpen.value = true
        await nextTick()
        if (scope.isCurrent()) previewHeading.value?.focus()
    } catch (error) {
        if (currentReview()) goalError.value = error instanceof ApiError ? error.message : 'The goal could not be reviewed. Check your time zone and try again.'
    } finally {
        if (currentReview()) reviewingGoal.value = false
    }
}

async function refreshCloudPlans(scope = profileScope) {
    if (!scope?.isCurrent()) return
    try {
        const result = await goals.listGoalPlans(scope.uid)
        if (!scope.isCurrent()) return
        plans.value = result.data
        goalRefreshPending.value = false
        feedback.value = 'Goal saved. Current goal and history are up to date.'
    } catch {
        if (!scope.isCurrent()) return
        goalRefreshPending.value = true
        feedback.value = 'Goal saved. The list has not updated yet.'
    }
}

async function retryCloudRefresh() {
    const scope = profileScope
    if (!scope?.isCurrent() || saving.value) return
    saving.value = 'goal'
    feedbackSection.value = 'goal'
    try {
        await refreshCloudPlans(scope)
    } finally {
        if (scope.isCurrent()) saving.value = ''
    }
}

async function confirmCloudGoal(review) {
    const scope = profileScope
    if (!scope?.isCurrent() || !review?.session?.isCurrent() || saving.value) return
    saving.value = 'goal'
    feedbackSection.value = 'goal'
    feedback.value = ''
    try {
        await submitGoalReview({
            review, confirm: goals.createGoalPlan,
            onCommitted() {
                goalOutcomeUnknown.value = false
                goalRefreshPending.value = true
                feedback.value = 'Goal saved. Updating the list.'
                void goalSaved()
            },
            refresh: () => refreshCloudPlans(scope),
        })
    } catch (error) {
        if (!scope.isCurrent() || !review.session.isCurrent()) return
        if (error.status >= 500 || !(error instanceof ApiError)) {
            goalOutcomeUnknown.value = true
            feedback.value = 'The save could not be confirmed. Retry to check the same request.'
        } else {
            goalOutcomeUnknown.value = false
            previewOpen.value = false
            reviewedOption.value = null
            if ([404, 409, 422].includes(error.status)) {
                await loadAll(scope)
                if (!scope.isCurrent()) return
                const fieldMessages = Object.values(error.fieldErrors ?? {}).flat().join(' ')
                goalError.value = [error.message, fieldMessages, 'Review the latest details before confirming again.'].filter(Boolean).join(' ')
            } else {
                goalError.value = error.message
            }
        }
    } finally {
        if (scope.isCurrent()) saving.value = ''
    }
}

async function reviewGoal() {
    if (!goalSavingAvailable) return
    goalError.value = ''
    feedback.value = ''
    if (goalApi) return reviewCloudGoal()
    const option = selectedOption.value
    if (!option) {
        goalError.value = 'Choose where your goal comes from.'
        return
    }
    if (option.disabledReason) {
        goalError.value = option.disabledReason
        return
    }
    if (option.isCurrent) {
        goalError.value = 'This is already your current goal.'
        return
    }
    // a new requestId per Review; a retry of the same confirmation reuses it (checklist §3)
    const reviewed = { ...option, requestId: createUuid(), expectedActivePlanId: current.value?.id ?? null }
    if (option.value === 'calculated') {
        // read the saved details once more, then freeze what this Review shows and the version it quotes
        try {
            const result = await readProfile()
            profileState.value = result
            healthContext.value = loadHealthContext()
            const { meta } = result
            await nextTick()
            const fresh = selectedOption.value
            if (!fresh || fresh.disabledReason) return
            Object.assign(reviewed, fresh, { expectedProfileVersion: meta.profileVersion })
        } catch (error) {
            goalError.value = error instanceof ApiError ? error.message : 'The reference can’t be reviewed right now. Try again.'
            return
        }
    }
    reviewedOption.value = reviewed
    referenceConflict.value = null
    previewOpen.value = true
    await nextTick()
    previewHeading.value?.focus()
}

function backFromPreview() {
    if (goalOutcomeUnknown.value) return
    previewOpen.value = false
    nextTick(() => document.getElementById(`goal-method-${selectedMethod.value}`)?.focus())
}

async function confirmGoal() {
    if (!goalSavingAvailable) return
    const option = reviewedOption.value
    if (goalApi) return confirmCloudGoal(option)
    if (!option || option.value !== selectedMethod.value) return
    if (option.value === 'calculated') return confirmCalculated(option)
    const body = {
        requestId: option.requestId,
        sourceType: option.value,
        expectedActivePlanId: option.expectedActivePlanId,
        expectedSourceVersion: option.sourceVersion,
        ...(option.value === 'care_team' ? { sourceRef: { careTeamRecommendationId: option.careTeamRecommendationId } } : {}),
    }
    carePrompt.value = null
    let conflicted = false
    const ok = await submit('goal', async () => {
        try {
            await goals.createGoalPlan(body)
        } catch (error) {
            conflicted = error instanceof ApiError && error.code === 'CONFLICT'
            throw error
        }
        plans.value = (await goals.listGoalPlans()).data
    }, 'Current goal saved. History updated.')
    if (ok) return goalSaved()
    // 409: the source or the current goal changed since the Review; reload and review again
    if (conflicted) await reloadAfterConflict()
}

async function reloadAfterConflict() {
    previewOpen.value = false
    reviewedOption.value = null
    try {
        const [c, g, u] = await Promise.all([goals.listCareTeamRecommendations({ limit: 3 }), goals.listGoalPlans(), goals.getCustomGoal()])
        careTeam.value = c.data
        plans.value = g.data
        customGoal.value = u.data
    } catch {
        // keep what is on screen; the message already says to review again
    }
    await nextTick()
    document.getElementById('goal-feedback')?.focus()
}

async function goalSaved() {
    previewOpen.value = false
    reviewedOption.value = null
    reviewedCare.value = null
    await nextTick()
    document.getElementById('goal-feedback')?.focus()
}

// spec v1 §5: the server recalculates from the saved details. The client sends the method version
// and the answers it previewed, never the numbers; a mismatch comes back as a conflict.
async function confirmCalculated(option) {
    if (!goalSavingAvailable) return
    errors.value = {}
    feedback.value = ''
    feedbackSection.value = 'goal'
    saving.value = 'goal'
    carePrompt.value = null
    try {
        await goals.createGoalPlan({
            requestId: option.requestId,
            sourceType: 'calculated',
            expectedActivePlanId: option.expectedActivePlanId,
            rulesVersion: FORMULA_VERSION,
            expectedProfileVersion: option.expectedProfileVersion,
        })
        plans.value = (await goals.listGoalPlans()).data
        feedback.value = 'Current goal saved. History updated.'
        referenceConflict.value = null
        await goalSaved()
    } catch (error) {
        if (error instanceof ApiError && (error.code === 'CONFLICT' || error.code === 'REFERENCE_UNAVAILABLE')) {
            return showConflict(error, option)
        }
        feedback.value = error instanceof ApiError ? error.message : 'Something went wrong. Try again.'
    } finally {
        saving.value = ''
    }
}

// 409 CONFLICT or 422 REFERENCE_UNAVAILABLE (backend goal_service): nothing was saved. Read the
// saved details and goals again, then say what changed; the user reviews again (Q5).
async function showConflict(error, option) {
    try {
        const [p, g] = await Promise.all([readProfile(), goals.listGoalPlans()])
        profileState.value = p
        plans.value = g.data
    } catch {
        // keep what is on screen; the notice still explains what to do
    }
    // the backend's 409 for a newer formula (goal_service: "The calculation rules have changed")
    const rulesChanged = /calculation rules have changed/i.test(error?.message ?? '')
    healthContext.value = loadHealthContext()
    previewOpen.value = false
    reviewedOption.value = null
    if (error && 'expectedActivePlanId' in option && (plans.value?.activePlanId ?? null) !== option.expectedActivePlanId) {
        // the current goal changed elsewhere (another tab or device): the server's message says so
        feedbackSection.value = 'goal'
        feedback.value = error.message
        await nextTick()
        document.getElementById('goal-feedback')?.focus()
        return
    }
    referenceConflict.value = {
        reason: rulesChanged ? 'formula-version' : 'inputs-changed',
        before: { energy: option.energy, protein: option.protein },
    }
    await nextTick()
    conflictHeading.value?.scrollIntoView({ block: 'center' })
    conflictHeading.value?.focus({ preventScroll: true })
}

async function reviewUpdatedReference() {
    await reviewGoal()
}

function dismissConflict() {
    referenceConflict.value = null
    nextTick(() => document.getElementById('goal-method-calculated')?.focus())
}

// a newer calculation method needs the newer app: reload to recalculate with it
const recalculateReference = () => window.location.reload()

// D-039: a migrated goal stays current, with a notice
const isLegacyCurrent = computed(() => current.value?.sourceType === 'legacy')
// DH-SPEC-001 §7.4: a goal calculated with the workbook stays as saved, labelled with its method
const isWorkbookCurrent = computed(() => current.value?.sourceType === 'calculated' && !isSpecV1Plan(current.value))

async function goToSetGoal() {
    if (!(await selectModule('plans'))) return
    await nextTick()
    const target = document.querySelector('#goal-source-picker input[name="goal-method"]')
    target?.scrollIntoView({ block: 'center' })
    target?.focus({ preventScroll: true })
}

// ?preview=reference lives inside the calculated source, so the picker opens there first
if (showReferencePreview.value) selectedMethod.value = 'calculated'

// the source picker opens on the current goal's source, when it is one of the three
watch(current, (plan) => {
    if (!selectedMethod.value && ['calculated', 'care_team', 'custom'].includes(plan?.sourceType)) selectedMethod.value = plan.sourceType
}, { immediate: true })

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
                <h1>My Nutrition</h1>
                <p class="page-lead">Manage your nutrition goals, health details, and dietary preferences.</p>
            </header>

            <aside v-if="fromGuide" class="guide-bar" aria-label="Getting started">
                <p class="guide-bar__text">
                    <i class="pi pi-compass" aria-hidden="true"></i>
                    <span><strong>Getting started.</strong> When you’re ready, continue the guide or go to Home. Nothing
                        here is required.</span>
                </p>
                <div class="guide-bar__actions">
                    <button v-if="guideNext" type="button" class="primary" @click="continueGuide">Continue
                        setup</button>
                    <button type="button" class="secondary" @click="finishGuide">{{ guideNext ? (guideThen ? 'Finish guide' : 'Go to Home') : (guideThen ? 'Finish guide' : 'Finish and go to Home') }}</button>
                </div>
            </aside>

            <p v-if="loading" class="info-bar" role="status">
                <i class="pi pi-spin pi-spinner" aria-hidden="true"></i>
                <span>Loading your goals…</span>
            </p>

            <div v-else-if="loadError" class="info-bar info-bar--error" role="alert">
                <i class="pi pi-exclamation-circle" aria-hidden="true"></i>
                <span>{{ loadError }}</span>
                <button class="secondary" type="button" @click="loadAll()">Try again</button>
            </div>

            <template v-else>
                <CurrentGoalsSummary v-if="goalSavingAvailable" :plan="current" />

                <div v-if="isLegacyCurrent" class="info-bar legacy-notice">
                    <i class="pi pi-info-circle" aria-hidden="true"></i>
                    <span>
                        Your current goal was set with the previous method. You can keep it, or choose {{ GOAL_SOURCE_TITLES.calculated }}, {{ GOAL_SOURCE_TITLES.care_team }} or {{ GOAL_SOURCE_TITLES.custom }}.
                    </span>
                    <button class="secondary" type="button" @click="goToSetGoal">Review options</button>
                </div>
                <div v-else-if="isWorkbookCurrent" class="info-bar legacy-notice">
                    <i class="pi pi-info-circle" aria-hidden="true"></i>
                    <span>
                        Your current goal was calculated with the earlier workbook method. It stays as it is until you
                        choose a new goal.
                    </span>
                    <button class="secondary" type="button" @click="goToSetGoal">Review options</button>
                </div>

                <ModuleTabs ref="tabs" class="nutrition-tabs" :tabs="MODULES" :model-value="activeModule"
                    label="My Nutrition sections" id-prefix="nutrition" @select="selectModule" />

                <section v-if="activeModule === 'plans' && !goalSavingAvailable" :id="panelId('plans')"
                    class="module-panel" role="tabpanel" :aria-labelledby="tabId('plans')" tabindex="-1">
                    <p class="info-bar" role="status">{{ goalUnavailable }}</p>
                </section>
                <section v-else-if="activeModule === 'plans'" :id="panelId('plans')" class="module-panel" role="tabpanel"
                    :aria-labelledby="tabId('plans')" tabindex="-1">
                    <div v-if="goalLoadError" class="info-bar info-bar--error" role="alert">
                        {{ goalLoadError }}
                        <button class="secondary" type="button" @click="loadAll()">Try loading goals again</button>
                    </div>
                    <GlassCard icon="pi-bullseye" title="Goal sources"
                        subtitle="Choose where your daily goals come from. Select a source to see its details.">
                        <fieldset :disabled="goalOutcomeUnknown || saving === 'goal'" id="goal-source-picker" class="option-group option-group--picker">
                            <legend class="sr-only">Goal source</legend>
                            <label v-for="option in goalOptions" :key="option.value" class="option-card"
                                :class="{ 'is-unavailable': option.disabledReason, 'is-selected': selectedMethod === option.value }">
                                <input :id="`goal-method-${option.value}`" v-model="selectedMethod" type="radio"
                                    name="goal-method" :value="option.value" @change="goalError = ''">
                                <span class="option-card__body">
                                    <span class="option-card__title">
                                        {{ option.title }}
                                        <span v-if="option.isCurrent" class="pill">Current</span>
                                    </span>
                                    <span v-if="option.disabledReason" class="option-card__reason">{{
                                        option.disabledReason }}</span>
                                    <template v-else>
                                        <span class="option-card__values tabular">
                                            Energy: {{ option.energy ? `${option.energy} kcal/day` : (option.energyNote
                                            || 'Not available') }}
                                            · Protein: {{ option.protein ? `${option.protein} g/day` :
                                            (option.proteinNote || 'Not available') }}
                                        </span>
                                        <span class="option-card__meta">{{ option.meta }}</span>
                                    </template>
                                </span>
                            </label>
                        </fieldset>
                    </GlassCard>

                    <p v-if="!selectedMethod" class="inset-note">Select a source to see its details and use it as your
                        goal.</p>
                    <template v-else-if="selectedMethod === 'calculated'">
                        <GlassCard icon="pi-calculator" :title="GOAL_SOURCE_TITLES.calculated"
                            subtitle="Estimated from your health details. Reference only.">
                            <section v-if="referenceConflict" class="reference-conflict"
                                aria-labelledby="reference-conflict-title">
                                <h3 id="reference-conflict-title" ref="conflictHeading"
                                    class="reference-conflict__title" tabindex="-1">
                                    Your reference has been updated
                                </h3>
                                <template v-if="referenceConflict.reason === 'formula-version'">
                                    <p>The calculation method has been updated since your preview. Please recalculate
                                        the reference before saving it.</p>
                                    <p class="field-hint">Nothing was saved. Your current goal has not changed.</p>
                                    <div class="form-actions">
                                        <button class="primary" type="button" @click="recalculateReference">Recalculate
                                            reference</button>
                                        <button class="secondary" type="button" @click="dismissConflict">Cancel</button>
                                    </div>
                                </template>
                                <template v-else>
                                    <p>The information used for this calculation has changed since your preview. Please
                                        review the updated reference before saving it.</p>
                                    <table v-if="referenceAvailable" class="goal-preview__table">
                                        <caption class="sr-only">Previewed reference compared with the updated reference
                                        </caption>
                                        <thead>
                                            <tr>
                                                <th scope="col"><span class="sr-only">Nutrient</span></th>
                                                <th scope="col">Previewed</th>
                                                <th scope="col">Updated</th>
                                            </tr>
                                        </thead>
                                        <tbody class="tabular">
                                            <tr>
                                                <th scope="row">Protein</th>
                                                <td>{{ referenceConflict.before.protein ?
                                                    `${referenceConflict.before.protein} g/day` : 'Not available' }}
                                                </td>
                                                <td><strong>{{ referenceProtein ? `${proteinText(referenceProtein)}
                                                        g/day` : 'Not set by this tool' }}</strong></td>
                                            </tr>
                                            <tr>
                                                <th scope="row">Energy</th>
                                                <td>{{ referenceConflict.before.energy ?
                                                    `${referenceConflict.before.energy} kcal/day` : 'Not available' }}
                                                </td>
                                                <td><strong>{{ energyText(referenceEnergy) }} kcal/day</strong></td>
                                            </tr>
                                        </tbody>
                                    </table>
                                    <p v-else>The updated details give a different result, shown below.</p>
                                    <p class="field-hint">Nothing was saved. Your current goal has not changed.</p>
                                    <div class="form-actions">
                                        <button v-if="referenceAvailable" class="primary" type="button"
                                            @click="reviewUpdatedReference">Review updated reference</button>
                                        <button class="secondary" type="button" @click="dismissConflict">Cancel</button>
                                    </div>
                                </template>
                            </section>
                            <ReferenceState v-if="referenceState" :state="referenceState" @go="goTo" />
                        </GlassCard>
                        <ReferencePreview v-if="showReferencePreview" @go="goTo" />
                    </template>
                    <template v-else-if="selectedMethod === 'care_team'">
                        <GlassCard icon="pi-users" :title="GOAL_SOURCE_TITLES.care_team"
                            subtitle="Dated targets or notes from your care team, newest first.">
                            <template #actions>
                                <button v-if="!editing.startsWith('care')" id="care-add-button" class="secondary"
                                    type="button" :aria-label="`Add ${GOAL_SOURCE_TITLES.care_team}`" @click="editCareTeam(null)">
                                    <i class="pi pi-plus" aria-hidden="true"></i>
                                    Add
                                </button>
                            </template>

                            <form v-if="editing.startsWith('care')" class="care-form" novalidate
                                @submit.prevent="saveCareTeam">
                                <p class="form-hint">Enter the date and at least one value your care team gave you.</p>
                                <div class="fields fields--three">
                                    <div class="field">
                                        <label class="field-label" for="field-recommendedOn">Recommendation date <span
                                                class="req" aria-hidden="true">*</span></label>
                                        <input id="field-recommendedOn" v-model="draft.recommendedOn" type="date"
                                            required :max="today()" :aria-invalid="Boolean(errors.recommendedOn)"
                                            :aria-describedby="errors.recommendedOn ? 'recommendedOn-error' : undefined"
                                            @input="delete errors.recommendedOn">
                                        <span v-if="errors.recommendedOn" id="recommendedOn-error" class="field-error"
                                            role="alert">{{
                                            errors.recommendedOn }}</span>
                                    </div>
                                    <div class="field">
                                        <label class="field-label" for="field-energyKcal">Energy (kcal/day)
                                            <small>Optional</small></label>
                                        <input id="field-energyKcal" v-model="draft.energyKcal" type="text"
                                            inputmode="numeric"
                                            :aria-invalid="Boolean(errors.energyKcal || errors.values)"
                                            :aria-describedby="errors.energyKcal ? 'energyKcal-error' : (errors.values ? 'values-error' : undefined)"
                                            @input="delete errors.energyKcal; delete errors.values">
                                        <span v-if="errors.energyKcal" id="energyKcal-error" class="field-error"
                                            role="alert">{{ errors.energyKcal
                                            }}</span>
                                    </div>
                                    <div class="field">
                                        <label class="field-label" for="field-proteinG">Protein (g/day)
                                            <small>Optional</small></label>
                                        <input id="field-proteinG" v-model="draft.proteinG" type="text"
                                            inputmode="decimal"
                                            :aria-invalid="Boolean(errors.proteinG || errors.values)"
                                            :aria-describedby="errors.proteinG ? 'proteinG-error' : (errors.values ? 'values-error' : undefined)"
                                            @input="delete errors.proteinG; delete errors.values">
                                        <span v-if="errors.proteinG" id="proteinG-error" class="field-error"
                                            role="alert">{{ errors.proteinG
                                            }}</span>
                                    </div>
                                </div>
                                <p v-if="errors.values" id="values-error" class="field-error" role="alert">{{
                                    errors.values }}</p>

                                <div class="field notes-field">
                                    <label class="field-label" for="field-note">Notes <small>Optional</small></label>
                                    <textarea id="field-note" v-model="draft.note" :aria-invalid="Boolean(errors.note)"
                                        :aria-describedby="errors.note ? 'note-error' : undefined"
                                        @input="delete errors.note"></textarea>
                                    <span v-if="errors.note" id="note-error" class="field-error" role="alert">{{
                                        errors.note }}</span>
                                </div>

                                <div class="form-actions">
                                    <button class="primary" :disabled="saving === 'care'">
                                        {{ saving === 'care' ? 'Saving…' : 'Save recommendation' }}
                                    </button>
                                    <button class="secondary" type="button" :disabled="Boolean(goalApi && saving)" @click="cancelEdit">Cancel</button>
                                </div>
                            </form>

                            <ul v-else-if="careRecords.length" id="care-record-list" class="record-list">
                                <li v-for="record in careRecords" :key="record.id" class="record">
                                    <div class="record__head">
                                        <strong v-if="record.recommendedOn">{{ formatDate(record.recommendedOn)
                                            }}</strong>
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
                                        Energy: {{ record.energyKcal != null ? `${formatKcal(record.energyKcal)}
                                        kcal/day` : 'Not provided' }}
                                        · Protein: {{ record.proteinG != null ? `${formatGrams(record.proteinG)} g/day`
                                        : 'Not provided' }}
                                    </p>
                                    <p v-if="record.note" class="record__note">{{ record.note }}</p>
                                </li>
                            </ul>

                            <p v-else class="inset-note">No recommendation added.</p>

                            <button v-if="!editing.startsWith('care') && careTeam.total > 3"
                                class="link-button show-all" type="button" aria-controls="care-record-list"
                                :aria-expanded="careShowAll" :disabled="careLoadingAll" @click="toggleCareShowAll">
                                {{ careLoadingAll ? 'Loading…' : (careShowAll ? 'Show latest 3' : `Show all
                                (${careTeam.total})`) }}
                            </button>

                            <div v-if="carePrompt" ref="carePromptEl" class="care-prompt" role="status" tabindex="-1">
                                <p>
                                    <strong>Recommendation added.</strong>
                                    Use it as your current goal? Your current goal stays the same until you save a new
                                    one.
                                </p>
                                <div class="care-prompt__actions">
                                    <button class="primary" type="button" @click="reviewCarePrompt">Review</button>
                                    <button class="secondary" type="button" @click="dismissCarePrompt">Not now</button>
                                </div>
                            </div>
                            <p v-else class="section-feedback" role="status">{{ feedbackFor('care') }}</p>
                        </GlassCard>
                    </template>
                    <template v-else-if="selectedMethod === 'custom'">
                        <GlassCard icon="pi-sliders-h" :title="GOAL_SOURCE_TITLES.custom"
                            subtitle="Targets you set yourself. Both energy and protein are needed.">
                            <template #actions>
                                <button v-if="editing !== 'custom'" class="secondary" type="button"
                                    :aria-label="`${customGoal ? 'Edit' : 'Add'} ${GOAL_SOURCE_TITLES.custom}`"
                                    @click="editCustomGoal">
                                    <i :class="['pi', customGoal ? 'pi-pencil' : 'pi-plus']" aria-hidden="true"></i>
                                    {{ customGoal ? 'Edit' : 'Add' }}
                                </button>
                            </template>

                            <form v-if="editing === 'custom'" novalidate @submit.prevent="saveCustomGoal">
                                <p class="form-hint">If your care team gave you these numbers, add them under {{ GOAL_SOURCE_TITLES.care_team }} instead, so
                                    the date is kept.</p>
                                <div class="fields fields--two">
                                    <div class="field">
                                        <label class="field-label" for="field-custom-energy">Energy (kcal/day) <span
                                                class="req" aria-hidden="true">*</span></label>
                                        <input id="field-custom-energy" v-model="draft.energyKcal" type="text"
                                            inputmode="numeric" required :aria-invalid="Boolean(errors.energyKcal)"
                                            :aria-describedby="errors.energyKcal ? 'custom-energy-error' : undefined"
                                            @input="delete errors.energyKcal">
                                        <span v-if="errors.energyKcal" id="custom-energy-error" class="field-error"
                                            role="alert">{{
                                            errors.energyKcal }}</span>
                                    </div>
                                    <div class="field">
                                        <label class="field-label" for="field-custom-protein">Protein (g/day) <span
                                                class="req" aria-hidden="true">*</span></label>
                                        <input id="field-custom-protein" v-model="draft.proteinG" type="text"
                                            inputmode="decimal" required :aria-invalid="Boolean(errors.proteinG)"
                                            :aria-describedby="errors.proteinG ? 'custom-protein-error' : undefined"
                                            @input="delete errors.proteinG">
                                        <span v-if="errors.proteinG" id="custom-protein-error" class="field-error"
                                            role="alert">{{ errors.proteinG
                                            }}</span>
                                    </div>
                                </div>
                                <div class="field notes-field">
                                    <label class="field-label" for="field-custom-note">Notes
                                        <small>Optional</small></label>
                                    <textarea id="field-custom-note" v-model="draft.note"
                                        :aria-invalid="Boolean(errors.note)"
                                        :aria-describedby="errors.note ? 'custom-note-error' : undefined"
                                        @input="delete errors.note"></textarea>
                                    <span v-if="errors.note" id="custom-note-error" class="field-error" role="alert">{{
                                        errors.note }}</span>
                                </div>
                                <div class="form-actions">
                                    <button class="primary" :disabled="saving === 'custom'">{{ saving === 'custom' ?
                                        'Saving…' : `Save ${GOAL_SOURCE_TITLES.custom}`
                                        }}</button>
                                    <button class="secondary" type="button" :disabled="Boolean(goalApi && saving)" @click="cancelEdit">Cancel</button>
                                </div>
                            </form>

                            <template v-else-if="customGoal">
                                <dl class="reference-values">
                                    <div class="value-tile">
                                        <dt class="value-tile__label">Energy</dt>
                                        <dd class="value-tile__value tabular">{{ formatKcal(customGoal.energyKcal) }}
                                            <small>kcal/day</small></dd>
                                    </div>
                                    <div class="value-tile">
                                        <dt class="value-tile__label">Protein</dt>
                                        <dd class="value-tile__value tabular">{{ formatGrams(customGoal.proteinG) }}
                                            <small>g/day</small></dd>
                                        <dd class="value-tile__source">About {{ formatExchanges(customGoal.proteinG) }}
                                            exchanges (7 g each)</dd>
                                    </div>
                                </dl>
                                <p v-if="customGoal.note" class="record__note">{{ customGoal.note }}</p>
                            </template>
                            <p v-else class="inset-note">No own goal added.</p>

                            <p class="section-feedback" role="status">{{ feedbackFor('custom') }}</p>
                        </GlassCard>
                    </template>

                    <!-- the review step appears once the source can be used; its card already explains what is missing -->
                    <template v-if="selectedOption && (goalApi || !selectedOption.disabledReason)">
                        <GlassCard id="set-goal-card" icon="pi-check-circle" title="Use as your current goal"
                            subtitle="Review the change, then confirm. Nothing changes until you confirm.">
                            <form v-if="!previewOpen" novalidate @submit.prevent="reviewGoal">
                                <div v-if="selectedOption" class="chosen-source">
                                    <p class="chosen-source__title">
                                        {{ selectedOption.title }}
                                        <span v-if="selectedOption.isCurrent" class="pill">Current</span>
                                    </p>
                                    <p class="option-card__values tabular">
                                        Energy: {{ selectedOption.energy ? `${selectedOption.energy} kcal/day` :
                                            (selectedOption.energyNote || 'Not available') }}
                                        · Protein: {{ selectedOption.protein ? `${selectedOption.protein} g/day` :
                                            (selectedOption.proteinNote || 'Not available') }}
                                    </p>
                                </div>
                                <p v-if="goalError" id="goal-error" class="field-error" role="alert">{{ goalError }}</p>

                                <div v-if="selectedMethod === 'care_team' && careChoices.length > 1"
                                    class="field care-choice">
                                    <label class="field-label" for="field-care-choice">Which recommendation?</label>
                                    <select id="field-care-choice" v-model="selectedCareId" :disabled="goalOutcomeUnknown || saving === 'goal'">
                                        <option v-for="(record, index) in careChoices" :key="record.id"
                                            :value="record.id">
                                            {{ careChoiceLabel(record, index) }}
                                        </option>
                                    </select>
                                </div>

                                <div class="form-actions">
                                    <button class="primary" :disabled="reviewingGoal || goalRefreshPending || Boolean(saving)">Review change</button>
                                </div>
                            </form>

                            <div v-else-if="reviewedOption" class="goal-preview">
                                <h3 ref="previewHeading" class="goal-preview__title" tabindex="-1">Review your new goal
                                </h3>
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
                                            <td>{{ energyText(previewCurrent?.energy) ? `${energyText(previewCurrent.energy)}
                                                kcal/day` : (previewCurrent ? goalNutrientText(previewCurrent, 'energy').missing :
                                                'Not set') }}</td>
                                            <td><strong>{{ reviewedOption.energy ? `${reviewedOption.energy} kcal/day` :
                                                    (reviewedOption.energyNote || 'Not available') }}</strong></td>
                                        </tr>
                                        <tr>
                                            <th scope="row">Protein</th>
                                            <td>{{ proteinText(previewCurrent?.protein) ? `${proteinText(previewCurrent.protein)}
                                                g/day` : (previewCurrent ? goalNutrientText(previewCurrent, 'protein').missing : 'Not set') }}</td>
                                            <td><strong>{{ reviewedOption.protein ? `${reviewedOption.protein} g/day` :
                                                    (reviewedOption.proteinNote || 'Not available') }}</strong></td>
                                        </tr>
                                        <tr>
                                            <th scope="row">Source</th>
                                            <td>{{ previewCurrent ? GOAL_SOURCE_TITLES[previewCurrent.sourceType] : 'None' }}</td>
                                            <td><strong>{{ reviewedOption.title }}</strong><br><small>{{
                                                    reviewedOption.meta }}</small></td>
                                        </tr>
                                    </tbody>
                                </table>
                                <ul v-if="previewNotes.length" class="goal-preview__notes">
                                    <li v-for="note in previewNotes" :key="note">{{ note }}</li>
                                </ul>
                                <p class="field-hint">Your earlier goal stays in Goal history.</p>
                                <div class="form-actions">
                                    <button class="primary" type="button" :disabled="saving === 'goal'"
                                        @click="confirmGoal">
                                        {{ saving === 'goal' ? 'Saving' : goalOutcomeUnknown ? 'Retry confirmation' : 'Confirm and save' }}
                                    </button>
                                    <button class="secondary" type="button" :disabled="saving === 'goal' || goalOutcomeUnknown"
                                        @click="backFromPreview">Back</button>
                                </div>
                            </div>

                            <p v-if="!goalApi" id="goal-feedback" class="section-feedback" role="status" tabindex="-1">
                                {{ feedbackFor('goal') }}
                            </p>
                        </GlassCard>
                    </template>
                    <p v-if="goalApi" id="goal-feedback" class="section-feedback" role="status" tabindex="-1">
                        {{ feedbackFor('goal') }}
                    </p>
                    <button v-if="goalRefreshPending" type="button" class="secondary" :disabled="Boolean(saving)"
                        @click="retryCloudRefresh">Refresh current goal and history</button>
                </section>

                <section v-else-if="activeModule === 'health'" :id="panelId('health')" class="module-panel"
                    role="tabpanel" :aria-labelledby="tabId('health')" tabindex="-1">
                    <GlassCard class="health-card" icon="pi-user" title="Your health details"
                        subtitle="Answer what you can, in any order. You can leave any question for later.">
                        <div class="health-meta">
                            <p class="health-meta__updated">
                                Last updated:
                                <strong v-if="healthUpdatedAt" class="tabular">{{ formatTimestampDate(healthUpdatedAt)
                                    }}</strong>
                                <span v-else class="is-empty">not available</span>
                            </p>
                            <button v-if="profileState?.meta.refreshPending && !editing" type="button"
                                class="secondary" @click="loadAll()">Refresh saved details</button>
                            <p class="health-meta__note">
                                <i class="pi pi-info-circle" aria-hidden="true"></i>
                                <span v-if="profileApi">Health details are saved with your signed-in account.</span>
                                <span v-else>Answers to the newer questions are kept in this browser only while the team confirms how
                                    they're stored.</span>
                            </p>
                        </div>
                        <div :class="['health-sections', { 'is-editing': editing.startsWith('health:') }]">
                            <template v-for="sec in HEALTH_SECTIONS" :key="sec.key">
                                <HealthSection v-model:draft="draft"
                                    :section="sec" :answers="answers" :editing="editing === `health:${sec.key}`"
                                    :saving="saving === `health:${sec.key}`" :save-blocked="profileConflict"
                                    :errors="editing === `health:${sec.key}` ? errors : {}"
                                    :feedback="feedbackFor(`health:${sec.key}`)" @edit="editSection(sec.key)"
                                    @save="saveSection(sec.key)" @cancel="cancelEdit">
                                    <template #before-actions>
                                        <div v-if="editing === `health:${sec.key}` && Object.keys(concurrentAnswers).length" class="field-hint">
                                            <p>These saved answers also changed. Compare them with your draft before saving.</p>
                                            <ul>
                                                <li v-for="(value, key) in concurrentAnswers" :key="key">
                                                    {{ HEALTH_FIELDS[key].label }} &middot; {{ latestAnswerText(key, value) }}
                                                </li>
                                            </ul>
                                        </div>
                                    </template>
                                    <button v-if="profileConflict && editing === `health:${sec.key}`" type="button"
                                        class="secondary" :disabled="Boolean(saving)" @click="reloadProfileConflict">
                                        Load latest details to review
                                    </button>
                                </HealthSection>
                            </template>
                        </div>
                    </GlassCard>
                </section>

                <section v-else-if="activeModule === 'dietary'" :id="panelId('dietary')" class="module-panel"
                    role="tabpanel" :aria-labelledby="tabId('dietary')" tabindex="-1">
                    <DietaryNeedsCard ref="dietaryCard" />
                </section>

                <section v-else :id="panelId('history')" class="module-panel" role="tabpanel"
                    :aria-labelledby="tabId('history')" tabindex="-1">
                    <p v-if="!goalSavingAvailable" class="info-bar" role="status">Goal history is unavailable in this test mode.</p>
                    <GlassCard v-else icon="pi-history" title="Goal history" subtitle="Past goal records, newest first.">
                        <EmptyState v-if="!plans.items.length" icon="pi-file" message="No goals saved yet." />
                        <ol v-else class="goal-history">
                            <li v-for="plan in plans.items" :key="plan.id" class="history-item">
                                <div class="history-item__head">
                                    <strong>{{ formatDateTime(plan.effectiveAt) }}</strong>
                                    <span v-if="plan.id === plans.activePlanId" class="pill">Current</span>
                                </div>
                                <p class="history-item__source">{{ GOAL_SOURCE_TITLES[plan.sourceType] }}</p>
                                <p class="tabular">{{ historyLine(plan, 'energy') }}</p>
                                <p class="tabular">{{ historyLine(plan, 'protein') }}</p>

                                <details v-if="plan.calculation || plan.sourceRef || plan.note">
                                    <summary>Saved details</summary>
                                    <p v-if="plan.sourceRef?.recommendedOn">Recommended on {{
                                        formatDate(plan.sourceRef.recommendedOn)
                                        }}</p>
                                    <p v-if="isSpecV1Plan(plan)">
                                        {{ GOAL_SOURCE_TITLES.calculated }} ({{ plan.calculation.formulaVersion }})<template
                                            v-if="plan.calculation.calculationWeight">
                                            · weight used {{ formatKg(plan.calculation.calculationWeight.valueKg) }} kg,
                                            current weight,
                                            measured on {{
                                                formatDate(plan.calculation.calculationWeight.measurementDate) }}</template>
                                    </p>
                                    <p v-else-if="plan.calculation?.version && plan.sourceType === 'calculated'">
                                        Earlier workbook method ({{ plan.calculation.version }}) · {{
                                            plan.calculation.inputsSnapshot.ckdStage }} ·
                                        {{ plan.calculation.inputsSnapshot.heightCm }} cm · age {{
                                        plan.calculation.inputsSnapshot.age
                                        }}
                                    </p>
                                    <p v-if="plan.sourceType === 'legacy'">Set with the previous method.</p>
                                    <p v-if="plan.note">{{ plan.note }}</p>
                                </details>
                            </li>
                        </ol>
                    </GlassCard>
                </section>
            </template>
        </div>
        <ConfirmDialog ref="confirmSwitch" title="Discard your changes?"
            message="Your changes in the section you're editing are not saved yet." confirm-label="Discard changes"
            cancel-label="Keep editing" />
    </ScreenLayout>
</template>

<style scoped>
/* Getting Started return bar (D-111) */
.guide-bar {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    gap: 0.75rem 1.25rem;
    align-items: center;
    margin-bottom: 1.25rem;
    padding: 0.875rem 1rem;
    border: 1px solid rgb(106 82 158 / 22%);
    border-radius: 18px;
    background: rgb(233 225 250 / 70%);
}

.guide-bar__text {
    display: flex;
    align-items: flex-start;
    gap: 0.625rem;
    margin: 0;
    color: var(--rp-ink);
}

.guide-bar__text .pi {
    margin-top: 0.2rem;
    color: var(--rp-lavender-strong);
}

.guide-bar__actions {
    display: flex;
    flex-wrap: wrap;
    gap: 0.625rem;
}

@media (max-width: 700px) {
    .guide-bar {
        grid-template-columns: minmax(0, 1fr);
    }

    .guide-bar__actions>* {
        flex: 1 1 8rem;
    }
}

/* Health Details v2 (DH-NG-004) */
.health-meta {
    display: grid;
    gap: 0.375rem;
    margin: 1rem 0;
}

.health-meta p {
    margin: 0;
}

.health-meta__updated {
    color: var(--rp-text);
}

.health-meta__updated .is-empty {
    color: var(--rp-muted);
    font-style: italic;
}

.health-meta__note {
    display: flex;
    gap: 0.5rem;
    align-items: baseline;
    color: var(--rp-muted);
    font-size: 0.875rem;
}

.health-sections {
    display: grid;
    gap: 0.875rem;
}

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

.nutrition-tabs {
    margin-top: 1.25rem;
}

.module-panel {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 1.25rem;
    margin-top: 1rem;
}

.module-panel:focus {
    outline: none;
}

.option-group--picker {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 0.75rem;
    margin-top: 1rem;
}

.option-card.is-unavailable .option-card__title {
    color: var(--rp-text);
}

.chosen-source {
    display: grid;
    gap: 0.25rem;
    margin: 1rem 0 0.5rem;
}

.chosen-source p {
    margin: 0;
}

.chosen-source__title {
    color: var(--rp-ink);
    font-weight: 700;
}

.reference-conflict {
    display: grid;
    gap: 0.625rem;
    margin-bottom: 1rem;
    padding: 1rem 1.125rem;
    border: 1px solid rgb(106 82 158 / 30%);
    border-radius: 18px;
    background: rgb(233 225 250 / 45%);
}

.reference-conflict p {
    margin: 0;
}

.reference-conflict .goal-preview__table th,
.reference-conflict .goal-preview__table td {
    padding: 0.5rem 0.625rem;
    overflow-wrap: anywhere;
}

.reference-conflict__title {
    margin: 0;
    font-size: 1.0625rem;
}

.reference-conflict__title:focus-visible {
    outline: 2px solid var(--rp-lavender-strong);
    outline-offset: 4px;
}

.reference-link {
    justify-self: start;
    min-height: 44px;
    margin-top: 0.75rem;
}

.health-sections {
    grid-template-columns: repeat(2, minmax(0, 1fr));
}

.health-sections.is-editing {
    grid-template-columns: minmax(0, 1fr);
}

@media (max-width: 860px) {

    .option-group--picker,
    .health-sections {
        grid-template-columns: minmax(0, 1fr);
    }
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

[aria-invalid="true"] {
    border-color: var(--avoid-ink);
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
    margin: 0;
    font-size: 0.9375rem;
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

.reference-values--three {
    grid-template-columns: repeat(3, minmax(0, 1fr));
}

.value-tile__value--muted {
    color: var(--rp-muted);
    font-size: 1.125rem;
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
