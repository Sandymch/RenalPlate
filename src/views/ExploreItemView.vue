<script setup>
/**
 * Explore Food details (DH-REC-001 §8 to §10, §13, §14.3; D-134), simplified by UX-REC-REFINE-001.
 *
 * One overview card always shows the food, serving, protein and energy, its source/review status
 * and the two actions. Ingredients and declared allergens stay visible as a short summary; the full
 * ingredient and allergen statements, preparation, full nutrition facts and sources are folded into
 * expandable sections. Nothing is removed: closed sections stay in the page. Missing nutrients say
 * "Not available", never 0. Nothing says a food is safe, suitable or recommended (REC-D5). Only
 * items through the publication gate can be opened.
 */
import { computed, ref } from 'vue'
import { useRoute } from 'vue-router'
import { localToday } from '../utils/dates.js'
import ScreenLayout from '../components/ScreenLayout/ScreenLayout.vue'
import DisclosureSection from '../components/ui/DisclosureSection.vue'
import NutritionInsights from '../components/explore/NutritionInsights.vue'
import { findExploreItem } from '../services/explore/index.js'
import { EXPLORE_CATEGORIES, HEALTH_TOPICS, isSample, visibleHealthConsiderations } from '../services/explore/catalog.js'
import { nutrientRows } from '../utils/nutritionInsights.js'
import { typeLabel } from '../utils/exploreFilters.js'
import { formatDate, formatGrams, formatKcal } from '../utils/format.js'
import { useSaved } from '../services/explore/saved.js'

const route = useRoute()
const item = computed(() => findExploreItem(String(route.params.id ?? '')))
const back = computed(() => ({ path: '/explore', query: route.query }))
const isRecipe = computed(() => item.value?.type === 'recipe')
const snack = computed(() => item.value?.snack ?? null)

const g = (n) => (n == null ? null : `${formatGrams(n)} g`)
const kcal = (n) => (n == null ? null : `${formatKcal(n)} kcal`)

const showPackage = computed(() => Boolean(snack.value?.perPackage))
// Full nutrition facts. Protein and energy per serving are already in the overview tiles, so they
// are repeated only when the label also gives per-package values (§10.3); never multiplied here.
// Other nutrients appear when known; sodium, potassium and phosphorus always (Not available when
// unknown). The label gives no per-package value for them, so that column says Not available.
const rows = computed(() => {
    const i = item.value
    if (!i) return []
    const pkg = i.snack?.perPackage ?? null
    const main = showPackage.value
        ? [
            { label: 'Protein', serving: g(i.proteinG), pack: g(pkg.proteinG) },
            { label: 'Energy', serving: kcal(i.energyKcal), pack: kcal(pkg.energyKcal) },
        ]
        : []
    return [...main, ...nutrientRows(i).map((r) => ({ label: r.label, serving: r.value, pack: null }))]
})
const nutritionSection = ref(null)
const health = computed(() => (item.value ? visibleHealthConsiderations(item.value) : []))

// visible summary: ingredient names only (quantities and notes are in the full list)
const MAIN_SHOWN = 6
const mainIngredients = computed(() => {
    const names = (item.value?.ingredients ?? []).map((ing) => ing.name)
    const extra = names.length - MAIN_SHOWN
    return extra > 0 ? `${names.slice(0, MAIN_SHOWN).join(', ')} and ${extra} more` : names.join(', ')
})

// one line of provenance in the overview; never "approved" unless a real review exists
const status = computed(() => {
    const i = item.value
    if (!i) return null
    if (isSample(i) || !i.review) return { tone: 'unverified', icon: 'pi-info-circle', text: 'Sample · not verified or reviewed' }
    const checked = i.lastVerified ? ` · information checked ${formatDate(i.lastVerified)}` : ''
    return { tone: 'reviewed', icon: 'pi-check-circle', text: `Reviewed by ${i.review.reviewer} on ${formatDate(i.review.date)}${checked}` }
})

const saved = computed(() => Boolean(item.value) && isSaved(item.value.id))
const { isSaved, toggleSaved, ready, busy, phase, feedback, feedbackError, start } = useSaved()

const ingredientText = (ing) => [ing.quantity, ing.unit, ing.name].filter(Boolean).join(' ')
</script>

