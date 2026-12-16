<script setup>
/**
 * Text-only Explore Food card (DH-REC-001 §6). Title, type and serving, protein and energy per
 * serving, and the way to the details. No images, risk badges, rankings or "recommended" labels.
 */
import { computed } from 'vue'
import { formatGrams, formatKcal } from '../../utils/format.js'
import { typeLabel } from '../../utils/exploreFilters.js'
import { isSample } from '../../services/explore/catalog.js'
import { allergenDeclaration, allergenText } from '../../utils/nutritionInsights.js'

const props = defineProps({
    item: { type: Object, required: true },
    query: { type: Object, default: () => ({}) },
    saved: { type: Boolean, default: false },
    saveDisabled: Boolean,
    saving: Boolean,
})
defineEmits(['toggle-save'])
const titleId = computed(() => `explore-card-${props.item.id}`)
// declared allergens only (D-140): facts from the record, never matched with the user's allergies
const allergens = computed(() => allergenText(allergenDeclaration(props.item)))
</script>

<template>
    <article class="food-card glass" :aria-labelledby="titleId">
        <div class="food-card__head">
            <h3 :id="titleId" class="food-card__title">{{ item.title }}</h3>
            <span v-if="isSample(item)" class="tag tag--demo">Sample</span>
        </div>
        <p v-if="item.originalName" class="food-card__original" lang="zh-Hant">{{ item.originalName }}</p>
        <p class="food-card__meta">{{ typeLabel(item.type) }} · {{ item.servingDescription }}</p>
        <dl class="food-card__facts">
            <div>
                <dt>Protein</dt>
                <dd class="tabular">{{ formatGrams(item.proteinG) }} g <span class="per">/ serving</span></dd>
            </div>
            <div>
                <dt>Energy</dt>
                <dd class="tabular">{{ formatKcal(item.energyKcal) }} kcal <span class="per">/ serving</span></dd>
            </div>
        </dl>
        <p class="food-card__allergens" :class="{ 'is-unknown': !allergens.startsWith('Contains') }">
            <span class="food-card__allergens-label">Allergens:</span> {{ allergens }}
        </p>
        <div class="food-card__actions">
            <RouterLink class="secondary" :to="{ path: `/explore/${item.id}`, query }" :aria-describedby="titleId">
                View details
                <i class="pi pi-angle-right" aria-hidden="true"></i>
            </RouterLink>
            <!-- one accessible name; the state is aria-pressed (REC-C) -->
            <button type="button" :class="['secondary', 'save-toggle', { 'is-saved': saved }]" :aria-label="`Save ${item.title}`"
                :disabled="saveDisabled" :aria-busy="saving" :aria-pressed="saved ? 'true' : 'false'" @click="$emit('toggle-save')">
                <i :class="['pi', saved ? 'pi-bookmark-fill' : 'pi-bookmark']" aria-hidden="true"></i>
                {{ saving ? (saved ? 'Removing…' : 'Saving…') : saved ? 'Saved' : 'Save' }}
            </button>
        </div>
    </article>
</template>

<style scoped>
.food-card {
    display: grid;
    align-content: start;
    gap: 0.5rem;
    min-width: 0;
    padding: 1.125rem 1.25rem;
}

.food-card__head {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    justify-content: space-between;
    gap: 0.25rem 0.75rem;
}

.food-card__title {
    flex: 1 1 10rem;
    min-width: 0;
    margin: 0;
    color: var(--rp-ink);
    font-size: 1.0625rem;
    overflow-wrap: anywhere;
}

.food-card__original,
.food-card__meta {
    margin: 0;
    color: var(--rp-muted);
    font-size: 0.875rem;
}

.food-card__original {
    color: var(--rp-text);
}

.food-card__facts {
    display: grid;
    gap: 0.25rem;
    margin: 0.25rem 0 0;
    padding: 0.625rem 0.75rem;
    border-radius: 12px;
    background: rgb(221 239 234 / 55%);
}

.food-card__facts div {
    display: flex;
    flex-wrap: wrap;
    justify-content: space-between;
    gap: 0 0.75rem;
}

.food-card__facts dt {
    color: var(--rp-text);
    font-weight: 600;
}

.food-card__facts dd {
    margin: 0;
    color: var(--rp-ink);
    font-weight: 650;
}

.per {
    color: var(--rp-muted);
    font-weight: 500;
}

.food-card__allergens {
    margin: 0;
    color: var(--rp-text);
    font-size: 0.875rem;
}

.food-card__allergens-label {
    color: var(--rp-muted);
    font-weight: 650;
}

.food-card__allergens.is-unknown {
    color: var(--rp-muted);
    font-style: italic;
}

.food-card__actions {
    display: grid;
    gap: 0.5rem;
    margin-top: 0.25rem;
}

.save-toggle.is-saved {
    border-color: var(--rp-lavender);
    background: var(--rp-lavender-soft);
}
</style>
