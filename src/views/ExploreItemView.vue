<script setup>
/**
 * Explore Food details (DH-REC-001 §8, §9, §10, §13, §14.3; D-134; Phase REC-B).
 *
 * Recipes and packaged snacks keep the information order of §10.1. Missing nutrients say "Not
 * available", never 0. Nothing here says a food is safe, suitable or recommended: dietary needs are
 * a prompt to compare the listed ingredients with the user's own records (REC-D5). Only items
 * through the publication gate can be opened; anything else shows "not available".
 */
import { computed, ref } from 'vue'
import { useRoute } from 'vue-router'
import { localToday } from '../utils/dates.js'
import ScreenLayout from '../components/ScreenLayout/ScreenLayout.vue'
import { findExploreItem } from '../services/explore/index.js'
import { EXPLORE_CATEGORIES, isSample } from '../services/explore/catalog.js'
import { typeLabel } from '../utils/exploreFilters.js'
import { formatDate, formatGrams, formatKcal } from '../utils/format.js'
import { isSaved, toggleSaved } from '../services/explore/saved.js'

const route = useRoute()
const item = computed(() => findExploreItem(String(route.params.id ?? '')))
const back = computed(() => ({ path: '/explore', query: route.query }))
const isRecipe = computed(() => item.value?.type === 'recipe')
const snack = computed(() => item.value?.snack ?? null)

const whole = new Intl.NumberFormat('en-AU', { maximumFractionDigits: 0 })
const mg = (n) => (n == null ? null : `${whole.format(n)} mg`)
const g = (n) => (n == null ? null : `${formatGrams(n)} g`)
const kcal = (n) => (n == null ? null : `${formatKcal(n)} kcal`)

// one row per nutrient; per package only when the label gives it (never multiplied here, §10.3)
const rows = computed(() => {
    const i = item.value
    if (!i) return []
    const pkg = i.snack?.perPackage ?? null
    return [
        { label: 'Protein', serving: g(i.proteinG), pack: pkg ? g(pkg.proteinG) : null },
        { label: 'Energy', serving: kcal(i.energyKcal), pack: pkg ? kcal(pkg.energyKcal) : null },
        { label: 'Sodium', serving: mg(i.nutrients?.sodiumMg), pack: null },
        { label: 'Potassium', serving: mg(i.nutrients?.potassiumMg), pack: null },
        { label: 'Phosphorus', serving: mg(i.nutrients?.phosphorusMg), pack: null },
    ]
})
const showPackage = computed(() => Boolean(snack.value?.perPackage))

