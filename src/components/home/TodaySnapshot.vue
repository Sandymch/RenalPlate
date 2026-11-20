<script setup>
import { computed } from 'vue'
import GlassCard from '../ui/GlassCard.vue'
import { formatGrams, formatKcal, formatShortDate, plural } from '../../utils/format.js'

/**
 * Home: what has been recorded today (DH-HOME-002 E). Uses the Food Log's own dayTotals()
 * result, so the numbers always match the day view. Protein first, equal weight. Recorded
 * values only: no goal comparison, no bar, no notice (§1.4). Missing is never 0; each nutrient
 * keeps its own Partial state (D-060).
 */
const props = defineProps({
    date: { type: String, required: true },
    totals: { type: Object, required: true }, // dayTotals() result
    hasDemo: { type: Boolean, default: false }, // a demo value contributes to a shown total
})

const rows = computed(() => [
    { key: 'protein', label: 'Protein recorded', unit: 'g', what: 'protein', total: props.totals.proteinG, format: formatGrams },
    { key: 'energy', label: 'Energy recorded', unit: 'kcal', what: 'energy', total: props.totals.energyKcal, format: formatKcal },
].map((r) => ({
    ...r,
    state: r.total.knownItems === 0 ? 'unknown' : r.total.missingItems > 0 ? 'partial' : 'complete',
})))
const dayLink = computed(() => ({ path: '/meal-records', query: { date: props.date } }))
</script>

<template>
    <GlassCard class="snapshot" icon="pi-sun" title="Recorded today" :subtitle="formatShortDate(date)">
        <p v-if="!totals.itemCount" class="snapshot__empty">No food recorded today.</p>

        <template v-else>
            <dl class="snapshot__values">
                <div v-for="r in rows" :key="r.key" :class="['snapshot__value', `snapshot__value--${r.key}`]">
                    <dt>
                        {{ r.label }}
                        <span v-if="r.state === 'partial'" class="badge-partial">Partial</span>
                    </dt>
                    <dd v-if="r.state === 'unknown'" class="snapshot__number snapshot__number--empty">Not provided</dd>
                    <dd v-else class="snapshot__number tabular">{{ r.format(r.total.sum) }} <small>{{ r.unit }}</small></dd>
                    <dd v-if="r.state === 'partial'" class="snapshot__note">
                        {{ plural(r.total.missingItems, 'item') }} without {{ r.what }}
                    </dd>
                </div>
            </dl>
            <p class="snapshot__hint">Only what you've logged today.</p>
            <p v-if="hasDemo"><span class="tag tag--demo">Includes demo estimates</span></p>
        </template>

        <RouterLink class="snapshot__link" :to="dayLink">
            See today in Food Log
            <i class="pi pi-arrow-right" aria-hidden="true"></i>
        </RouterLink>
    </GlassCard>
</template>

<style scoped>
.snapshot :deep(.glass-card__body) {
    display: grid;
    gap: 0.75rem;
    margin-top: 1rem;
}

.snapshot p {
    margin: 0;
}

.snapshot__empty {
    color: var(--rp-ink);
    font-weight: 600;
}

.snapshot__values {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 0.75rem;
    margin: 0;
}

.snapshot__value {
    display: grid;
    align-content: start;
    gap: 0.25rem;
    padding: 0.75rem 0.875rem;
    border-radius: 14px;
}

.snapshot__value--protein {
    background: rgb(233 225 250 / 45%);
}

.snapshot__value--energy {
    background: rgb(221 239 234 / 55%);
}

.snapshot__value dt {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.25rem 0.5rem;
    color: var(--rp-text);
    font-size: 0.8125rem;
    font-weight: 600;
}

.snapshot__value dd {
    margin: 0;
}

.snapshot__number {
    color: var(--rp-ink);
    font-family: var(--font-display);
    font-size: 1.625rem;
    font-weight: 650;
    line-height: 1.2;
}

.snapshot__number small {
    font-size: 0.875rem;
    font-weight: 600;
}

.snapshot__number--empty {
    color: var(--rp-muted);
    font-size: 1.125rem;
}

.snapshot__note,
.snapshot__hint {
    color: var(--rp-muted);
    font-size: 0.8125rem;
}

.badge-partial {
    padding: 0.0625rem 0.5rem;
    border-radius: 999px;
    color: var(--unknown-ink);
    background: var(--unknown-bg);
    font-size: 0.75rem;
    font-weight: 650;
}

.snapshot__link {
    display: inline-flex;
    align-items: center;
    gap: 0.375rem;
    justify-self: start;
    min-height: 44px;
    color: var(--rp-lavender-strong);
    font-weight: 650;
}

.snapshot__link .pi {
    font-size: 0.75rem;
}

@media (max-width: 340px) {
    .snapshot__values {
        grid-template-columns: minmax(0, 1fr);
    }
}
</style>
