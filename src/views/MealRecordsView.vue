<script setup>
import { computed, nextTick, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import ScreenLayout from '../components/ScreenLayout/ScreenLayout.vue'
import GlassCard from '../components/ui/GlassCard.vue'
import DayTotals from '../components/food/DayTotals.vue'
import FoodRecordCard from '../components/food/FoodRecordCard.vue'
import AddFoodMenu from '../components/food/AddFoodMenu.vue'
import DateNavigator from '../components/food/DateNavigator.vue'
import FoodEntryFlow from '../components/food/FoodEntryFlow.vue'
import FoodHistory from '../components/food/FoodHistory.vue'
import { goals, goalApi, auth, foodRecords, foodRecordApi, ApiError } from '../api/index.js'
import { dayTotals } from '../services/foodTotals.js'
import { localToday, isCalendarDate, isFutureDate } from '../utils/dates.js'
import { formatLongDate } from '../utils/format.js'
import { goalSourceInfo } from '../utils/goalDisplay.js'

/**
 * Food Log date view (plan v2 C-8, F2). Route stays /meal-records (D-059); the date lives in
 * ?date=YYYY-MM-DD so a day can be bookmarked and the browser Back button works.
 * Any past date can be opened, never a future one (D-066). Add and edit run on this route
 * (?mode=new / ?edit=id). ?view=history switches to Food History (DH-FH-001, D-087); editing
 * from History carries ?from=history plus its range, search and page, so save, cancel and
 * delete return to the same list (D-092).
 */
const route = useRoute()
const router = useRouter()

const view = computed(() => (route.query.view === 'history' ? 'history' : 'daily'))
const fromHistory = computed(() => route.query.from === 'history')
const fromHome = computed(() => route.query.from === 'home') // Home's Log food (DH-HOME-002 C)
const HISTORY_KEYS = ['range', 'q', 'missing', 'page']
const historyQuery = () => Object.fromEntries(HISTORY_KEYS.filter((k) => route.query[k]).map((k) => [k, route.query[k]]))

const today = ref(localToday())

const selectedDate = computed(() => {
    const raw = String(route.query.date ?? '')
    return isCalendarDate(raw) && !isFutureDate(raw, today.value) ? raw : today.value
})
const dateLabel = computed(() => formatLongDate(selectedDate.value))

const loading = ref(true)
const loadError = ref('')
const records = ref([])
const foodUid = computed(() => auth.account?.value?.uid)
const foodEpoch = ref(0)
const switchingFoodAccount = ref(false)
const plan = ref(null)
const menu = ref(null)

let loadRevision = 0
async function load() {
    const revision = ++loadRevision
    const uid = auth.account?.value?.uid
    const isCurrent = () => revision === loadRevision && (!(goalApi || foodRecordApi) || auth.isCurrentAccount(uid))
    if ((goalApi || foodRecordApi) && !uid) return
    loading.value = true
    loadError.value = ''
    try {
        const [r, g] = await Promise.all([
            foodRecords.listFoodRecords({ date: selectedDate.value }),
            goals.listGoalPlans(),
        ])
        if (!isCurrent()) return
        records.value = r.data.items
        plan.value = g.data.items.find((p) => p.id === g.data.activePlanId) ?? null
        return true
    } catch (error) {
        if (isCurrent()) loadError.value = error instanceof ApiError ? error.message : 'Your food log could not be loaded.'
    } finally {
        if (isCurrent()) loading.value = false
    }
}

// ?focus=<recordId> (from Home's recent foods): bring that record into view once, briefly marked
const focusedId = ref(null)
async function focusRequested() {
    const id = route.query.focus
    if (!id || mode.value) return
    await nextTick()
    const el = document.getElementById(`food-record-${id}`)
    if (el) {
        el.scrollIntoView({ block: 'center' })
        el.focus({ preventScroll: true })
        focusedId.value = String(id)
    }
    const rest = { ...route.query }
    delete rest.focus
    router.replace({ query: rest })
}
watch(loading, (now) => { if (!now) focusRequested() })
watch(() => route.query.date, () => { focusedId.value = null })

// a missing, invalid or future date in the URL becomes today (kept as a calendar date);
// the day is (re)loaded when the date changes or when Daily Log is shown again
watch(() => [route.query.date, view.value], ([raw, v], old) => {
    today.value = localToday()
    if (raw !== undefined && raw !== selectedDate.value) {
        router.replace({ query: { ...route.query, date: selectedDate.value } })
        return
    }
    if (v === 'daily' && (!old || old[0] !== raw || old[1] !== v)) load()
}, { immediate: true })

const totals = computed(() => dayTotals(records.value, selectedDate.value))

function goTo(date) {
    router.push({ query: { ...route.query, date } })
}

function onDateChange(value) {
    if (isCalendarDate(value) && !isFutureDate(value, today.value)) goTo(value)
}

// goal card (DH-FL-003 §4): source and labelled dates, shared with Home (utils/goalDisplay.js)
const goalInfo = computed(() => goalSourceInfo(plan.value))
const hasPartial = computed(() => totals.value.itemCount > 0 &&
    (totals.value.energyKcal.missingItems > 0 || totals.value.proteinG.missingItems > 0))
const hasDemoValues = computed(() => records.value.some((r) => r.items.some((i) => i.valueSource === 'demo_estimate')))

const mode = computed(() => {
    if (route.query.edit) return 'edit'
    return route.query.mode === 'new' ? route.query.method : null
})
const modeTitle = computed(() => ({ photo: 'Food photo', manual: 'Manual log', edit: 'Edit record' })[mode.value] ?? 'Add food')

function onMethod(method) {
    router.push({ query: { date: selectedDate.value, mode: 'new', method } })
}

function onEdit(record) {
    router.push({ query: { date: selectedDate.value, edit: record.id } })
}
function onEditFromHistory(record) {
    router.push({ query: { date: record.date, edit: record.id, from: 'history', ...historyQuery() } })
}
const openDay = (date) => router.push({ query: { date } })

// where a flow returns to: History when it was opened from there, otherwise the day
const returnQuery = (date) => (fromHistory.value ? { view: 'history', ...historyQuery() } : { date })

// cancel goes back where the flow started; a save always lands on the day (DH-HOME-002 C)
function backToLog() {
    if (fromHome.value) router.push('/home')
    else router.push({ query: returnQuery(selectedDate.value) })
}

// Add to Food Log from Explore (DH-REC-001 §12): Cancel returns to that food, nothing is recorded
function backToExplore() {
    const item = String(route.query.item ?? '')
    router.push(item ? `/explore/${encodeURIComponent(item)}` : '/explore')
}

const viewLinks = computed(() => {
    const date = isCalendarDate(String(route.query.date ?? '')) ? { date: route.query.date } : {}
    return { daily: { query: date }, history: { query: { view: 'history', ...date } } }
})

// after saving: back to the same date, with the new record and updated totals (v0.1 §4)
const savedMessage = ref('')
const savedId = ref(null)
const savedDate = ref(null)
const savedBanner = ref(null)
async function retryDay() {
    const epoch = foodEpoch.value
    const refreshed = await load()
    if (foodRecordApi && refreshed && epoch === foodEpoch.value && savedMessage.value.includes('has not refreshed yet')) {
        savedMessage.value = savedMessage.value.split(' The day total')[0] + ' The day total is up to date.'
    }
}
async function onSaved(record, info = {}) {
    if (info.edited && info.movedFrom) {
        savedMessage.value = `Changes saved. The record moved to ${formatLongDate(record.date)}, and both days' totals are updated.`
    } else if (info.edited) {
        savedMessage.value = `Changes saved to ${formatLongDate(record.date)}. Your day total is updated.`
    } else {
        savedMessage.value = `Saved to ${formatLongDate(record.date)}. Your day total is updated.`
    }
    if (info.thumbnailsSkipped) {
        savedMessage.value += ' Photo previews could not be kept because this browser\'s demo storage is full.'
    }
    savedId.value = record.id
    savedDate.value = record.date
    const epoch = foodEpoch.value
    const toHistory = fromHistory.value
    if (foodRecordApi) savedMessage.value = 'Food record saved.'
    await router.push({ query: returnQuery(record.date) })
    if (epoch !== foodEpoch.value) return
    if (!toHistory) {
        const refreshed = await load()
        if (epoch !== foodEpoch.value) return
        if (foodRecordApi) savedMessage.value = refreshed ? `Saved to ${formatLongDate(record.date)}. Your day total is up to date.`
            : 'Food record saved. The day total has not refreshed yet.'
    }
    await nextTick()
    savedBanner.value?.focus()
}
async function onDeleted({ date }) {
    savedMessage.value = `Record deleted from ${formatLongDate(date)}. Your day total is updated.`
    savedId.value = null
    savedDate.value = date
    const epoch = foodEpoch.value
    const toHistory = fromHistory.value
    if (foodRecordApi) savedMessage.value = 'Food record deleted.'
    await router.push({ query: returnQuery(date) })
    if (epoch !== foodEpoch.value) return
    if (!toHistory) {
        const refreshed = await load()
        if (epoch !== foodEpoch.value) return
        if (foodRecordApi) savedMessage.value = refreshed ? `Record deleted from ${formatLongDate(date)}. Your day total is up to date.`
            : 'Food record deleted. The day total has not refreshed yet.'
    }
    await nextTick()
    savedBanner.value?.focus()
}

// the message belongs to that save only: it goes when the user opens a flow or another date
watch(() => route.query, (q, old) => {
    const switchedView = old && !old.mode && !old.edit && (q.view ?? '') !== (old.view ?? '')
    if (q.mode || q.edit || switchedView || (savedDate.value && q.date && q.date !== savedDate.value)) savedMessage.value = ''
})
if (foodRecordApi || goalApi) watch(foodUid, (uid) => {
    loadRevision++
    plan.value = null
    if (!foodRecordApi) {
        if (view.value === 'daily') void load()
        return
    }
    const epoch = ++foodEpoch.value
    records.value = []
    focusedId.value = null
    savedId.value = null
    savedDate.value = null
    savedMessage.value = ''
    loadError.value = ''
    switchingFoodAccount.value = true
    if (!uid) return
    const query = view.value === 'history' ? { view: 'history' } : {}
    // Let the global Auth route check start before removing the prior account's route context.
    void nextTick().then(() => {
        if (epoch === foodEpoch.value) return router.replace({ query })
    }).finally(() => {
        if (epoch !== foodEpoch.value) return
        switchingFoodAccount.value = false
        if (view.value === 'daily') void load()
    })
}, { flush: 'sync' })
</script>

<template>
    <ScreenLayout>
        <div class="food-page">
            <header class="page-head">
                <div class="page-intro">
                    <p class="eyebrow">{{ view === 'history' && !mode ? 'History' : 'Daily log' }}</p>
                    <h1>Food Log</h1>
                </div>
                <DateNavigator v-if="!mode && view === 'daily'" :date="selectedDate" :today="today" @change="onDateChange" />
            </header>

            <nav v-if="!mode" class="view-switch" aria-label="Food Log views">
                <RouterLink class="view-switch__item" :to="viewLinks.daily" :aria-current="view === 'daily' ? 'page' : undefined">
                    <i class="pi pi-calendar" aria-hidden="true"></i>
                    Daily log
                </RouterLink>
                <RouterLink class="view-switch__item" :to="viewLinks.history" :aria-current="view === 'history' ? 'page' : undefined">
                    <i class="pi pi-history" aria-hidden="true"></i>
                    History
                </RouterLink>
            </nav>

            <p v-if="foodRecordApi && (switchingFoodAccount || !foodUid)" class="info-bar" role="status">
                {{ foodUid ? 'Loading your food log.' : 'Sign in to view your food records.' }}
            </p>
            <FoodEntryFlow v-else-if="mode === 'manual' || mode === 'photo'" :key="`${foodEpoch}-${mode}`" :date="selectedDate" :method="mode"
                @cancel="backToLog" @saved="onSaved" />
            <FoodEntryFlow v-else-if="mode === 'explore'" :key="`${foodEpoch}-explore-${route.query.item}`" :date="selectedDate" method="explore"
                :explore-item-id="String(route.query.item ?? '')" @cancel="backToExplore" @saved="onSaved" />
            <FoodEntryFlow v-else-if="mode === 'edit'" :key="`${foodEpoch}-${route.query.edit}`" :date="selectedDate"
                :record-id="String(route.query.edit)" @cancel="backToLog" @saved="onSaved" @deleted="onDeleted" />

            <!-- an unknown mode in the URL -->
            <GlassCard v-else-if="mode" icon="pi-plus" :title="modeTitle" :subtitle="`For ${dateLabel}`">
                <p class="info-bar">
                    <i class="pi pi-info-circle" aria-hidden="true"></i>
                    <span>This step is still being built.</span>
                </p>
                <div class="form-actions">
                    <button class="secondary" type="button" @click="backToLog">Back to Food Log</button>
                </div>
            </GlassCard>

            <template v-else-if="view === 'history'">
                <p v-if="savedMessage" ref="savedBanner" class="saved-banner" role="status" tabindex="-1">
                    <i class="pi pi-check-circle" aria-hidden="true"></i>
                    <span>{{ savedMessage }}</span>
                    <button class="link-button" type="button" aria-label="Dismiss message" @click="savedMessage = ''">Dismiss</button>
                </p>
                <FoodHistory :key="foodEpoch" :today="today" :highlight-id="savedMessage ? savedId : null"
                    @edit="onEditFromHistory" @open-day="openDay" />
            </template>

            <template v-else>
                <p v-if="loading" class="info-bar" role="status">
                    <i class="pi pi-spin pi-spinner" aria-hidden="true"></i>
                    <span>Loading your food log…</span>
                </p>

                <div v-else-if="loadError" class="info-bar info-bar--error" role="alert">
                    <i class="pi pi-exclamation-circle" aria-hidden="true"></i>
                    <span>{{ savedMessage }} {{ loadError }}</span>
                    <button class="secondary" type="button" @click="retryDay">Retry loading the day</button>
                </div>

                <template v-else>
                    <p v-if="savedMessage" ref="savedBanner" class="saved-banner" role="status" tabindex="-1">
                        <i class="pi pi-check-circle" aria-hidden="true"></i>
                        <span>{{ savedMessage }}</span>
                        <button class="link-button" type="button" aria-label="Dismiss message" @click="savedMessage = ''">Dismiss</button>
                    </p>

                    <DayTotals :totals="totals" :plan="plan" />

                    <div class="log-layout">
                        <GlassCard class="foods-card" icon="pi-list" title="Foods logged"
                            :subtitle="records.length ? `${records.length} ${records.length === 1 ? 'record' : 'records'}` : ''">
                            <template v-if="records.length" #actions>
                                <button class="primary" type="button" @click="menu.open()">
                                    <i class="pi pi-plus" aria-hidden="true"></i>
                                    Add food
                                </button>
                            </template>

                            <div v-if="records.length" class="record-list">
                                <FoodRecordCard v-for="record in records" :key="record.id" :record="record"
                                    :id="`food-record-${record.id}`" tabindex="-1"
                                    :class="{ 'is-new': (record.id === savedId && savedMessage) || record.id === focusedId }">
                                    <template #actions>
                                        <button class="secondary edit-button" type="button"
                                            :aria-label="`Edit record: ${record.items.map((i) => i.name).join(', ')}`"
                                            @click="onEdit(record)">
                                            <i class="pi pi-pencil" aria-hidden="true"></i>
                                            Edit
                                        </button>
                                    </template>
                                </FoodRecordCard>
                            </div>

                            <div v-else class="log-empty">
                                <svg class="log-empty__art" viewBox="0 0 120 88" aria-hidden="true" focusable="false">
                                    <ellipse cx="60" cy="50" rx="44" ry="30" fill="#ddefea" />
                                    <ellipse cx="60" cy="48" rx="30" ry="19" fill="#ffffff" stroke="#c9dcd6" stroke-width="2" />
                                    <ellipse cx="60" cy="48" rx="18" ry="11" fill="#e9e1fa" />
                                    <rect x="8" y="26" width="5" height="44" rx="2.5" fill="#8067b2" opacity="0.55" />
                                    <rect x="107" y="26" width="5" height="44" rx="2.5" fill="#8067b2" opacity="0.55" />
                                </svg>
                                <h3 class="log-empty__title">Nothing logged for this day</h3>
                                <p class="log-empty__text">Start with a food photo or add an item manually.</p>
                                <div class="log-empty__actions">
                                    <button class="primary" type="button" @click="onMethod('photo')">
                                        <i class="pi pi-camera" aria-hidden="true"></i>
                                        Food photo
                                    </button>
                                    <button class="secondary" type="button" @click="onMethod('manual')">
                                        <i class="pi pi-pencil" aria-hidden="true"></i>
                                        Add manually
                                    </button>
                                </div>
                            </div>
                        </GlassCard>

                        <aside class="context-panel" aria-labelledby="context-title">
                            <h2 id="context-title" class="context-panel__title">
                                <i class="pi pi-info-circle" aria-hidden="true"></i>
                                About these numbers
                            </h2>

                            <div class="goal-ref">
                                <p class="goal-ref__label">Compared with</p>
                                <template v-if="goalInfo">
                                    <p class="goal-ref__source">{{ goalInfo.title }}</p>
                                    <p v-if="goalInfo.note" class="goal-ref__note">{{ goalInfo.note }}</p>
                                    <dl v-if="goalInfo.dates.length" class="goal-ref__dates">
                                        <div v-for="d in goalInfo.dates" :key="d.label">
                                            <dt>{{ d.label }}</dt>
                                            <dd class="tabular">{{ d.value }}</dd>
                                        </div>
                                    </dl>
                                </template>
                                <template v-else>
                                    <p class="goal-ref__source goal-ref__source--none">No current goal</p>
                                    <p class="goal-ref__note">Totals are shown without a comparison.</p>
                                </template>
                                <RouterLink class="goal-ref__link" to="/nutrition-goals">
                                    {{ goalInfo ? 'View goals' : 'Set a goal' }}
                                    <i class="pi pi-arrow-right" aria-hidden="true"></i>
                                </RouterLink>
                            </div>

                            <dl v-if="hasPartial || hasDemoValues" class="context-panel__list">
                                <div v-if="hasPartial">
                                    <dt>Partial totals</dt>
                                    <dd>Only foods with a value are added up. A missing value is never counted as 0, so the real total may be higher.</dd>
                                </div>
                                <div v-if="hasDemoValues">
                                    <dt>Demo values</dt>
                                    <dd>Items marked Demo estimate use sample numbers, not real nutrition data.</dd>
                                </div>
                            </dl>
                        </aside>
                    </div>
                </template>
            </template>

            <AddFoodMenu ref="menu" :date-label="dateLabel" @select="onMethod" />
        </div>
    </ScreenLayout>
</template>

<style scoped>
.food-page {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 1.25rem;
    max-width: 75rem; /* about 1200px (DH-FL-002 §2.1) */
    margin: 0 auto;
}

.page-head {
    display: flex;
    flex-wrap: wrap;
    align-items: flex-end;
    justify-content: space-between;
    gap: 1rem 1.5rem;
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

/* Daily log / History switch (D-087) */
.view-switch {
    display: inline-flex;
    justify-self: start;
    gap: 0.25rem;
    padding: 0.25rem;
    border: 1px solid rgb(255 255 255 / 80%);
    border-radius: 16px;
    background: rgb(255 255 255 / 55%);
    box-shadow: 0 2px 10px rgb(52 45 92 / 6%);
}

.view-switch__item {
    display: inline-flex;
    align-items: center;
    gap: 0.5rem;
    min-height: 44px;
    padding: 0.5rem 1rem;
    border-radius: 12px;
    color: var(--rp-text);
    font-weight: 650;
    text-decoration: none;
}

.view-switch__item .pi {
    font-size: 0.875rem;
}

.view-switch__item:hover {
    color: var(--rp-ink);
    background: rgb(255 255 255 / 70%);
}

.view-switch__item[aria-current="page"] {
    color: var(--rp-lavender-strong);
    background: rgb(233 225 250 / 95%);
}

/* list and context side by side on wide screens, so the list keeps a readable width */
.log-layout {
    display: grid;
    grid-template-columns: minmax(0, 2.2fr) minmax(16rem, 1fr);
    align-items: start;
    gap: 1.25rem;
}

.record-list {
    display: grid;
    gap: 0.75rem;
}

.record-list .is-new {
    border-color: rgb(106 82 158 / 45%);
    box-shadow: 0 0 0 3px rgb(106 82 158 / 14%);
}

.saved-banner {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.5rem 0.75rem;
    margin: 0;
    padding: 0.75rem 1rem;
    border-radius: 14px;
    color: var(--rp-ink);
    background: rgb(221 239 234 / 90%);
}

.saved-banner .pi {
    color: #2f6b5f;
}

.saved-banner span {
    flex: 1 1 14rem;
}

.saved-banner:focus-visible {
    outline: 3px solid rgb(47 107 95 / 45%);
    outline-offset: 2px;
}

.link-button {
    min-height: 40px;
    padding: 0 0.25rem;
}

.edit-button {
    min-height: 40px;
    padding: 0.375rem 0.875rem;
}

.log-empty {
    display: grid;
    justify-items: center;
    gap: 0.5rem;
    padding: 1.75rem 1rem 1.5rem;
    border: 1px dashed rgb(106 82 158 / 28%);
    border-radius: 18px;
    background: rgb(255 255 255 / 55%);
    text-align: center;
}

.log-empty__art {
    width: 120px;
    height: 88px;
    margin-bottom: 0.25rem;
}

.log-empty__title {
    margin: 0;
    font-size: 1.125rem;
}

.log-empty__text {
    margin: 0;
    color: var(--rp-text);
}

.log-empty__actions {
    display: flex;
    flex-wrap: wrap;
    justify-content: center;
    gap: 0.75rem;
    margin-top: 0.75rem;
}

/* quieter layer: contextual information (DH-FL-002 §2.2, level 4) */
.context-panel {
    padding: 1.125rem 1.25rem;
    border: 1px solid rgb(255 255 255 / 70%);
    border-radius: 20px;
    background: rgb(255 255 255 / 38%);
}

.context-panel__title {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    margin: 0 0 0.875rem;
    font-size: 0.9375rem;
}

.context-panel__title .pi {
    color: var(--rp-lavender-strong);
    font-size: 0.875rem;
}

.goal-ref {
    display: grid;
    gap: 0.25rem;
    padding: 0.875rem 1rem;
    border: 1px solid rgb(255 255 255 / 85%);
    border-radius: 16px;
    background: rgb(255 255 255 / 70%);
}

.goal-ref p {
    margin: 0;
}

.goal-ref__label {
    color: var(--rp-muted);
    font-size: 0.75rem;
    font-weight: 650;
    letter-spacing: 0.06em;
    text-transform: uppercase;
}

.goal-ref__source {
    color: var(--rp-ink);
    font-family: var(--font-display);
    font-size: 1.0625rem;
    font-weight: 650;
}

.goal-ref__source--none {
    color: var(--rp-text);
}

.goal-ref__note {
    color: var(--rp-text);
    font-size: 0.875rem;
}

.goal-ref__dates {
    display: grid;
    gap: 0.125rem;
    margin: 0.25rem 0 0;
}

.goal-ref__dates div {
    display: flex;
    flex-wrap: wrap;
    justify-content: space-between;
    gap: 0 0.75rem;
    font-size: 0.875rem;
}

.goal-ref__dates dt {
    color: var(--rp-muted);
}

.goal-ref__dates dd {
    margin: 0;
    color: var(--rp-ink);
}

.goal-ref__link {
    display: inline-flex;
    align-items: center;
    gap: 0.375rem;
    justify-self: start;
    min-height: 44px;
    margin-top: 0.25rem;
    color: var(--rp-lavender-strong);
    font-weight: 650;
}

.goal-ref__link .pi {
    font-size: 0.75rem;
}

.context-panel__list {
    display: grid;
    gap: 0.875rem;
    margin: 1rem 0 0;
}

.context-panel__list dt {
    color: var(--rp-ink);
    font-size: 0.8125rem;
    font-weight: 650;
}

.context-panel__list dd {
    margin: 0.125rem 0 0;
    color: var(--rp-text);
    font-size: 0.875rem;
}

.context-panel__list a {
    color: var(--rp-lavender-strong);
    font-weight: 650;
}

.info-bar {
    margin: 0;
}

.form-actions {
    margin-top: 1rem;
}

@media (max-width: 960px) {
    .log-layout {
        grid-template-columns: minmax(0, 1fr);
    }
}

@media (max-width: 520px) {
    .page-head {
        align-items: stretch;
    }

    .page-head > * {
        flex: 1 1 100%;
    }

    .log-empty__actions {
        flex-direction: column;
        width: 100%;
    }

    .log-empty__actions button {
        width: 100%;
    }
}
</style>
