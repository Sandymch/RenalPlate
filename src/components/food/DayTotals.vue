<script setup>
import NutrientCard from './NutrientCard.vue'
import { energyText, proteinText, formatKcal, formatGrams } from '../../utils/format.js'

/**
 * Daily Energy and Protein overview, the main visual feature of the Food Log (DH-FL-002 §4).
 * Energy uses the mint accent, protein the lavender accent. Each nutrient keeps its own
 * completeness (D-060). Only Energy and Protein are shown (P1 metrics are not in scope).
 * Protein comes first, as on Home (DH-HOME-002 B); display order only.
 */
defineProps({
    totals: { type: Object, required: true }, // dayTotals() result
    plan: { type: Object, default: null }, // current GoalPlan v2 or null
})
</script>

<template>
    <section class="overview" aria-labelledby="overview-title">
        <h2 id="overview-title" class="sr-only">Day overview</h2>
        <NutrientCard label="Protein" unit="g" accent="lavender" icon="pi-chart-pie"
            :total="totals.proteinG" :item-count="totals.itemCount"
            :goal="plan?.protein ?? null" :goal-text="proteinText(plan?.protein)" :has-plan="Boolean(plan)"
            :format="formatGrams" :plan="plan" nutrient="protein" />
        <NutrientCard label="Energy" unit="kcal" accent="mint" icon="pi-bolt"
            :total="totals.energyKcal" :item-count="totals.itemCount"
            :goal="plan?.energy ?? null" :goal-text="energyText(plan?.energy)" :has-plan="Boolean(plan)"
            :format="formatKcal" :plan="plan" nutrient="energy" />
    </section>
</template>

<style scoped>
.overview {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 1rem;
}

@media (max-width: 640px) {
    .overview {
        grid-template-columns: minmax(0, 1fr);
    }
}
</style>