const saved = computed(() => Boolean(item.value) && isSaved(item.value.id))
const feedback = ref('')
const feedbackError = ref(false)
function onToggle() {
    const { ok, message } = toggleSaved(item.value.id)
    feedback.value = message
    feedbackError.value = !ok
}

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
                <span><strong>Sample content.</strong> This food and its numbers are an example for trying out Explore. They are not verified food information.</span>
            </p>

            <!-- 1. identity and classification -->
            <header class="detail__head">
                <p class="eyebrow">{{ typeLabel(item.type) }} · {{ EXPLORE_CATEGORIES[item.category] }}</p>
                <h1 id="explore-item-title">{{ item.title }}</h1>
                <p v-if="item.originalName" class="detail__original" lang="zh-Hant">{{ item.originalName }}</p>
                <p v-if="snack" class="detail__brand">{{ snack.brand }} · {{ snack.productName }}</p>
            </header>

            <!-- 2. serving (and package) definition -->
            <section class="block glass" aria-labelledby="explore-serving">
                <h2 id="explore-serving">Serving</h2>
                <dl class="pairs">
                    <div><dt>One serving</dt><dd>{{ item.servingDescription }}</dd></div>
                    <div v-if="isRecipe && item.recipe.servingsProduced"><dt>Recipe makes</dt><dd>{{ item.recipe.servingsProduced }} {{ item.recipe.servingsProduced === 1 ? 'serving' : 'servings' }}</dd></div>
                    <template v-if="snack">
                        <div><dt>Package</dt><dd>{{ snack.packageSize }}</dd></div>
                        <div><dt>Servings per package</dt><dd>{{ snack.servingsPerPackage }}</dd></div>
                    </template>
                </dl>
            </section>

            <!-- 3. protein and energy, 4./5. full nutrition information -->
            <section class="block glass" aria-labelledby="explore-nutrition">
                <h2 id="explore-nutrition">{{ snack ? 'Nutrition label' : 'Nutrition information' }}</h2>
                <div class="key-facts">
                    <p><span class="key-facts__label">Protein</span> <span class="key-facts__value tabular">{{ g(item.proteinG) }}</span> <span class="per">per serving</span></p>
                    <p><span class="key-facts__label">Energy</span> <span class="key-facts__value tabular">{{ kcal(item.energyKcal) }}</span> <span class="per">per serving</span></p>
                </div>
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
                <p v-if="snack && !showPackage" class="muted note">Per-package values are not listed for this product.</p>
            </section>

            <!-- ingredients -->
            <section class="block glass" aria-labelledby="explore-ingredients">
                <h2 id="explore-ingredients">Ingredients</h2>
                <ul class="ingredients">
                    <li v-for="(ing, k) in item.ingredients" :key="k">
                        {{ ingredientText(ing) }}
                        <span v-if="ing.note" class="ingredients__note">{{ ing.note }}</span>
                    </li>
                </ul>
                <p v-if="snack?.ingredientsLabel" class="note"><span class="note__label">As printed on the package:</span> {{ snack.ingredientsLabel }}</p>
                <p v-if="item.ingredientNote" class="note">{{ item.ingredientNote }}</p>
            </section>

            <!-- recipe: preparation -->
            <section v-if="isRecipe" class="block glass" aria-labelledby="explore-steps">
                <h2 id="explore-steps">Preparation</h2>
                <ol class="steps">
                    <li v-for="(step, k) in item.recipe.steps" :key="k">{{ step }}</li>
                </ol>
            </section>

            <!-- snack: allergen statement and retailer -->
            <template v-if="snack">
                <section class="block glass" aria-labelledby="explore-allergens">
                    <h2 id="explore-allergens">Manufacturer allergen statement</h2>
                    <p>{{ snack.allergenLabel || 'No allergen statement is recorded for this product.' }}</p>
                    <p class="muted note">This is what the manufacturer declares. It does not rule out cross-contact.</p>
                </section>
                <section class="block glass" aria-labelledby="explore-retailer">
                    <h2 id="explore-retailer">Retailer information</h2>
                    <p>{{ snack.retailer }}</p>
                    <p class="muted note">{{ snack.retailerCheckedDate
                        ? `Retailer information last checked: ${formatDate(snack.retailerCheckedDate)}`
                        : 'Retailer information has not been checked yet.' }}</p>
                </section>
            </template>

            <!-- dietary needs (REC-D5): a prompt, never a match -->
            <section class="block glass" aria-labelledby="explore-dietary">
                <h2 id="explore-dietary">Check your dietary needs</h2>
                <p>Review the listed ingredients alongside your recorded allergies, foods to avoid and any advice from your care team.</p>
                <p class="muted note">RenalPlate has not automatically verified whether this food is suitable for your individual dietary needs.</p>
                <RouterLink class="secondary" :to="{ path: '/nutrition-goals', query: { tab: 'dietary' } }">
                    <i class="pi pi-heart" aria-hidden="true"></i>
                    Open Dietary Needs
                </RouterLink>
            </section>

            <!-- sources and review -->
            <section class="block glass" aria-labelledby="explore-sources">
                <h2 id="explore-sources">Sources and review</h2>
                <dl class="pairs">
                    <div>
                        <dt>{{ isRecipe ? 'Recipe source' : 'Product source' }}</dt>
                        <dd>
                            <a v-if="item.source" :href="item.source.url" target="_blank" rel="noopener noreferrer">{{ item.source.label }}</a>
                            <span v-else class="is-missing">Not verified yet</span>
                        </dd>
                    </div>
                    <div>
                        <dt>Nutrition source</dt>
                        <dd>
                            <a v-if="item.nutritionSource" :href="item.nutritionSource.url" target="_blank" rel="noopener noreferrer">{{ item.nutritionSource.label }}</a>
                            <span v-else class="is-missing">Not verified yet</span>
                            <span v-if="item.nutritionSource?.method" class="pairs__sub">{{ item.nutritionSource.method }}</span>
                        </dd>
                    </div>
                    <div v-if="isRecipe && item.recipe.attribution"><dt>Recipe by</dt><dd>{{ item.recipe.attribution }}</dd></div>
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
            </section>

            <!-- 10. save (REC-C) and Add to Food Log (REC-D): different things, never combined -->
            <section class="block glass actions" aria-labelledby="explore-actions">
                <h2 id="explore-actions" class="sr-only">Actions</h2>
                <div class="actions__buttons">
                    <RouterLink class="primary" :to="{ path: '/meal-records', query: { date: localToday(), mode: 'new', method: 'explore', item: item.id } }">
                        <i class="pi pi-plus" aria-hidden="true"></i>
                        Add to Food Log
                    </RouterLink>
                    <button type="button" :class="['secondary', 'save-toggle', { 'is-saved': saved }]" aria-label="Save for later"
                        :aria-pressed="saved ? 'true' : 'false'" @click="onToggle">
                        <i :class="['pi', saved ? 'pi-bookmark-fill' : 'pi-bookmark']" aria-hidden="true"></i>
                        {{ saved ? 'Saved for later' : 'Save for later' }}
                    </button>
                </div>
                <p :class="['actions__feedback', { 'is-error': feedbackError }]" aria-live="polite">{{ feedback }}</p>
                <p class="muted note">Saving keeps this food in Explore for you. It does not add anything to your Food Log. Add to Food Log lets you check the date, amount and nutrition before anything is saved.</p>
            </section>
        </article>
    </ScreenLayout>
