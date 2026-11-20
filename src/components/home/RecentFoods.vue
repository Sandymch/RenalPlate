<script setup>
import GlassCard from '../ui/GlassCard.vue'
import { formatShortDate } from '../../utils/format.js'

/**
 * Home: recently logged foods (DH-HOME-002 D). Individual foods from recentFoods(), up to three
 * (two on narrow screens). Each opens its day in Food Log and brings the record into view
 * (?focus=). No "Log again" until Quick Re-log exists (§1.1).
 */
defineProps({
    foods: { type: Array, required: true }, // [{ record, item }] from recentFoods()
})
const link = (record) => ({ path: '/meal-records', query: { date: record.date, focus: record.id } })
</script>

<template>
    <GlassCard class="recent" icon="pi-history" title="Recently logged">
        <p v-if="!foods.length" class="recent__empty">Foods you log will appear here.</p>

        <template v-else>
            <ul class="recent__list">
                <li v-for="{ record, item } in foods" :key="`${record.id}-${item.id}`">
                    <RouterLink class="recent__item" :to="link(record)"
                        :aria-label="`${item.name}, ${item.quantity} ${item.unit}, ${formatShortDate(record.date)}. Open this day in Food Log`">
                        <span class="recent__name">{{ item.name }}</span>
                        <span class="recent__meta">{{ item.quantity }} {{ item.unit }} · {{ formatShortDate(record.date) }}</span>
                        <i class="pi pi-chevron-right recent__chevron" aria-hidden="true"></i>
                    </RouterLink>
                </li>
            </ul>
            <RouterLink class="recent__link" :to="{ path: '/meal-records', query: { view: 'history' } }">
                View food history
                <i class="pi pi-arrow-right" aria-hidden="true"></i>
            </RouterLink>
        </template>
    </GlassCard>
</template>

<style scoped>
.recent :deep(.glass-card__body) {
    display: grid;
    gap: 0.5rem;
    margin-top: 0.75rem;
}

.recent__empty {
    margin: 0;
    color: var(--rp-text);
}

.recent__list {
    margin: 0;
    padding: 0;
    list-style: none;
}

.recent__list li + li {
    border-top: 1px solid var(--rp-border);
}

.recent__item {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    grid-template-areas:
        "name chevron"
        "meta chevron";
    align-items: center;
    column-gap: 0.75rem;
    min-height: 56px;
    padding: 0.5rem 0.25rem;
    border-radius: 10px;
    color: inherit;
    text-decoration: none;
}

.recent__item:hover {
    background: rgb(255 255 255 / 60%);
}

.recent__name {
    grid-area: name;
    color: var(--rp-ink);
    font-weight: 650;
    overflow-wrap: anywhere;
}

.recent__meta {
    grid-area: meta;
    color: var(--rp-muted);
    font-size: 0.875rem;
}

.recent__chevron {
    grid-area: chevron;
    color: var(--rp-muted);
    font-size: 0.75rem;
}

.recent__link {
    display: inline-flex;
    align-items: center;
    gap: 0.375rem;
    justify-self: start;
    min-height: 44px;
    color: var(--rp-lavender-strong);
    font-weight: 650;
}

.recent__link .pi {
    font-size: 0.75rem;
}

/* two foods on narrow screens (DH-HOME-002 D) */
@media (max-width: 640px) {
    .recent__list li:nth-child(n + 3) {
        display: none;
    }
}
</style>