<template>
    <ScreenLayout>
        <RouterLink class="back-link" :to="back">
            <i class="pi pi-arrow-left" aria-hidden="true"></i>
            Back to Explore
        </RouterLink>

        <section v-if="!item" class="missing glass" aria-labelledby="explore-missing">
            <h1 id="explore-missing">This food is not available</h1>
            <p>It may have been removed or is waiting for its information to be checked again.</p>
            <RouterLink class="primary" :to="back">Back to Explore</RouterLink>
        </section>

        <article v-else class="detail" aria-labelledby="explore-item-title">
            <p v-if="isSample(item)" class="info-bar sample-note">
                <i class="pi pi-info-circle" aria-hidden="true"></i>
                <span><strong>Sample content.</strong> An example for trying out Explore, not verified food information.</span>
            </p>

            <div class="layout">
            <!-- A. overview: always visible; left column on desktop, first in reading order -->
            <section class="overview glass" aria-labelledby="explore-item-title">
                <p class="eyebrow">{{ typeLabel(item.type) }} · {{ EXPLORE_CATEGORIES[item.category] }}</p>
                <h1 id="explore-item-title">{{ item.title }}</h1>
                <p v-if="item.originalName" class="overview__original" lang="zh-Hant">{{ item.originalName }}</p>
                <p v-if="snack" class="overview__brand">{{ snack.brand }} · {{ snack.productName }}</p>

                <p class="overview__serving">
                    <span class="label">Serving</span>
                    {{ item.servingDescription }}<template v-if="isRecipe && item.recipe.servingsProduced">
                        · recipe makes {{ item.recipe.servingsProduced }} {{ item.recipe.servingsProduced === 1 ? 'serving' : 'servings' }}</template><template v-if="snack">
                        · {{ snack.servingsPerPackage }} {{ snack.servingsPerPackage === 1 ? 'serving' : 'servings' }} per package ({{ snack.packageSize }})</template>
                </p>

                <dl class="tiles">
                    <div class="tile">
                        <dt>Protein</dt>
                        <dd><span class="tile__value tabular">{{ g(item.proteinG) }}</span> <span class="tile__per">per serving</span></dd>
                    </div>
                    <div class="tile">
                        <dt>Energy</dt>
                        <dd><span class="tile__value tabular">{{ kcal(item.energyKcal) }}</span> <span class="tile__per">per serving</span></dd>
                    </div>
                </dl>

                <!-- C. nutrition insights (UX-REC-TAGS-001): facts only, no risk labels -->
                <NutritionInsights :item="item" @more="nutritionSection?.openAndFocus()" />

                <p :class="['status', `status--${status.tone}`]">
                    <i :class="['pi', status.icon]" aria-hidden="true"></i>
                    <span>{{ status.text }}</span>
                </p>

                <!-- two different things, never combined: nothing is logged from here (REC-D3, REC-D6) -->
                <div class="actions">
                    <RouterLink class="primary" :to="{ path: '/meal-records', query: { date: localToday(), mode: 'new', method: 'explore', item: item.id } }">
                        <i class="pi pi-plus" aria-hidden="true"></i>
                        Add to Food Log
                    </RouterLink>
                    <button type="button" :class="['secondary', 'save-toggle', { 'is-saved': saved }]" aria-label="Save for later"
                        :aria-pressed="saved ? 'true' : 'false'" :disabled="!ready || busy(item.id)" :aria-busy="busy(item.id)" @click="toggleSaved(item.id)">
                        <i :class="['pi', saved ? 'pi-bookmark-fill' : 'pi-bookmark']" aria-hidden="true"></i>
                        {{ busy(item.id) ? (saved ? 'Removing…' : 'Saving…') : saved ? 'Saved for later' : 'Save for later' }}
                    </button>
                </div>
                <p :class="['actions__feedback', { 'is-error': feedbackError }]" aria-live="polite">{{ feedback }}
                    <button v-if="phase === 'failed' || phase === 'offline'" type="button" class="link-button" @click="start">Retry</button>
                </p>
                <p class="actions__note">Saving doesn't add anything to your Food Log.</p>
            </section>

            <!-- B to D. details: right column on desktop, after the overview everywhere else (UX-REC-LAYOUT-002) -->
            <div class="more glass">
                <!-- B. ingredients: a recipe's list with quantities is primary content, so it is always shown;
                     a packaged snack shows its main ingredients and folds the full label away -->
                <section class="more__block" aria-labelledby="explore-ingredients">
                    <h2 id="explore-ingredients" class="more__title">{{ isRecipe ? 'Ingredients' : 'Ingredients & allergens' }}</h2>
                    <ul v-if="isRecipe" class="ingredients">
                        <li v-for="(ing, k) in item.ingredients" :key="k">
                            {{ ingredientText(ing) }}
                            <span v-if="ing.note" class="ingredients__note">{{ ing.note }}</span>
                        </li>
                    </ul>
                    <dl v-else class="summary">
                        <div><dt>Main ingredients</dt><dd>{{ mainIngredients }}</dd></div>
                    </dl>
                    <p v-if="item.ingredientNote" class="muted">{{ item.ingredientNote }}</p>
                    <p class="check-line">
                        Check the ingredients against your dietary needs.
                        <RouterLink :to="{ path: '/nutrition-goals', query: { tab: 'dietary' } }">View Dietary Needs</RouterLink>
                    </p>
                    <DisclosureSection :title="snack ? 'Full label and allergen details' : 'About allergens and dietary needs'" :level="3">
                        <template v-if="snack">
                            <ul class="ingredients">
                                <li v-for="(ing, k) in item.ingredients" :key="k">{{ ingredientText(ing) }}</li>
                            </ul>
                            <p v-if="snack.ingredientsLabel"><span class="label">As printed on the package:</span> {{ snack.ingredientsLabel }}</p>
                            <div>
                                <h4 class="sub-title">Manufacturer allergen statement</h4>
                                <p>{{ snack.allergenLabel || 'No allergen statement is recorded for this product.' }}</p>
                                <p class="muted">This is what the manufacturer declares. It does not rule out cross-contact.</p>
                            </div>
                        </template>
                        <div>
                            <h4 class="sub-title">Your dietary needs</h4>
                            <p>Review the listed ingredients alongside your recorded allergies, foods to avoid and any advice from your care team.</p>
                            <p class="muted">RenalPlate has not automatically verified whether this food is suitable for your individual dietary needs.</p>
                        </div>
                    </DisclosureSection>
                </section>

                <!-- recipe preparation: primary content, always shown -->
                <section v-if="isRecipe" class="more__block" aria-labelledby="explore-steps">
                    <h2 id="explore-steps" class="more__title">Preparation</h2>
                    <ol class="steps">
                        <li v-for="(step, k) in item.recipe.steps" :key="k">{{ step }}</li>
                    </ol>
                </section>

                <!-- C. full nutrition facts -->
                <DisclosureSection ref="nutritionSection" class="more__block" :title="snack ? 'Full nutrition label' : 'Full nutrition facts'" :hint="`${rows.length} nutrients`">
                    <table class="facts-table">
                        <caption class="sr-only">Nutrition per serving{{ showPackage ? ' and per package' : '' }}</caption>
                        <thead>
                            <tr><th scope="col">Nutrient</th><th scope="col">Per serving</th><th v-if="showPackage" scope="col">Per package</th></tr>
                        </thead>
                        <tbody>
                            <tr v-for="r in rows" :key="r.label">
                                <th scope="row">{{ r.label }}</th>
                                <td class="tabular" :class="{ 'is-missing': !r.serving }">{{ r.serving ?? 'Not available' }}</td>
                                <td v-if="showPackage" class="tabular" :class="{ 'is-missing': !r.pack }">{{ r.pack ?? 'Not available' }}</td>
                            </tr>
                        </tbody>
                    </table>
                    <p v-if="snack && !showPackage" class="muted">Per-package values are not listed for this product.</p>
                </DisclosureSection>

                <!-- Health Considerations (UX-REC-TAGS-001 P1): only reviewed, published, sourced statements; none yet -->
                <section v-if="health.length" class="more__block" aria-labelledby="explore-health">
                    <h2 id="explore-health" class="more__title">Health considerations</h2>
                    <div v-for="h in health" :key="h.topic" class="health">
                        <h3 class="sub-title">{{ HEALTH_TOPICS[h.topic] }}</h3>
                        <p>{{ h.statement }}</p>
                        <p class="muted">
                            <a :href="h.source.url" target="_blank" rel="noopener noreferrer">{{ h.source.label }}</a>
                            · Reviewed by {{ h.review.reviewer }} on {{ formatDate(h.review.date) }}
                        </p>
                    </div>
                </section>

                <!-- D. sources and product details -->
                <DisclosureSection class="more__block" :title="snack ? 'Sources and product details' : 'Sources and review'">
                    <dl class="pairs">
                        <template v-if="snack">
                            <div><dt>Brand</dt><dd>{{ snack.brand }}</dd></div>
                            <div><dt>Product</dt><dd>{{ snack.productName }}</dd></div>
                            <div><dt>Package</dt><dd>{{ snack.packageSize }}</dd></div>
                            <div v-if="snack.barcode"><dt>Barcode</dt><dd>{{ snack.barcode }}</dd></div>
                            <div v-if="snack.market"><dt>Market</dt><dd>{{ snack.market }}</dd></div>
                            <div v-if="snack.productVersion"><dt>Label version</dt><dd>{{ snack.productVersion }}</dd></div>
                            <div>
                                <dt>Retailer</dt>
                                <dd>
                                    {{ snack.retailer }}
                                    <span class="pairs__sub">{{ snack.retailerCheckedDate
                                        ? `Retailer information last checked: ${formatDate(snack.retailerCheckedDate)}`
                                        : 'Retailer information has not been checked yet.' }}</span>
                                </dd>
                            </div>
                        </template>
                        <div>
                            <dt>{{ isRecipe ? 'Recipe source' : 'Product source' }}</dt>
                            <dd>
                                <a v-if="item.source?.url" :href="item.source.url" target="_blank" rel="noopener noreferrer">{{ item.source.label }}</a>
                                <span v-else-if="item.source">{{ item.source.label }}</span>
                                <span v-else class="is-missing">Not verified yet</span>
                            </dd>
                        </div>
                        <div v-if="isRecipe && item.recipe.attribution"><dt>Recipe by</dt><dd>{{ item.recipe.attribution }}</dd></div>
                        <div>
                            <dt>Nutrition source</dt>
                            <dd>
                                <a v-if="item.nutritionSource" :href="item.nutritionSource.url" target="_blank" rel="noopener noreferrer">{{ item.nutritionSource.label }}</a>
                                <span v-else class="is-missing">Not verified yet</span>
                                <span v-if="item.nutritionSource?.method" class="pairs__sub">{{ item.nutritionSource.method }}</span>
                            </dd>
                        </div>
                        <div>
                            <dt>Review</dt>
                            <dd>
                                <template v-if="item.review">Reviewed by {{ item.review.reviewer }} on {{ formatDate(item.review.date) }} ({{ item.review.scope }})</template>
                                <span v-else class="is-missing">Not reviewed</span>
                            </dd>
                        </div>
                        <div v-if="item.lastVerified"><dt>Information last checked</dt><dd>{{ formatDate(item.lastVerified) }}</dd></div>
                        <div v-if="item.review?.limitations"><dt>Limitations</dt><dd>{{ item.review.limitations }}</dd></div>
                    </dl>
                </DisclosureSection>
            </div>
            </div>
        </article>
    </ScreenLayout>
