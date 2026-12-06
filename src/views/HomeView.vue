<script setup>
import { computed, onMounted, onUnmounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import ScreenLayout from '../components/ScreenLayout/ScreenLayout.vue'
import AddFoodMenu from '../components/food/AddFoodMenu.vue'
import TodaySnapshot from '../components/home/TodaySnapshot.vue'
import RecentFoods from '../components/home/RecentFoods.vue'
import CurrentGoals from '../components/home/CurrentGoals.vue'
import SetupCard from '../components/home/SetupCard.vue'
import { api, auth, dietaryNeeds, dietaryNeedsApi, goals, goalApi, profileApi, foodRecords, foodRecordApi, ApiError, storage, dataMode, dataInBrowser } from '../api/index.js'
import { loadHealthContext } from '../prototype/healthContext.js'
import { loadOnboarding, updateOnboarding } from '../prototype/localProfile.js'
import { setupItems } from '../utils/setupProgress.js'
import { dayTotals } from '../services/foodTotals.js'
import { recentFoods } from '../services/foodHistory.js'
import { localToday } from '../utils/dates.js'
import { canSaveGoals, profileHealthContext, watchProfileUser } from '../utils/profileSession.js'
import { formatLongDate, formatTimestampDate } from '../utils/format.js'

/**
 * Home P0 (DH-HOME-001, DH-HOME-002; supersedes D-057). A daily entry point: log food, see what
 * has been recorded today, find recent foods, see the current goals. Everything comes from the
 * existing data and Food Log functions; Home calculates nothing of its own and compares nothing
 * with goals. Not in P0: Quick Re-log, Learning preview, Weekly Recap, trends.
 */
const router = useRouter()
const today = ref(localToday())

const loading = ref(true)
const loadError = ref('')
const summaryUnavailable = ref(false)
const records = ref([])
const recentRecords = ref([])
const plan = ref(null)

const healthUpdatedAt = ref(null)
let profileScope
let stopWatchingProfile

async function load(scope = profileScope) {
    loading.value = true
    loadError.value = ''
    summaryUnavailable.value = false
    today.value = localToday()
    const isCurrent = () => !scope || scope.isCurrent()
    try {
        if ((foodRecordApi || profileApi || dietaryNeedsApi) && !scope?.uid) {
            loadError.value = 'Log in to view your health details.'
            return
        }
        const daily = foodRecords.listFoodRecords(foodRecordApi ? { date: today.value } : undefined)
        const recent = foodRecordApi ? foodRecords.listFoodRecords({ recentItems: 3 }) : daily
        const readSummary = Promise.all([daily, goals.listGoalPlans(), dietaryNeeds.getDietaryNeeds(scope?.dietaryBinding).catch(() => null), recent])
        const [p, summary] = await Promise.all([
            (profileApi ?? api).getProfile(),
            profileApi ? readSummary.catch(() => null) : readSummary,
        ])
        if (!isCurrent() || (profileApi && p.meta.uid !== scope.uid)) return
        summaryUnavailable.value = !summary
        const [r, g, d, newest] = summary ?? []
        recentRecords.value = newest?.data.items ?? []
        records.value = r?.data.items ?? []
        const activePlanId = g?.data.activePlanId ?? null
        plan.value = g?.data.items.find((x) => x.id === activePlanId) ?? null
        const healthContext = profileHealthContext(profileApi, p.data, loadHealthContext)
        setup.value = setupItems({ profile: p.data, healthContext, dietaryNeeds: d?.data, activePlanId })
            .filter((item) => (summary || item.key === 'health') && (item.key !== 'dietary' || d) && (item.key !== 'goal' || (goalApi || (dataInBrowser && canSaveGoals(profileApi)))))
        healthUpdatedAt.value = p.data?.updatedAt ?? null
    } catch (error) {
        if (isCurrent()) loadError.value = error instanceof ApiError ? error.message : 'Your Home summary could not be loaded.'
    } finally {
        if (isCurrent()) loading.value = false
    }
}

function loadForScope(scope) {
    profileScope = scope
    records.value = []
    recentRecords.value = []
    plan.value = null
    setup.value = []
    healthUpdatedAt.value = null
    void load(scope)
}

onMounted(() => {
    if (dietaryNeedsApi) {
        stopWatchingProfile = auth.subscribeToSession((uid) => {
            const session = uid ? auth.captureSession(uid) : null
            const scope = {
                uid, dietaryBinding: { expectedUid: uid, session },
                isCurrent: () => profileScope === scope && (!session || session.isCurrent()),
            }
            loadForScope(scope)
        })
    } else if (foodRecordApi || profileApi) {
        stopWatchingProfile = watchProfileUser(foodRecordApi ?? profileApi, loadForScope)
    } else {
        void load()
    }
})
onUnmounted(() => {
    profileScope = null
    stopWatchingProfile?.()
})

// Make RenalPlate yours (DH-ACC-002 §13): personal mode only, until dismissed
const setup = ref([])
const setupDismissed = ref(dataMode === 'demo' || Boolean(loadOnboarding(storage).setupCardDismissedAt))
const showSetup = computed(() => !setupDismissed.value && setup.value.length > 0)
const logButton = ref(null)
function dismissSetup() {
    setupDismissed.value = true
    try {
        updateOnboarding(storage, { setupCardDismissedAt: new Date().toISOString() })
    } catch {
        // stays hidden for this visit even if it cannot be saved
    }
    logButton.value?.focus()
}

const totals = computed(() => dayTotals(records.value, today.value))
const todayHasDemo = computed(() => records.value.some((r) => r.date === today.value && r.items.some((i) =>
    i.valueSource === 'demo_estimate' && (typeof i.energyKcal === 'number' || typeof i.proteinG === 'number'))))
const recents = computed(() => recentFoods(recentRecords.value, 3))

// Log food: the Food Log's own menu and flow, for today; cancel comes back here (DH-HOME-002 C)
const menu = ref(null)
const openMenu = () => menu.value?.open()
function onMethod(method) {
    router.push({ path: '/meal-records', query: { date: today.value, mode: 'new', method, from: 'home' } })
}
</script>

<template>
    <ScreenLayout>
        <div class="home" :class="{ 'home--setup': showSetup }">
            <section class="hero" aria-labelledby="home-title">
                <h1 id="home-title" class="hero__title">Your food, your pace.</h1>
                <p class="hero__text">Log what you eat, understand your nutrition, and find helpful guidance along the way.</p>
                <div class="hero__actions">
                    <button ref="logButton" class="primary hero__log" type="button" @click="openMenu">
                        <i class="pi pi-plus" aria-hidden="true"></i>
                        Log food
                    </button>
                </div>
            </section>

            <p v-if="loading" class="info-bar home__status" role="status">
                <i class="pi pi-spin pi-spinner" aria-hidden="true"></i>
                <span>Loading your summary…</span>
            </p>
            <div v-else-if="loadError" class="info-bar info-bar--error home__status" role="alert">
                <i class="pi pi-exclamation-circle" aria-hidden="true"></i>
                <span>{{ loadError }}</span>
                <button class="secondary" type="button" @click="load()">Try again</button>
            </div>

            <template v-else>
                <p v-if="profileApi && healthUpdatedAt" class="muted">
                    Health details last updated {{ formatTimestampDate(healthUpdatedAt) }}
                </p>
                <SetupCard v-if="showSetup" class="home__setup" :items="setup" @dismiss="dismissSetup" />
                <p v-if="summaryUnavailable" class="info-bar home__status" role="status">
                    Food records and nutrition goals could not be loaded.
                    <button class="secondary" type="button" @click="load()">Try again</button>
                </p>
                <template v-else>
                    <TodaySnapshot class="home__today" :date="today" :totals="totals" :has-demo="todayHasDemo" :plan="plan" />
                    <RecentFoods class="home__recent" :foods="recents" />
                    <CurrentGoals class="home__goals" :plan="plan" />
                </template>
            </template>
        </div>

        <AddFoodMenu ref="menu" :date-label="formatLongDate(today)" @select="onMethod" />
    </ScreenLayout>
</template>

<style scoped>
/* desktop: hero | today, then recent | goals, 60:40 (DH-HOME-001 §4); one column on narrow screens */
.home {
    display: grid;
    grid-template-columns: minmax(0, 3fr) minmax(0, 2fr);
    grid-template-areas:
        "hero today"
        "recent goals";
    align-items: stretch;
    gap: 1.25rem;
}

.home--setup {
    grid-template-areas:
        "hero today"
        "setup setup"
        "recent goals";
}

.home__setup {
    grid-area: setup;
}

.hero {
    grid-area: hero;
    display: grid;
    align-content: center;
    gap: 0.75rem;
    padding: clamp(1.5rem, 3.5vw, 2.5rem);
    border: 1px solid rgb(255 255 255 / 85%);
    border-radius: 24px;
    background:
        linear-gradient(135deg, rgb(233 225 250 / 95%) 0%, rgb(243 238 252 / 90%) 55%, rgb(236 246 243 / 85%) 100%);
    box-shadow: 0 8px 28px rgb(52 45 92 / 8%);
}

.hero__title {
    margin: 0;
    color: var(--rp-ink);
    font-size: clamp(1.875rem, 1.4rem + 1.6vw, 2.625rem);
    line-height: 1.15;
}

.hero__text {
    max-width: 34rem;
    margin: 0;
    color: var(--rp-text);
    font-size: 1.0625rem;
}

.hero__actions {
    display: flex;
    flex-wrap: wrap;
    gap: 0.75rem;
    margin-top: 0.5rem;
}

.hero__log {
    min-height: 48px;
    padding-inline: 1.5rem;
}

.home__status {
    grid-area: today;
    align-self: start;
}

.home__today {
    grid-area: today;
}

.home__recent {
    grid-area: recent;
}

.home__goals {
    grid-area: goals;
}

@media (max-width: 860px) {
    .home {
        grid-template-columns: minmax(0, 1fr);
        grid-template-areas:
            "hero"
            "today"
            "recent"
            "goals";
        gap: 1rem;
    }

    .home--setup {
        grid-template-areas:
            "hero"
            "setup"
            "today"
            "recent"
            "goals";
    }

    .hero__log {
        width: 100%;
        justify-content: center;
    }
}
</style>
