<script setup>
import { computed } from 'vue'
import GlassCard from '../ui/GlassCard.vue'
import { goalSourceInfo, goalNutrientText } from '../../utils/goalDisplay.js'

/**
 * Home: the active Goal Plan (DH-HOME-002 §1.2). Same source and date rules as the Food Log
 * goal card (utils/goalDisplay.js). Goal values only: no comparison with today (§1.4). A
 * nutrient without a goal shows its reason; nothing is filled in.
 */
const props = defineProps({
    plan: { type: Object, default: null }, // active GoalPlan v2 or null
})
const info = computed(() => goalSourceInfo(props.plan))
// a calculated plan is a reference, named as such (DH-SPEC-001 §5.1); other sources are goals
const calculated = computed(() => props.plan?.sourceType === 'calculated')
const rows = computed(() => [
    { key: 'protein', label: calculated.value ? 'Protein reference target' : 'Protein goal', ...goalNutrientText(props.plan, 'protein') },
    { key: 'energy', label: calculated.value ? 'Energy reference range' : 'Energy goal', ...goalNutrientText(props.plan, 'energy') },
])
</script>

<template>
    <GlassCard class="goals" icon="pi-bullseye" title="Your current goals">
        <template v-if="info">
            <dl class="goals__values">
                <div v-for="r in rows" :key="r.key" class="goals__value">
                    <dt>{{ r.label }}</dt>
                    <dd v-if="r.value" class="goals__number tabular">{{ r.value }} <small>{{ r.unit }} / day</small></dd>
                    <dd v-else class="goals__missing">{{ r.missing }}</dd>
                </div>
            </dl>
            <div class="goals__source">
                <p class="goals__title">{{ info.title }}</p>
                <p v-if="info.note" class="goals__note">{{ info.note }}</p>
                <dl v-if="info.dates.length" class="goals__dates">
                    <div v-for="d in info.dates" :key="d.label">
                        <dt>{{ d.label }}</dt>
                        <dd class="tabular">{{ d.value }}</dd>
                    </div>
                </dl>
            </div>
            <RouterLink class="goals__link" to="/nutrition-goals">
                View goals
                <i class="pi pi-arrow-right" aria-hidden="true"></i>
            </RouterLink>
        </template>

        <template v-else>
            <p class="goals__empty">No active nutrition goals yet.</p>
            <p class="goals__note">You can still log food without a goal.</p>
            <RouterLink class="goals__link" to="/nutrition-goals">
                Set a goal
                <i class="pi pi-arrow-right" aria-hidden="true"></i>
            </RouterLink>
        </template>
    </GlassCard>
</template>

<style scoped>
.goals :deep(.glass-card__body) {
    display: grid;
    gap: 0.75rem;
    margin-top: 0.75rem;
}

.goals p {
    margin: 0;
}

.goals__values {
    display: grid;
    gap: 0.5rem;
    margin: 0;
}

.goals__value {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    justify-content: space-between;
    gap: 0.125rem 1rem;
}

.goals__value dt {
    color: var(--rp-text);
    font-weight: 600;
}

.goals__value dd {
    margin: 0;
}

.goals__number {
    color: var(--rp-ink);
    font-size: 1.125rem;
    font-weight: 700;
}

.goals__number small {
    color: var(--rp-muted);
    font-size: 0.8125rem;
    font-weight: 600;
}

.goals__missing {
    color: var(--rp-muted);
    font-style: italic;
}

.goals__source {
    display: grid;
    gap: 0.25rem;
    padding-top: 0.75rem;
    border-top: 1px solid var(--rp-border);
}

.goals__title,
.goals__empty {
    color: var(--rp-ink);
    font-weight: 650;
}

.goals__note {
    color: var(--rp-muted);
    font-size: 0.875rem;
}

.goals__dates {
    display: grid;
    gap: 0.125rem;
    margin: 0;
    font-size: 0.875rem;
}

.goals__dates div {
    display: flex;
    flex-wrap: wrap;
    gap: 0 0.375rem;
}

.goals__dates dt {
    color: var(--rp-muted);
}

.goals__dates dd {
    margin: 0;
    color: var(--rp-text);
}

.goals__link {
    display: inline-flex;
    align-items: center;
    gap: 0.375rem;
    justify-self: start;
    min-height: 44px;
    color: var(--rp-lavender-strong);
    font-weight: 650;
}

.goals__link .pi {
    font-size: 0.75rem;
}
</style>
