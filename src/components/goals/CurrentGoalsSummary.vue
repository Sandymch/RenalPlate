<script setup>
import { computed } from 'vue'
import { energyText, proteinText, formatExchanges, nutrientStatusText, formatDate, formatDateTime } from '../../utils/format.js'

const props = defineProps({
    plan: { type: Object, default: null }, // GoalPlan v2 or null
    referenceProtein: { type: Object, default: null }, // calculator protein result, for D-044
})

// D-044: care team gave no protein → show the workbook reference as information only
const referenceProteinHint = computed(() => {
    const plan = props.plan
    if (plan?.sourceType !== 'care_team' || plan.protein?.kind !== 'none') return null
    const text = proteinText(props.referenceProtein)
    return text ? `Reference estimate: about ${text} g/day. Reference only, ask your care team.` : null
})

// G1, G2 (D-129, checklist §5): a calculated goal without protein; not an error, not 0
const G12_PROTEIN_NOTE = 'This tool does not set an additional protein restriction for CKD G1 or G2. Follow your care team’s advice if provided.'
const proteinNotSetByTool = computed(() => props.plan?.sourceType === 'calculated' && props.plan.protein?.kind === 'none')

const energy = computed(() => energyText(props.plan?.energy))
const protein = computed(() => proteinText(props.plan?.protein))
const proteinExchanges = computed(() =>
    props.plan?.protein?.kind === 'value' ? formatExchanges(props.plan.protein.value) : null)

const note = computed(() => {
    const plan = props.plan
    if (!plan) return 'Set your goals to see your daily targets here.'
    if (plan.sourceType === 'care_team' && plan.sourceRef?.recommendedOn) {
        return `Care team recommendation from ${formatDate(plan.sourceRef.recommendedOn)}`
    }
    return `Set on ${formatDateTime(plan.effectiveAt)}`
})
</script>

<template>
    <section class="summary glass glass--summary" aria-labelledby="current-goals-title">
        <div class="summary__intro">
            <span class="icon-tile icon-tile--large" aria-hidden="true">
                <i class="pi pi-bullseye"></i>
            </span>
            <div>
                <h2 id="current-goals-title">Current goals</h2>
                <p class="summary__lead">Your active daily nutrition targets.</p>
            </div>
        </div>

        <dl class="summary__metrics">
            <div class="metric">
                <dt class="metric__label">
                    <i class="pi pi-bolt" aria-hidden="true"></i>
                    Energy
                </dt>
                <dd class="metric__value tabular">
                    <template v-if="energy">{{ energy }}<span class="metric__unit"> kcal/day</span></template>
                    <template v-else>Not set</template>
                </dd>
                <dd class="metric__source">
                    <span v-if="plan">{{ nutrientStatusText(plan, 'energy') }}</span>
                    <span v-else><span aria-hidden="true">–</span><span class="sr-only">No source</span></span>
                </dd>
            </div>

            <div class="metric">
                <dt class="metric__label">
                    <i class="pi pi-box" aria-hidden="true"></i>
                    Protein
                </dt>
                <dd class="metric__value tabular">
                    <template v-if="protein">{{ protein }}<span class="metric__unit"> g/day</span></template>
                    <template v-else-if="proteinNotSetByTool">Not set by this tool</template>
                    <template v-else>Not set</template>
                </dd>
                <dd v-if="proteinNotSetByTool" class="metric__hint">{{ G12_PROTEIN_NOTE }}</dd>
                <dd v-if="proteinExchanges" class="metric__hint">About {{ proteinExchanges }} exchanges (7 g each)</dd>
                <dd v-if="referenceProteinHint" class="metric__hint">{{ referenceProteinHint }}</dd>
                <dd class="metric__source">
                    <span v-if="plan">{{ nutrientStatusText(plan, 'protein') }}</span>
                    <span v-else><span aria-hidden="true">–</span><span class="sr-only">No source</span></span>
                </dd>
            </div>
        </dl>

        <p class="summary__note">
            <i class="pi pi-info-circle" aria-hidden="true"></i>
            <span>{{ note }}</span>
        </p>
    </section>
</template>

<style scoped>
.summary {
    position: relative;
    display: grid;
    grid-template-columns: minmax(0, 1.2fr) minmax(0, 1.4fr) minmax(0, 1fr);
    align-items: center;
    gap: 1.5rem;
    overflow: hidden;
    padding: clamp(1.25rem, 2.6vw, 1.75rem) clamp(1.25rem, 2.6vw, 2rem);
    border-radius: 28px;
    background-image:
        linear-gradient(115deg, rgb(255 255 255 / 0%) 55%, rgb(233 225 250 / 55%) 80%, rgb(255 255 255 / 40%) 100%);
}

.summary__intro {
    display: flex;
    align-items: center;
    gap: 1rem;
}

.icon-tile--large {
    width: 60px;
    height: 60px;
    border-radius: 18px;
}

.icon-tile--large .pi {
    font-size: 1.5rem;
}

h2 {
    margin: 0;
    font-size: clamp(1.25rem, 1.1rem + 0.5vw, 1.5rem);
    font-weight: 700;
}

.summary__lead {
    margin: 0.125rem 0 0;
    color: var(--rp-muted);
    font-size: 0.875rem;
}

.summary__metrics {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    margin: 0;
}

.metric {
    display: grid;
    gap: 0.25rem;
    padding-inline: 1.5rem;
    border-left: 1px solid rgb(128 103 178 / 18%);
}

.metric__label {
    display: flex;
    align-items: center;
    gap: 0.375rem;
    color: var(--rp-ink);
    font-size: 0.875rem;
    font-weight: 650;
}

.metric__label .pi {
    color: var(--rp-lavender-strong);
    font-size: 0.875rem;
}

.metric__value {
    margin: 0;
    color: var(--rp-ink);
    font-family: var(--font-display);
    font-size: clamp(1.5rem, 1.2rem + 1vw, 2rem);
    font-weight: 700;
    line-height: 1.15;
}

.metric__unit {
    color: var(--rp-muted);
    font-family: var(--font-body);
    font-size: 0.9375rem;
    font-weight: 500;
}

.metric__source {
    margin: 0.25rem 0 0;
}

.metric__hint {
    margin: 0;
    color: var(--rp-muted);
    font-size: 0.8125rem;
}

.metric__source > span {
    display: inline-block;
    min-width: 2.75rem;
    padding: 0.125rem 0.75rem;
    border-radius: 999px;
    color: var(--rp-lavender-strong);
    background: var(--rp-lavender-soft);
    font-size: 0.8125rem;
    font-weight: 650;
    text-align: center;
    white-space: nowrap;
}

.summary__note {
    display: flex;
    align-items: center;
    gap: 0.625rem;
    margin: 0;
    padding: 0.75rem 1rem;
    border: 1px solid rgb(255 255 255 / 85%);
    border-radius: 16px;
    color: var(--rp-text);
    background: rgb(255 255 255 / 70%);
    font-size: 0.875rem;
}

.summary__note .pi {
    color: var(--rp-muted);
}

@media (max-width: 1023px) {
    .summary {
        grid-template-columns: 1fr;
        gap: 1.25rem;
    }

    .metric:first-child {
        padding-left: 0;
        border-left: 0;
    }
}

@media (max-width: 520px) {
    .metric {
        padding-inline: 0.875rem;
    }

    .metric__source > span {
        padding-inline: 0.5rem;
        font-size: 0.75rem;
    }
}
</style>
