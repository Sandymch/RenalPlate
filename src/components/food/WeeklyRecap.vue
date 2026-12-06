<script setup>
import { computed, useId } from 'vue'

/**
 * Weekly Recap (DH-FH-003 R-1 to R-4). Three neutral counts of logging activity for one
 * calendar week: days with records, food records, records with a missing value. No totals,
 * averages, streaks or scores, and no warning colours for ordinary missing information.
 * The counts come from every saved record in the week, never from the searched rows.
 */
const props = defineProps({
    recap: { type: Object, required: true }, // from weeklyRecap()
})
const emit = defineEmits(['review'])

const headingId = useId()
const thisWeek = computed(() => props.recap.key === 'this-week')
const heading = computed(() => (thisWeek.value ? 'This week’s recap' : 'Last week’s recap'))
const daysLabel = computed(() => (thisWeek.value ? 'Days logged so far' : 'Days with records'))
const missingText = computed(() => {
    const n = props.recap.recordsWithMissing
    return n === 1
        ? '1 food record is missing Energy or Protein information. You can review it whenever you’re ready.'
        : `${n} food records are missing Energy or Protein information. You can review them whenever you’re ready.`
})
</script>

<template>
    <section class="recap" :aria-labelledby="headingId">
        <h3 :id="headingId" class="recap__title">
            <i class="pi pi-calendar" aria-hidden="true"></i>
            {{ heading }}
        </h3>

        <p v-if="!recap.records" class="recap__text">No food records for this period yet.</p>

        <template v-else>
            <dl class="recap__metrics">
                <div class="recap__metric">
                    <dt>{{ daysLabel }}</dt>
                    <dd class="tabular">
                        <span aria-hidden="true">{{ recap.daysWithRecords }} / {{ recap.dayCount }}</span>
                        <span class="sr-only">{{ recap.daysWithRecords }} of {{ recap.dayCount }} days</span>
                    </dd>
                </div>
                <div class="recap__metric">
                    <dt>Food records</dt>
                    <dd class="tabular">{{ recap.records }}</dd>
                </div>
                <div class="recap__metric">
                    <dt>Records with missing values</dt>
                    <dd class="tabular">{{ recap.recordsWithMissing }}</dd>
                </div>
            </dl>

            <div class="recap__footer">
                <p class="recap__text">
                    {{ recap.recordsWithMissing ? missingText : 'All recorded foods have Energy and Protein values.' }}
                </p>
                <button v-if="recap.recordsWithMissing" class="secondary recap__review" type="button" @click="emit('review')">
                    Review records
                </button>
            </div>
        </template>
    </section>
</template>

<style scoped>
.recap {
    display: grid;
    gap: 0.75rem;
    padding: 1rem 1.125rem;
    border: 1px solid rgb(255 255 255 / 85%);
    border-radius: 18px;
    background: rgb(255 255 255 / 62%);
}

.recap__title {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    margin: 0;
    color: var(--rp-ink);
    font-size: 1rem;
}

.recap__title .pi {
    color: var(--rp-lavender-strong);
    font-size: 0.875rem;
}

.recap__metrics {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(9rem, 100%), 1fr));
    gap: 0.625rem;
    margin: 0;
}

.recap__metric {
    display: grid;
    align-content: start;
    gap: 0.25rem;
    padding: 0.75rem 0.875rem;
    border-radius: 14px;
    background: rgb(233 225 250 / 38%);
}

.recap__metric dt {
    color: var(--rp-text);
    font-size: 0.8125rem;
    font-weight: 600;
}

.recap__metric dd {
    margin: 0;
    color: var(--rp-ink);
    font-family: var(--font-display);
    font-size: 1.5rem;
    font-weight: 650;
    line-height: 1.2;
}

.recap__footer {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 0.5rem 1rem;
}

.recap__text {
    flex: 1 1 18rem;
    margin: 0;
    color: var(--rp-text);
    font-size: 0.9375rem;
}

.recap__review {
    min-height: 44px;
    padding: 0.5rem 1rem;
}
</style>