</template>

<style scoped>
.back-link {
    display: inline-flex;
    align-items: center;
    gap: 0.375rem;
    margin-bottom: 0.75rem;
    color: var(--rp-lavender-strong);
    font-weight: 650;
}

.missing {
    display: grid;
    justify-items: start;
    gap: 0.75rem;
    max-width: 44rem;
    padding: clamp(1.25rem, 3vw, 2rem);
}

.missing h1,
.missing p {
    margin: 0;
}

.detail {
    display: grid;
    gap: 0.875rem;
    max-width: 46rem;
}

/* UX-REC-LAYOUT-002: one column (overview, then details) until both columns stay readable,
   then about 40/60 within a readable maximum width. Nothing is sticky. */
.layout {
    display: grid;
    align-items: start;
    gap: 0.875rem;
    min-width: 0;
}

@media (min-width: 960px) {
    .detail {
        max-width: 72rem;
    }

    .sample-note {
        max-width: 46rem;
    }

    .layout {
        grid-template-columns: minmax(0, 2fr) minmax(0, 3fr);
        gap: 1.25rem;
    }
}

.detail p {
    margin: 0;
}

.sample-note {
    font-size: 0.9375rem;
}

/* lighter glass: one overview card and one details card instead of a card per section */
.overview,
.more {
    box-shadow: 0 1px 3px rgb(40 30 80 / 6%);
}

