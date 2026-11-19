<script setup>
import { computed, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import ScreenLayout from '../components/ScreenLayout/ScreenLayout.vue'
import GlassCard from '../components/ui/GlassCard.vue'
import DayTotals from '../components/food/DayTotals.vue'
import FoodRecordCard from '../components/food/FoodRecordCard.vue'
import AddFoodMenu from '../components/food/AddFoodMenu.vue'
import DateNavigator from '../components/food/DateNavigator.vue'
import { api, ApiError } from '../api/index.js'
import { dayTotals } from '../services/foodTotals.js'
import { localToday, isCalendarDate, isFutureDate } from '../utils/dates.js'
import { formatLongDate, formatDate, formatTimestampDate, SOURCE_LABELS } from '../utils/format.js'

/**
 * Food Log date view (plan v2 C-8, F2). Route stays /meal-records (D-059); the date lives in
 * ?date=YYYY-MM-DD so a day can be bookmarked and the browser Back button works.
 * The same view is History (v0.1 §5): any past date, never a future one (D-066).
 * The add and edit flow arrives in F3 to F5 (?mode=new / ?edit=id on this route).
 */
const route = useRoute()
const router = useRouter()

const today = ref(localToday())

const selectedDate = computed(() => {
    const raw = String(route.query.date ?? '')
    return isCalendarDate(raw) && !isFutureDate(raw, today.value) ? raw : today.value
})
const dateLabel = computed(() => formatLongDate(selectedDate.value))

const loading = ref(true)
const loadError = ref('')
const records = ref([])
const plan = ref(null)
const menu = ref(null)

async function load() {
    loading.value = true
    loadError.value = ''
    try {
        const [r, g] = await Promise.all([
            api.listFoodRecords({ date: selectedDate.value }),
            api.listGoalPlans(),
        ])
        records.value = r.data.items
        plan.value = g.data.items.find((p) => p.id === g.data.activePlanId) ?? null
    } catch (error) {
        loadError.value = error instanceof ApiError ? error.message : 'Your food log could not be loaded.'
    } finally {
        loading.value = false
    }
}

// a missing, invalid or future date in the URL becomes today (kept as a calendar date)
watch(() => route.query.date, (raw) => {
    today.value = localToday()
    if (raw !== undefined && raw !== selectedDate.value) {
        router.replace({ query: { ...route.query, date: selectedDate.value } })
        return
    }
    load()
}, { immediate: true })

const totals = computed(() => dayTotals(records.value, selectedDate.value))

function goTo(date) {
    router.push({ query: { ...route.query, date } })
}

function onDateChange(value) {
    if (isCalendarDate(value) && !isFutureDate(value, today.value)) goTo(value)
}

// context panel: where the comparison goal comes from
const goalSource = computed(() => {
    const p = plan.value
    if (!p) return null
    const label = SOURCE_LABELS[p.sourceType] ?? 'Goal'
    if (p.sourceType === 'care_team' && p.sourceRef?.recommendedOn) return `${label}, ${formatDate(p.sourceRef.recommendedOn)}`
    return `${label}, set ${formatTimestampDate(p.effectiveAt)}`
})
const hasDemoValues = computed(() => records.value.some((r) => r.items.some((i) => i.valueSource === 'demo_estimate')))

const mode = computed(() => {
    if (route.query.edit) return 'edit'
    return route.query.mode === 'new' ? route.query.method : null
})
const modeTitle = computed(() => ({ photo: 'Food photo', manual: 'Manual log', edit: 'Edit record' })[mode.value] ?? 'Add food')

function onMethod(method) {
    router.push({ query: { date: selectedDate.value, mode: 'new', method } })
}

// edit flow arrives in F5; the entry point is already here (DH-FL-002 §5)
function onEdit(record) {
    router.push({ query: { date: selectedDate.value, edit: record.id } })
}

function backToLog() {
    router.push({ query: { date: selectedDate.value } })
}
</script>

<template>
    <ScreenLayout>
        <div class="food-page">
            <header class="page-head">
                <div class="page-intro">
                    <p class="eyebrow">Daily log</p>
                    <h1>Food Log</h1>
                </div>
                <DateNavigator v-if="!mode" :date="selectedDate" :today="today" @change="onDateChange" />
            </header>

            <!-- F3 to F6 replace this placeholder with the entry and edit flow -->
            <GlassCard v-if="mode" icon="pi-plus" :title="modeTitle" :subtitle="`For ${dateLabel}`">
                <p class="info-bar">
                    <i class="pi pi-info-circle" aria-hidden="true"></i>
                    <span>This step is still being built.</span>
                </p>
                <div class="form-actions">
                    <button class="secondary" type="button" @click="backToLog">Back to Food Log</button>
                </div>
            </GlassCard>

            <template v-else>
                <p v-if="loading" class="info-bar" role="status">
                    <i class="pi pi-spin pi-spinner" aria-hidden="true"></i>
                    <span>Loading your food log…</span>
                </p>

                <div v-else-if="loadError" class="info-bar info-bar--error" role="alert">
                    <i class="pi pi-exclamation-circle" aria-hidden="true"></i>
                    <span>{{ loadError }}</span>
                    <button class="secondary" type="button" @click="load">Try again</button>
                </div>

                <template v-else>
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
                                <FoodRecordCard v-for="record in records" :key="record.id" :record="record">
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
                            <h2 id="context-title" class="context-panel__title">About these numbers</h2>
                            <dl class="context-panel__list">
                                <div>
                                    <dt>Compared with</dt>
                                    <dd v-if="goalSource">{{ goalSource }}</dd>
                                    <dd v-else>No goal yet. Totals are shown without a comparison.</dd>
                                    <dd><RouterLink to="/nutrition-goals">{{ goalSource ? 'View goals' : 'Set a goal' }}</RouterLink></dd>
                                </div>
                                <div>
                                    <dt>Totals</dt>
                                    <dd>Only values you record are added up. A missing value is never counted as 0.</dd>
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
    margin: 0 0 0.75rem;
    font-size: 0.9375rem;
}

.context-panel__list {
    display: grid;
    gap: 0.875rem;
    margin: 0;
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

.info-bar--error {
    align-items: center;
    color: var(--avoid-ink);
    background: var(--avoid-bg);
}

.info-bar--error .pi {
    color: var(--avoid-ink);
}

.form-actions {
    display: flex;
    flex-wrap: wrap;
    gap: 0.75rem;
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