</template>

<style scoped>
.back-link {
    display: inline-flex;
    align-items: center;
    gap: 0.375rem;
    margin-bottom: 1rem;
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
    gap: 1rem;
    max-width: 52rem;
}

.sample-note {
    margin: 0;
}

.detail__head h1 {
    margin: 0;
    overflow-wrap: anywhere;
}

.detail__original,
.detail__brand {
    margin: 0.25rem 0 0;
    color: var(--rp-text);
}

.detail__brand {
    color: var(--rp-muted);
    font-size: 0.9375rem;
}

.block {
    display: grid;
    justify-items: start;
    gap: 0.625rem;
    min-width: 0;
    padding: 1.125rem 1.25rem;
}

.block > * {
    max-width: 100%;
}

.block h2 {
    margin: 0;
    font-size: 1.0625rem;
}

.block p {
    margin: 0;
}

.pairs {
    display: grid;
    gap: 0.5rem;
    width: 100%;
    margin: 0;
}

.pairs div {
    display: grid;
    grid-template-columns: minmax(8rem, 12rem) minmax(0, 1fr);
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

.key-facts {
    display: flex;
    flex-wrap: wrap;
    gap: 0.5rem 1.5rem;
}

.key-facts p {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    gap: 0.375rem;
}

.key-facts__label {
    color: var(--rp-text);
    font-weight: 600;
}

.key-facts__value {
    color: var(--rp-ink);
    font-size: 1.375rem;
    font-weight: 700;
}

.per {
    color: var(--rp-muted);
    font-size: 0.875rem;
}

.facts-table {
    width: 100%;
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

.note {
    font-size: 0.9375rem;
}

.note__label {
    font-weight: 600;
}

.save-toggle.is-saved {
    border-color: var(--rp-lavender);
    background: var(--rp-lavender-soft);
}

.actions__buttons {
    display: flex;
    flex-wrap: wrap;
    gap: 0.75rem;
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

@media (max-width: 480px) {
    .block {
        padding: 1rem;
    }

    .facts-table th,
    .facts-table td {
        padding: 0.5rem 0.25rem;
        font-size: 0.9375rem;
    }

    .pairs div {
        grid-template-columns: minmax(0, 1fr);
        gap: 0.125rem;
    }
}
</style>
