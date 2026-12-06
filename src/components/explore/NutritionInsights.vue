<script setup>
/**
 * Compact factual tags under the Protein and Energy tiles (UX-REC-TAGS-001 §3.1; D-140).
 * Declared allergens are their own always-visible row; up to three nutrient tags follow in a fixed
 * order, with "More nutrition details" opening the full table. Neutral styling only: no risk
 * colours, warning icons or condition icons, and every tag is readable as text.
 */
import { computed } from 'vue'
import { nutritionTags, allergenDeclaration, allergenText } from '../../utils/nutritionInsights.js'

const props = defineProps({
    item: { type: Object, required: true },
})
const emit = defineEmits(['more'])
const allergens = computed(() => allergenDeclaration(props.item))
const nutrients = computed(() => nutritionTags(props.item))
</script>

<template>
    <div class="insights">
        <p class="insights__row">
            <template v-if="allergens.state === 'listed'">
                <span class="sr-only">{{ allergenText(allergens) }}</span>
                <span class="insights__label" aria-hidden="true">Contains</span>
                <span class="chips" aria-hidden="true">
                    <span v-for="a in allergens.labels" :key="a" class="chip chip--allergen">{{ a }}</span>
                </span>
            </template>
            <template v-else>
                <span class="insights__label">Allergens</span>
                <span class="insights__none">{{ allergenText(allergens) }}</span>
            </template>
        </p>
        <div class="insights__row">
            <span id="insights-nutrients-label" class="insights__label">Per serving</span>
            <ul v-if="nutrients.tags.length" class="chips" aria-labelledby="insights-nutrients-label">
                <li v-for="t in nutrients.tags" :key="t.key" class="chip">
                    <span aria-hidden="true">{{ t.text }}</span>
                    <span class="sr-only">{{ t.label }}</span>
                </li>
            </ul>
            <span v-else class="insights__none">No other nutrients listed</span>
            <button type="button" class="link-button insights__more" @click="emit('more')">
                More nutrition details<span v-if="nutrients.moreCount" class="insights__count"> ({{ nutrients.moreCount }} more)</span>
            </button>
        </div>
    </div>
</template>

<style scoped>
.insights {
    display: grid;
    gap: 0.5rem;
}

.insights__row {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.375rem 0.5rem;
    margin: 0;
}

.insights__label {
    min-width: 5.5rem;
    color: var(--rp-muted);
    font-size: 0.8125rem;
    font-weight: 650;
}

.chips {
    display: flex;
    flex-wrap: wrap;
    gap: 0.375rem;
    margin: 0;
    padding: 0;
    list-style: none;
}

.chip {
    display: inline-flex;
    align-items: center;
    min-height: 1.75rem;
    padding: 0.125rem 0.625rem;
    border: 1px solid rgb(128 103 178 / 22%);
    border-radius: 999px;
    color: var(--rp-ink);
    background: rgb(233 225 250 / 45%);
    font-size: 0.875rem;
    overflow-wrap: anywhere;
}

.chip--allergen {
    border-color: rgb(84 150 130 / 28%);
    background: rgb(221 239 234 / 70%);
}

.insights__none {
    color: var(--rp-muted);
    font-size: 0.875rem;
    font-style: italic;
}

.insights__more {
    padding: 0.25rem 0;
    font-size: 0.875rem;
}

.insights__count {
    color: var(--rp-muted);
    font-weight: 500;
}
</style>
