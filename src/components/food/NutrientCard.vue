<script setup>
import { computed } from 'vue'
import { goalDifference } from '../../services/foodTotals.js'
import { plural } from '../../utils/format.js'
import { goalTarget, referenceComparison } from '../../utils/goalDisplay.js'

/**
 * Daily tracking card for one nutrient (DH-FL-002 §4, D-056, D-060, D-068).
 *
 * The indicator is a position marker on a neutral track, not a bar that fills up: the goal
 * is a soft band (range) or a tick (single value), and the dot shows where the recorded
 * intake sits. No percentages, no red or green, no "left to eat" wording. It repeats what
 * the text already says, so it is hidden from screen readers.
 *
 * States: no records (no number shown, never 0) · complete · partial · nothing known for
 * this nutrient · no goal · goal (value or range, ranges are kept as ranges).
 * DH-FL-003: the indicator appears only when there is recorded intake to place on it.
 * D-077 (option B): a labelled scale. The goal (tick, or band for a range) and the intake (dot)
 * carry their numbers and 0 marks the start, so no legend is needed. The track has a visible
 * thickness but is never filled from 0. At the goal the dot becomes a ring so the goal stays
 * visible. Partial data is shown by the badge and the text, not by the dot.
 * DH-SPEC-001 Q1, Q2: the goal line names what the target is (reference range, reference target,
 * selected goal). A calculated reference gets a neutral comparison sentence instead of the
 * above-goal chip; partial totals get no comparison. Care team and own goals keep D-083.
 */
const props = defineProps({
    label: { type: String, required: true }, // 'Energy'
    unit: { type: String, required: true }, // 'kcal'
    accent: { type: String, default: 'lavender' }, // 'mint' | 'lavender'
    icon: { type: String, default: 'pi-bolt' },
    total: { type: Object, required: true }, // sumNutrient() result
    itemCount: { type: Number, required: true },
    goal: { type: Object, default: null }, // GoalPlan nutrient: {kind:'value'|'range'|'none'|'pending', ...}
    goalText: { type: String, default: null }, // already formatted, e.g. '1557–1669'
    hasPlan: { type: Boolean, default: false },
    format: { type: Function, required: true },
    plan: { type: Object, default: null }, // current GoalPlan, for the target label and comparison
    nutrient: { type: String, required: true }, // 'energy' | 'protein'
})

const target = computed(() => goalTarget(props.plan, props.nutrient))

const state = computed(() => {
    if (props.itemCount === 0) return 'none'
    if (props.total.knownItems === 0) return 'unknown'
    return props.total.missingItems > 0 ? 'partial' : 'complete'
})

const hasIntake = computed(() => state.value === 'complete' || state.value === 'partial')

// under the big number: "Reference range: 1500–2100 kcal/day", "Selected goal: 1800 kcal/day"
const goalLine = computed(() => target.value.missing ?? `${target.value.label}: ${target.value.text}`)

// calculated reference only: below / within / above in neutral words, never with partial data
const comparison = computed(() => (hasIntake.value ? referenceComparison(props.plan, props.nutrient, props.total) : null))

// above-goal chip (D-083): same trigger and rounding as the Gentle Notice (D-078, D-079)
const above = computed(() => {
    if (!props.goalText || !hasIntake.value || target.value.calculated) return null
    const d = goalDifference(props.total, props.goal, props.unit === 'kcal' ? 'energyKcal' : 'proteinG')
    if (!d) return null
    const amount = `${props.format(d.amount)} ${props.unit}`
    const what = d.against === 'range_top' ? 'your goal range' : 'your goal'
    return d.partial ? `At least ${amount} above ${what}` : `${amount} above ${what}`
})

// labelled scale geometry: shown only with a valid goal AND recorded intake (DH-FL-003 §3).
// The scale ends a little past whichever is larger, the goal or the intake.
const marker = computed(() => {
    if (!props.goalText || !hasIntake.value) return null
    const g = props.goal
    const isRange = g.kind === 'range'
    const goalMax = isRange ? g.max : g.value
    const goalMin = isRange ? g.min : g.value
    const scale = Math.max(goalMax, props.total.sum) * 1.15 || 1
    const at = (n) => Math.min(100, (n / scale) * 100)
    const goalAt = isRange ? (at(goalMin) + at(goalMax)) / 2 : at(goalMax)
    const dotAt = at(props.total.sum)
    // keep labels inside the card: centre them, but anchor to an edge near either end
    const anchor = (pct) => (pct < 8 ? 'start' : pct > 92 ? 'end' : 'middle')
    return {
        band: isRange ? { left: `${at(goalMin).toFixed(2)}%`, width: `${(at(goalMax) - at(goalMin)).toFixed(2)}%` } : null,
        tick: isRange ? null : `${at(goalMax).toFixed(2)}%`,
        goalLabel: `${target.value.calculated ? 'Reference' : 'Goal'} ${isRange ? `${props.format(goalMin)}–${props.format(goalMax)}` : props.format(goalMax)}`,
        goalAt: `${goalAt.toFixed(2)}%`,
        goalAnchor: anchor(goalAt),
        dot: `${dotAt.toFixed(2)}%`,
        dotLabel: props.format(props.total.sum),
        dotAnchor: anchor(dotAt),
        // the dot sits on the goal tick: show it as a ring so the tick stays visible
        ring: !isRange && Math.abs(dotAt - at(goalMax)) < 2.5,
        // the "0" label would collide with an intake label near the start
        showZero: dotAt >= 12,
    }
})

