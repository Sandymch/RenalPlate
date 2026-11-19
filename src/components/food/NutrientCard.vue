<script setup>
import { computed } from 'vue'
import { compareWithGoal } from '../../services/foodTotals.js'
import { plural } from '../../utils/format.js'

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
 * DH-FL-003: the indicator appears only when there is recorded intake to place on it, and a
 * short visible key explains the band, line and dot.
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
})

const state = computed(() => {
    if (props.itemCount === 0) return 'none'
    if (props.total.knownItems === 0) return 'unknown'
    return props.total.missingItems > 0 ? 'partial' : 'complete'
})

const goalLine = computed(() => {
    if (!props.hasPlan) return 'No goal set'
    if (!props.goalText) return `No ${props.label.toLowerCase()} goal in your current plan`
    return `Goal ${props.goalText} ${props.unit}`
})

const comparison = computed(() =>
    (props.goalText && (state.value === 'complete' || state.value === 'partial'))
        ? compareWithGoal(props.total.sum, props.goal) : null)

// indicator geometry: shown only with a valid goal AND recorded intake (DH-FL-003 §3);
// the scale ends a little past whichever is larger, the goal or the intake
const marker = computed(() => {
    const hasIntake = state.value === 'complete' || state.value === 'partial'
    if (!props.goalText || !hasIntake) return null
    const g = props.goal
    const isRange = g.kind === 'range'
    const goalMax = isRange ? g.max : g.value
    const goalMin = isRange ? g.min : g.value
    const scale = Math.max(goalMax, props.total.sum) * 1.15 || 1
    const pct = (n) => `${Math.min(100, (n / scale) * 100).toFixed(2)}%`
    return {
        bandLeft: pct(goalMin),
        bandWidth: isRange ? `${(((goalMax - goalMin) / scale) * 100).toFixed(2)}%` : null,
        dot: pct(props.total.sum),
        key: isRange ? 'Shaded band: your goal range' : 'Line: your goal',
    }
})

const statusText = computed(() => {
    const what = props.label.toLowerCase()
    if (state.value === 'partial') {
        return `Partial: ${plural(props.total.missingItems, 'item')} without ${what}.`
    }
    if (state.value === 'unknown') return `No ${what} values recorded for these foods.`
    if (state.value === 'complete') return `All ${plural(props.total.knownItems, 'item')} have ${what} values.`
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

        <p class="nutrient-card__goal tabular">
            {{ goalLine }}<template v-if="comparison?.above"> · <strong>Above your goal</strong></template>
        </p>

        <div v-if="marker" class="track" aria-hidden="true">
            <span v-if="marker.bandWidth" class="track__band" :style="{ left: marker.bandLeft, width: marker.bandWidth }"></span>
            <span v-else class="track__tick" :style="{ left: marker.bandLeft }"></span>
            <span :class="['track__dot', { 'track__dot--partial': state === 'partial' }]"
                :style="{ left: marker.dot }"></span>
        </div>
        <p v-if="marker" class="track-key">
            <span class="track-key__item">
                <span :class="marker.bandWidth ? 'key-band' : 'key-tick'" aria-hidden="true"></span>{{ marker.key }}
            </span>
            <span class="track-key__item">
                <span :class="['key-dot', { 'key-dot--partial': state === 'partial' }]" aria-hidden="true"></span>
                {{ state === 'partial' ? 'Hollow dot: recorded so far (partial)' : 'Dot: recorded so far' }}
            </span>
        </p>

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

/* neutral position indicator, not a fill bar */
.track {
    position: relative;
    height: 14px;
    margin: 0.25rem 0;
}

.track::before {
    position: absolute;
    inset: 6px 0;
    border-radius: 999px;
    background: rgb(52 75 82 / 12%);
    content: '';
}

.track__band {
    position: absolute;
    top: 3px;
    height: 8px;
    border-radius: 999px;
    background: var(--accent-band);
}

.track__tick {
    position: absolute;
    top: 0;
    width: 2px;
    height: 14px;
    border-radius: 1px;
    background: var(--accent);
    opacity: 0.55;
    transform: translateX(-1px);
}

.track__dot {
    position: absolute;
    top: 1px;
    width: 12px;
    height: 12px;
    border: 2px solid var(--rp-white);
    border-radius: 999px;
    background: var(--accent);
    box-shadow: 0 1px 4px rgb(52 45 92 / 30%);
    transform: translateX(-6px);
}

/* partial: hollow dot, the real value may be further right */
.track__dot--partial {
    border: 2px solid var(--accent);
    background: var(--rp-white);
}

.track-key {
    display: flex;
    flex-wrap: wrap;
    gap: 0.25rem 1rem;
    margin: -0.25rem 0 0;
    color: var(--rp-muted);
    font-size: 0.75rem;
}

.track-key__item {
    display: inline-flex;
    align-items: center;
    gap: 0.375rem;
}

.key-band,
.key-tick,
.key-dot {
    display: inline-block;
    flex: none;
}

.key-band {
    width: 16px;
    height: 6px;
    border-radius: 999px;
    background: var(--accent-band);
}

.key-tick {
    width: 2px;
    height: 10px;
    background: var(--accent);
    opacity: 0.55;
}

.key-dot {
    width: 8px;
    height: 8px;
    border-radius: 999px;
    background: var(--accent);
}

.key-dot--partial {
    border: 1.5px solid var(--accent);
    background: var(--rp-white);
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
