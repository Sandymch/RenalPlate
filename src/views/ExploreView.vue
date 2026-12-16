<script setup>
/**
 * Explore Food landing page (DH-REC-001 §3, §4, §5, §6; D-134; Phase REC-A).
 *
 * A curated, text-only library of recipes and convenience snacks. Search and filters are the
 * user's own: nothing is set from a goal, CKD stage or health details, nothing is ranked by
 * nutrient, and the list keeps the catalog order. Only items through the publication gate are
 * listed (services/explore). Filters live in the address (?type, q, cat, pmin, pmax, emin, emax)
 * so Back from a food keeps them.
 */
import { computed, reactive, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import ScreenLayout from '../components/ScreenLayout/ScreenLayout.vue'
import ModuleTabs from '../components/ui/ModuleTabs.vue'
import ExploreCard from '../components/explore/ExploreCard.vue'
import { exploreItems, findExploreItem } from '../services/explore/index.js'
import { useSaved } from '../services/explore/saved.js'
import { isSample } from '../services/explore/catalog.js'
import { TYPE_FILTERS, filterItems, parseRange, availableCategories } from '../utils/exploreFilters.js'
import { plural } from '../utils/format.js'

const route = useRoute()
const router = useRouter()
const text = (v) => (typeof v === 'string' ? v : '')

const TABS = [...TYPE_FILTERS, { key: 'saved', label: 'Saved' }]
const f = reactive({
    type: TABS.some((t) => t.key === route.query.type) ? route.query.type : 'all',
    q: text(route.query.q), cat: text(route.query.cat) || 'all',
    pmin: text(route.query.pmin), pmax: text(route.query.pmax), emin: text(route.query.emin), emax: text(route.query.emax),
})

const protein = computed(() => parseRange(f.pmin, f.pmax))
const energy = computed(() => parseRange(f.emin, f.emax))
const categories = computed(() => availableCategories(exploreItems))
const hasSamples = exploreItems.some(isSample)

// Saved: the saved ids that are still visible, newest saved first; the rest are "not available" (§11.5)
const savedItems = computed(() => savedEntries.value.map((e) => findExploreItem(e.itemId)).filter(Boolean))
const unavailableSaved = computed(() => savedEntries.value.filter((e) => !findExploreItem(e.itemId)))
const inSaved = computed(() => f.type === 'saved')

// an invalid range is shown as an error and not applied, so the list never jumps on a typo
const results = computed(() => filterItems(inSaved.value ? savedItems.value : exploreItems, {
    type: inSaved.value ? 'all' : f.type, category: f.cat, query: f.q,
    protein: protein.value.valid ? protein.value : { min: null, max: null },
    energy: energy.value.valid ? energy.value : { min: null, max: null },
}))

const query = computed(() => {
    const out = {}
    if (f.type !== 'all') out.type = f.type
    for (const k of ['q', 'pmin', 'pmax', 'emin', 'emax']) if (f[k].trim()) out[k] = f[k].trim()
    if (f.cat !== 'all') out.cat = f.cat
    return out
})
watch(query, (q) => router.replace({ path: '/explore', query: q }))

const filtersActive = computed(() => Boolean(f.q.trim() || f.cat !== 'all' || f.pmin || f.pmax || f.emin || f.emax))
function clearFilters() {
    Object.assign(f, { q: '', cat: 'all', pmin: '', pmax: '', emin: '', emax: '' })
}
function showAll() {
    clearFilters()
    f.type = 'all'
}

const { savedEntries, isSaved, toggleSaved, ready, busy, phase, feedback, feedbackError, start } = useSaved()

</script>

<template>
    <ScreenLayout>
        <header class="page-head">
            <h1>Explore food</h1>
            <p class="intro">Browse recipes and everyday snacks with clear nutrition information.</p>
        </header>

        <!-- nothing published (and no samples in this build) -->
        <section v-if="!exploreItems.length && ready && !savedEntries.length" class="empty glass" aria-labelledby="explore-preparing">
            <span class="icon-tile" aria-hidden="true"><i class="pi pi-compass"></i></span>
            <h2 id="explore-preparing">Food ideas are being prepared</h2>
            <p>We're preparing recipes and snack information with verified ingredients, nutrition details and sources.</p>
        </section>

        <template v-else>
            <p v-if="hasSamples" class="info-bar sample-note">
                <i class="pi pi-info-circle" aria-hidden="true"></i>
                <span><strong>Sample content.</strong> These foods and numbers are examples for trying out Explore. They are not verified food information.</span>
            </p>

            <ModuleTabs class="type-tabs" :tabs="TABS" :model-value="f.type" label="Food type" id-prefix="explore"
                @select="f.type = $event" />

            <div :id="`explore-panel-${f.type}`" role="tabpanel" :aria-labelledby="`explore-tab-${f.type}`" class="explore">
                <section class="filters glass" aria-labelledby="explore-filters-title">
                    <h2 id="explore-filters-title" class="filters__title">Search and filter</h2>
                    <div class="field filters__search">
                        <label class="field-label" for="explore-search">Search</label>
                        <input id="explore-search" v-model="f.q" type="search" autocomplete="off"
                            placeholder="Search by food name or ingredient">
                    </div>
                    <div v-if="categories.length > 1" class="field">
                        <label class="field-label" for="explore-category">Meal category</label>
                        <select id="explore-category" v-model="f.cat">
                            <option value="all">All categories</option>
                            <option v-for="c in categories" :key="c.key" :value="c.key">{{ c.label }}</option>
                        </select>
                    </div>
                    <fieldset class="range">
                        <legend class="field-label">Protein per serving <small>(g)</small></legend>
                        <div class="range__row">
                            <div class="field">
                                <label class="range__label" for="explore-pmin">Min</label>
                                <input id="explore-pmin" v-model="f.pmin" inputmode="decimal" autocomplete="off"
                                    :aria-invalid="protein.minError ? 'true' : undefined" aria-describedby="explore-pmin-error explore-range-hint">
                                <p id="explore-pmin-error" class="field-error" aria-live="polite">{{ protein.minError }}</p>
                            </div>
                            <div class="field">
                                <label class="range__label" for="explore-pmax">Max</label>
                                <input id="explore-pmax" v-model="f.pmax" inputmode="decimal" autocomplete="off"
                                    :aria-invalid="protein.maxError ? 'true' : undefined" aria-describedby="explore-pmax-error explore-range-hint">
                                <p id="explore-pmax-error" class="field-error" aria-live="polite">{{ protein.maxError }}</p>
                            </div>
                        </div>
                    </fieldset>
                    <fieldset class="range">
                        <legend class="field-label">Energy per serving <small>(kcal)</small></legend>
                        <div class="range__row">
                            <div class="field">
                                <label class="range__label" for="explore-emin">Min</label>
                                <input id="explore-emin" v-model="f.emin" inputmode="decimal" autocomplete="off"
                                    :aria-invalid="energy.minError ? 'true' : undefined" aria-describedby="explore-emin-error explore-range-hint">
                                <p id="explore-emin-error" class="field-error" aria-live="polite">{{ energy.minError }}</p>
                            </div>
                            <div class="field">
                                <label class="range__label" for="explore-emax">Max</label>
                                <input id="explore-emax" v-model="f.emax" inputmode="decimal" autocomplete="off"
                                    :aria-invalid="energy.maxError ? 'true' : undefined" aria-describedby="explore-emax-error explore-range-hint">
                                <p id="explore-emax-error" class="field-error" aria-live="polite">{{ energy.maxError }}</p>
                            </div>
                        </div>
                    </fieldset>
                    <p id="explore-range-hint" class="field-hint filters__hint">Leave a box empty for no limit. These are your own filter choices, not recommendations.</p>
                    <button v-if="filtersActive" type="button" class="link-button filters__clear" @click="clearFilters">Clear filters</button>
                </section>

                <section class="results" aria-labelledby="explore-results-title">
                    <h2 id="explore-results-title" :class="inSaved ? 'results__title' : 'sr-only'">{{ inSaved ? 'Saved foods' : 'Results' }}</h2>
                    <p v-if="!inSaved || ready" class="results__count" role="status">{{ plural(results.length, 'food') }}</p>
                    <p :class="['results__feedback', { 'is-error': feedbackError }]" aria-live="polite">{{ feedback }}
                        <button v-if="phase === 'failed' || phase === 'offline'" type="button" class="link-button" @click="start">Retry</button>
                    </p>
                    <ul v-if="results.length" class="results__list">
                        <li v-for="item in results" :key="item.id">
                            <ExploreCard :item="item" :query="query" :saved="isSaved(item.id)"
                                :save-disabled="!ready || busy(item.id)" :saving="busy(item.id)" @toggle-save="toggleSaved(item.id)" />
                        </li>
                    </ul>
                    <!-- nothing saved yet (§11.3) -->
                    <div v-else-if="inSaved && ready && !savedEntries.length" class="no-match glass">
                        <h3>No saved foods yet.</h3>
                        <p>Save recipes or snacks you'd like to revisit.</p>
                        <div class="no-match__actions">
                            <button type="button" class="primary" @click="showAll">Explore foods</button>
                        </div>
                    </div>
                    <div v-else-if="(!inSaved || ready) && !(inSaved && !savedItems.length && !filtersActive)" class="no-match glass">
                        <h3>No matching foods</h3>
                        <p>Try adjusting your filters or search terms.</p>
                        <div class="no-match__actions">
                            <button type="button" class="secondary" @click="clearFilters">Clear filters</button>
                            <button type="button" class="secondary" @click="showAll">Return to all foods</button>
                        </div>
                    </div>
                    <!-- saved but withdrawn, waiting to be checked again, or not in this build: no old numbers (§11.5) -->
                    <ul v-if="inSaved && unavailableSaved.length" class="results__list unavailable" aria-label="Saved foods not available">
                        <li v-for="e in unavailableSaved" :key="e.itemId">
                            <article class="gone glass">
                                <h3>Saved food not available</h3>
                                <p>It may have been removed or is waiting for its information to be checked again.</p>
                                <button type="button" class="secondary" :disabled="!ready || busy(e.itemId)" @click="toggleSaved(e.itemId, true)">Remove from saved</button>
                            </article>
                        </li>
                    </ul>
                </section>
            </div>
        </template>
    </ScreenLayout>
</template>

<style scoped>
.intro {
    max-width: 40rem;
    margin: 0.5rem 0 0;
    color: var(--rp-text);
}

.empty {
    display: grid;
    justify-items: start;
    gap: 0.75rem;
    max-width: 44rem;
    padding: clamp(1.25rem, 3vw, 2rem);
}

.empty h2,
.empty p {
    margin: 0;
}

.sample-note {
    max-width: 52rem;
    margin: 0 0 1rem;
}

.type-tabs {
    margin-bottom: 1rem;
}

@media (max-width: 600px) {
    .type-tabs {
        display: flex;
        width: 100%;
    }

    .type-tabs :deep(.module-tabs__tab) {
        flex: 1 1 auto;
        justify-content: center;
    }
}

.explore {
    display: grid;
    grid-template-columns: minmax(15rem, 18rem) minmax(0, 1fr);
    align-items: start;
    gap: 1.25rem;
}

.filters {
    display: grid;
    gap: 0.875rem;
    padding: 1.125rem;
}

.filters__title {
    margin: 0;
    font-size: 1rem;
}

.filters input,
.filters select {
    width: 100%;
    min-width: 0;
    min-height: 46px;
    padding: 0.625rem 0.875rem;
    border: 1px solid var(--rp-field-border);
    border-radius: 12px;
    color: var(--rp-ink);
    background-color: var(--glass-field-bg);
}

.filters input:focus-visible,
.filters select:focus-visible {
    outline: none;
    border-color: var(--rp-lavender-strong);
    box-shadow: 0 0 0 3px rgb(106 82 158 / 25%);
}

.filters [aria-invalid="true"] {
    border-color: var(--avoid-ink);
}

.range {
    min-width: 0;
    margin: 0;
    padding: 0;
    border: 0;
}

.range legend {
    margin-bottom: 0.375rem;
    padding: 0;
}

.range__row {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 0.625rem;
}

.range__label {
    color: var(--rp-text);
    font-size: 0.8125rem;
    font-weight: 600;
}

.range .field-error {
    margin: 0;
}

.range .field-error:empty {
    display: none;
}

.filters__hint {
    margin: 0;
}

.filters__clear {
    justify-self: start;
    padding: 0.25rem 0;
}

.results {
    display: grid;
    gap: 0.75rem;
    min-width: 0;
}

.results__title {
    margin: 0;
    font-size: 1.125rem;
}

.results__feedback {
    margin: 0;
    color: var(--rp-lavender-strong);
    font-weight: 650;
}

.results__feedback:empty {
    display: none;
}

.results__feedback.is-error {
    color: var(--avoid-ink);
}

.gone {
    display: grid;
    justify-items: start;
    gap: 0.5rem;
    padding: 1.125rem 1.25rem;
}

.gone h3,
.gone p {
    margin: 0;
}

.gone h3 {
    font-size: 1rem;
}

.gone p {
    color: var(--rp-muted);
}

.results__count {
    margin: 0;
    color: var(--rp-muted);
    font-weight: 600;
}

.results__list {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(min(100%, 16rem), 1fr));
    gap: 1rem;
    margin: 0;
    padding: 0;
    list-style: none;
}

.results__list > li {
    display: grid;
    min-width: 0;
}

.no-match {
    display: grid;
    gap: 0.5rem;
    padding: 1.25rem;
}

.no-match h3,
.no-match p {
    margin: 0;
}

.no-match__actions {
    display: flex;
    flex-wrap: wrap;
    gap: 0.75rem;
    margin-top: 0.25rem;
}

@media (max-width: 900px) {
    .explore {
        grid-template-columns: minmax(0, 1fr);
    }
}
</style>