const statusText = computed(() => {
    const what = props.label.toLowerCase()
    if (state.value === 'partial') {
        return `Partial: ${plural(props.total.missingItems, 'item')} without ${what}.`
    }
    if (state.value === 'unknown') return `No ${what} values recorded for these foods.`
    if (state.value === 'complete') {
        return props.total.knownItems === 1 ? `1 item has ${what} values.` : `All ${props.total.knownItems} items have ${what} values.`
    }
    return ''
})
</script>

<template>
    <article :class="['nutrient-card', `nutrient-card--${accent}`]" :aria-labelledby="`nutrient-${label}`">
        <header class="nutrient-card__head">
            <span class="nutrient-card__icon" aria-hidden="true"><i :class="['pi', icon]"></i></span>
            <h3 :id="`nutrient-${label}`" class="nutrient-card__label">{{ label }}</h3>
            <span v-if="state === 'partial'" class="badge badge--partial">Partial</span>
        </header>

        <p v-if="state === 'none'" class="nutrient-card__value nutrient-card__value--empty">No intake recorded</p>
        <p v-else-if="state === 'unknown'" class="nutrient-card__value nutrient-card__value--empty">Not provided</p>
        <p v-else class="nutrient-card__value tabular">
            {{ format(total.sum) }} <small>{{ unit }}</small>
        </p>

        <p class="nutrient-card__goal tabular">{{ goalLine }}</p>
        <p v-if="comparison" :class="['nutrient-card__compare', `is-${comparison.position}`]">
            {{ comparison.text }}
            <span v-if="comparison.support" class="nutrient-card__support">{{ comparison.support }}</span>
        </p>
        <p v-if="above" class="above-chip tabular">
            <i class="pi pi-info-circle" aria-hidden="true"></i>
            {{ above }}
        </p>

        <div v-if="marker" class="scale" aria-hidden="true">
            <span :class="['scale__label scale__label--goal', `is-${marker.goalAnchor}`]" :style="{ left: marker.goalAt }">{{ marker.goalLabel }}</span>
            <div class="scale__track">
                <span v-if="marker.band" class="scale__band" :style="{ left: marker.band.left, width: marker.band.width }"></span>
                <span v-else class="scale__tick" :style="{ left: marker.tick }"></span>
                <span :class="['scale__dot', { 'scale__dot--ring': marker.ring }]" :style="{ left: marker.dot }"></span>
            </div>
            <span v-if="marker.showZero" class="scale__label scale__label--zero">0</span>
            <span :class="['scale__label scale__label--value', `is-${marker.dotAnchor}`]" :style="{ left: marker.dot }">{{ marker.dotLabel }}</span>
        </div>

        <p v-if="statusText" :class="['nutrient-card__status', `is-${state}`]">
            <i :class="['pi', state === 'complete' ? 'pi-check-circle' : 'pi-info-circle']" aria-hidden="true"></i>
            {{ statusText }}
        </p>
    </article>
</template>

<style scoped>
.nutrient-card {
    --accent: var(--rp-lavender-strong);
    --accent-soft: var(--rp-lavender-soft);
    --accent-band: rgb(128 103 178 / 22%);

    display: grid;
    align-content: start;
    gap: 0.625rem;
    padding: clamp(1.125rem, 2.2vw, 1.5rem);
    border: 1px solid rgb(255 255 255 / 92%);
    border-radius: var(--glass-radius);
    background:
        linear-gradient(160deg, var(--accent-tint) 0%, rgb(255 255 255 / 0%) 55%),
        rgb(255 255 255 / 82%);
    box-shadow: 0 10px 28px rgb(52 45 92 / 9%);
}

.nutrient-card--lavender {
    --accent-tint: rgb(233 225 250 / 90%);
}

.nutrient-card--mint {
    --accent: #2f6b5f;
    --accent-soft: var(--rp-mint);
    --accent-band: rgb(47 107 95 / 20%);
    --accent-tint: rgb(221 239 234 / 95%);
}