.overview {
    display: grid;
    gap: 0.5rem;
    min-width: 0;
    padding: clamp(1rem, 3vw, 1.5rem);
}

.overview h1 {
    margin: 0;
    font-size: clamp(1.375rem, 3.5vw, 1.75rem);
    line-height: 1.25;
    overflow-wrap: anywhere;
}

.overview__original {
    color: var(--rp-text);
}

.overview__brand {
    color: var(--rp-muted);
    font-size: 0.9375rem;
}

.overview__serving {
    color: var(--rp-text);
}

.label {
    margin-inline-end: 0.25rem;
    color: var(--rp-muted);
    font-weight: 650;
}

.tiles {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 0.625rem;
    margin: 0.25rem 0 0;
}

.tile {
    display: grid;
    gap: 0.125rem;
    min-width: 0;
    padding: 0.75rem 0.875rem;
    border-radius: 14px;
    background: rgb(221 239 234 / 60%);
}

.tile dt {
    color: var(--rp-text);
    font-size: 0.875rem;
    font-weight: 650;
}

.tile dd {
    display: grid;
    gap: 0;
    margin: 0;
}

.tile__value {
    color: var(--rp-ink);
    font-size: 1.375rem;
    font-weight: 700;
}

.tile__per {
    color: var(--rp-muted);
    font-size: 0.8125rem;
}

.status {
    display: flex;
    align-items: flex-start;
    gap: 0.375rem;
    font-size: 0.875rem;
}

.status i {
    margin-top: 0.2rem;
}

.status--unverified {
    color: var(--rp-muted);
}

.status--reviewed {
    color: var(--rp-text);
}

.actions {
    display: flex;
    flex-wrap: wrap;
    gap: 0.625rem;
    margin-top: 0.25rem;
}

.actions > * {
    flex: 1 1 11rem;
    justify-content: center;
}

.save-toggle.is-saved {
    border-color: var(--rp-lavender);
    background: var(--rp-lavender-soft);
}

.actions__feedback {
    color: var(--rp-lavender-strong);
    font-weight: 650;
}

.actions__feedback:empty {
    display: none;
}

.actions__feedback.is-error {
    color: var(--avoid-ink);
}

.actions__note {
    color: var(--rp-muted);
    font-size: 0.8125rem;
}

.more {
    display: grid;
    min-width: 0;
    padding: 0.25rem clamp(0.75rem, 3vw, 1.25rem);
}

.more__block {
    min-width: 0;
    padding: 0.5rem 0;
}

.more__block + .more__block {
    border-top: 1px solid var(--rp-border);
}

section.more__block[aria-labelledby] {
    display: grid;
    gap: 0.5rem;
    padding: 1rem 0 0.25rem;
}

.more__title {
    margin: 0;
    padding-inline: 0.25rem;
    color: var(--rp-ink);
    font-size: 1rem;
    font-weight: 650;
}

.summary {
    display: grid;
    gap: 0.375rem;
    margin: 0;
    padding-inline: 0.25rem;
}

.summary div {
    display: grid;
    grid-template-columns: minmax(7.5rem, 10rem) minmax(0, 1fr);
    gap: 0.75rem;
}

.summary dt {
    color: var(--rp-muted);
    font-weight: 600;
}

.summary dd {
    margin: 0;
    color: var(--rp-ink);
    overflow-wrap: anywhere;
}

.check-line {
    padding-inline: 0.25rem;
    color: var(--rp-text);
}

.check-line a {
    color: var(--rp-lavender-strong);
    font-weight: 650;
    white-space: nowrap;
}

.sub-title {
    margin: 0 0 0.25rem;
    font-size: 0.9375rem;
}

.muted {
    color: var(--rp-muted);
    font-size: 0.875rem;
}

.pairs {
    display: grid;
    gap: 0.5rem;
    margin: 0;
}

.pairs div {
    display: grid;
    grid-template-columns: minmax(8rem, 11rem) minmax(0, 1fr);
    gap: 0.75rem;
}

.pairs dt {
    color: var(--rp-muted);
    font-weight: 600;
}

.pairs dd {
    display: grid;
    gap: 0.125rem;
    margin: 0;
    color: var(--rp-ink);
    overflow-wrap: anywhere;
}

.pairs__sub {
    color: var(--rp-muted);
    font-size: 0.875rem;
}

.facts-table {
    width: 100%;
    max-width: 34rem;
    border-collapse: collapse;
}

.facts-table th,
.facts-table td {
    padding: 0.5rem 0.625rem;
    border-bottom: 1px solid var(--rp-border);
    text-align: start;
}

.facts-table thead th {
    color: var(--rp-muted);
    font-size: 0.8125rem;
    font-weight: 650;
}

.facts-table tbody th {
    color: var(--rp-text);
    font-weight: 600;
}

.is-missing {
    color: var(--rp-muted);
    font-style: italic;
}

.ingredients,
.steps {
    display: grid;
    gap: 0.375rem;
    margin: 0;
    padding-inline-start: 1.25rem;
}

.ingredients__note {
    display: block;
    color: var(--rp-muted);
    font-size: 0.875rem;
}

@media (max-width: 480px) {
    .tiles {
        gap: 0.5rem;
    }

    .tile {
        padding: 0.625rem 0.75rem;
    }

    .tile__value {
        font-size: 1.25rem;
    }

    .summary div,
    .pairs div {
        grid-template-columns: minmax(0, 1fr);
        gap: 0.125rem;
    }

    .facts-table th,
    .facts-table td {
        padding: 0.5rem 0.25rem;
        font-size: 0.9375rem;
    }
}
</style>