.nutrient-card__compare {
    margin: 0;
    color: var(--rp-text);
    font-size: 0.875rem;
    line-height: 1.45;
}

.nutrient-card__support {
    display: block;
    margin-top: 0.25rem;
    color: var(--rp-muted);
    font-size: 0.8125rem;
}

.nutrient-card__head {
    display: flex;
    align-items: center;
    gap: 0.625rem;
}

.nutrient-card__icon {
    display: grid;
    width: 36px;
    height: 36px;
    place-items: center;
    border-radius: 12px;
    color: var(--accent);
    background: var(--accent-soft);
}

.nutrient-card__label {
    margin: 0;
    font-size: 1rem;
}

.badge {
    margin-inline-start: auto;
    padding: 0.125rem 0.625rem;
    border-radius: 999px;
    font-size: 0.75rem;
    font-weight: 650;
}

.badge--partial {
    color: var(--unknown-ink);
    background: var(--unknown-bg);
}

.nutrient-card__value {
    margin: 0;
    color: var(--rp-ink);
    font-family: var(--font-display);
    font-size: clamp(2.25rem, 1.8rem + 1.6vw, 2.875rem);
    font-weight: 650;
    line-height: 1.05;
    letter-spacing: -0.02em;
}

.nutrient-card__value small {
    color: var(--rp-muted);
    font-family: var(--font-body);
    font-size: 1rem;
    font-weight: 500;
    letter-spacing: 0;
}

.nutrient-card__value--empty {
    color: var(--rp-muted);
    font-size: 1.375rem;
    letter-spacing: 0;
}

.nutrient-card__goal {
    margin: 0;
    color: var(--rp-text);
    font-size: 0.9375rem;
}

.nutrient-card__goal strong {
    color: var(--rp-ink);
}

/* labelled scale (D-077): a thick neutral track, never filled from 0 */
.scale {
    position: relative;
    height: 56px;
    margin: 0.125rem 0;
}

.scale__track {
    position: absolute;
    top: 22px;
    right: 0;
    left: 0;
    height: 10px;
    border-radius: 999px;
    background: rgb(52 75 82 / 10%);
    box-shadow: inset 0 1px 2px rgb(52 75 82 / 10%);
}

.scale__band {
    position: absolute;
    top: 0;
    height: 10px;
    border-radius: 999px;
    background: var(--accent-band);
    box-shadow: inset 0 0 0 1.5px var(--accent);
    opacity: 0.85;
}

.scale__tick {
    position: absolute;
    top: -5px;
    width: 4px;
    height: 20px;
    border-radius: 2px;
    background: var(--accent);
    opacity: 0.6;
    transform: translateX(-2px);
}

.scale__dot {
    position: absolute;
    top: -4px;
    width: 18px;
    height: 18px;
    border: 3px solid var(--rp-white);
    border-radius: 999px;
    background: var(--accent);
    box-shadow: 0 1px 5px rgb(52 45 92 / 30%);
    transform: translateX(-9px);
}

/* at the goal: a ring around the tick */
.scale__dot--ring {
    top: -6px;
    width: 22px;
    height: 22px;
    border: 3px solid var(--accent);
    background: transparent;
    box-shadow: 0 0 0 2px var(--rp-white);
    transform: translateX(-11px);
}

.scale__label {
    position: absolute;
    color: var(--rp-text);
    font-size: 0.75rem;
    font-weight: 600;
    line-height: 1;
    white-space: nowrap;
    font-variant-numeric: tabular-nums;
}

.scale__label--goal {
    top: 2px;
    color: var(--accent);
}

.scale__label--value,
.scale__label--zero {
    top: 42px;
}

.scale__label--value {
    color: var(--rp-ink);
}

.scale__label--zero {
    left: 0;
    color: var(--rp-muted);
    font-weight: 500;
}

.scale__label.is-middle {
    transform: translateX(-50%);
}

.scale__label.is-end {
    transform: translateX(-100%);
}

.above-chip {
    display: inline-flex;
    align-items: center;
    justify-self: start;
    gap: 0.375rem;
    margin: 0;
    padding: 0.3125rem 0.75rem;
    border-radius: 999px;
    color: var(--accent);
    background: var(--accent-soft);
    font-size: 0.9375rem;
    font-weight: 650;
}

.above-chip .pi {
    font-size: 0.875rem;
}

.nutrient-card__status {
    display: flex;
    align-items: flex-start;
    gap: 0.375rem;
    margin: 0;
    color: var(--rp-text);
    font-size: 0.8125rem;
}

.nutrient-card__status .pi {
    margin-top: 0.15rem;
    font-size: 0.8125rem;
}

.nutrient-card__status.is-partial,
.nutrient-card__status.is-unknown {
    color: var(--unknown-ink);
}
</style>
