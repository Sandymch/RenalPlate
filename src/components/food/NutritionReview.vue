<script setup>
import { computed } from 'vue'
import { projectTotals, itemTotals, goalDifference } from '../../services/foodTotals.js'
import { energyText, proteinText, formatKcal, formatGrams, formatLongDate, plural } from '../../utils/format.js'

/**
 * Nutrition Review: the last step before saving, for new and edited records
 * (A1 Decision 3, v0.1 §4, plan v2 C-7, D-056, D-058, D-060).
 * Shows this record, the day total before and after saving (edit: minus the old record),
 * a neutral goal comparison, and the checks area with data gaps. No clinical rules: the
 * checks report what could and could not be checked, and never say a food is safe.
 */
const props = defineProps({
    date: { type: String, required: true },
    items: { type: Array, required: true }, // record items (numbers or null)
    records: { type: Array, required: true }, // saved records (all dates involved)
    plan: { type: Object, default: null },
    dietaryNeeds: { type: Object, default: null },
    editingId: { type: String, default: null },
    demoAlerts: { type: Boolean, default: true }, // labelled mock alert (mock mode only)
})
const emit = defineEmits(['review-foods'])

const projection = computed(() => projectTotals(props.records, { date: props.date, items: props.items }, props.editingId))
const main = computed(() => projection.value.find((p) => p.date === props.date))
const movedFrom = computed(() => projection.value.find((p) => p.date !== props.date) ?? null)
const record = computed(() => itemTotals(props.items))

const NUTRIENTS = [
    { key: 'energyKcal', label: 'Energy', unit: 'kcal', format: formatKcal, goal: (p) => p?.energy, text: energyText },
    { key: 'proteinG', label: 'Protein', unit: 'g', format: formatGrams, goal: (p) => p?.protein, text: proteinText },
]

/** "860 kcal", "860 kcal (partial)", or "Not provided" / "Nothing logged" when nothing is known. */
function cell(totals, n, emptyText = 'Not provided') {
    if (!totals) return null
    const t = totals[n.key]
    if (totals.itemCount === 0) return { text: emptyText, muted: true }
    if (t.knownItems === 0) return { text: 'Not provided', muted: true }
    return { text: `${n.format(t.sum)} ${n.unit}`, partial: !t.complete }
}

const rows = computed(() => {
    const m = main.value
    const list = [{ label: 'Day total now', totals: m.before, empty: 'Nothing logged' }]
    if (m.original) list.push({ label: 'This record before editing', totals: m.original, sign: '−' })
    list.push({ label: props.editingId ? 'This record after editing' : 'This record', totals: m.record, sign: '+' })
    list.push({ label: 'Day total after saving', totals: m.after, strong: true, empty: 'Nothing logged' })
    return list.map((r) => ({ ...r, cells: NUTRIENTS.map((n) => cell(r.totals, n, r.empty)) }))
})

const goalLines = computed(() => NUTRIENTS.map((n) => {
    const goal = n.goal(props.plan)
    const goalText = n.text(goal)
    const after = main.value.after[n.key]
    if (!props.plan) return { label: n.label, text: 'No goal set' }
    if (!goalText) return { label: n.label, text: `No ${n.label.toLowerCase()} goal in your current plan` }
    const known = main.value.after.itemCount > 0 && after.knownItems > 0
    return {
        label: n.label,
        text: known ? `${n.format(after.sum)} of ${goalText} ${n.unit} goal after saving` : `Goal ${goalText} ${n.unit}`,
    }
}))

// ---- Gentle Notice (DH-FL-004, D-078 to D-080): above a single value or the top of a range ----
const notices = computed(() => NUTRIENTS.map((n) => {
    const goal = n.goal(props.plan)
    const d = goalDifference(main.value.after[n.key], goal, n.key)
    if (!d) return null
    const what = n.label.toLowerCase()
    const amount = `${n.format(d.amount)} ${n.unit}`
    const target = d.against === 'range_top'
        ? `the top of your reference range (${n.format(goal.min)}–${n.format(goal.max)} ${n.unit})`
        : `your selected daily goal (${n.format(goal.value)} ${n.unit})`
    const text = d.partial
        ? `Your recorded ${what} is at least ${amount} above ${target}.`
        : `Your recorded ${what} would be ${amount} above ${target}.`
    const missing = d.partial
        ? `${plural(d.missingItems, 'food')} ${d.missingItems === 1 ? 'has' : 'have'} no ${what} value, so the real total may be higher.`
        : ''
    return { key: n.key, text: missing ? `${text} ${missing}` : text }
}).filter(Boolean))

const partialNotes = computed(() => NUTRIENTS.map((n) => {
    const t = record.value[n.key]
    return t.missingItems > 0 ? `${plural(t.missingItems, 'item')} without ${n.label.toLowerCase()}` : null
}).filter(Boolean))

// ---- checks area (C-7): data status only, no food-name matching (D-058) ----
const checks = computed(() => {
    const needs = props.dietaryNeeds
    const out = []
    const allergies = needs?.allergies
    if (!allergies || allergies.status === 'unknown') {
        out.push({ kind: 'gap', title: 'Allergy information is incomplete.', text: 'Some foods could not be checked. Add your allergy status in Nutrition Goals.' })
    } else if (allergies.status === 'specified') {
        const n = allergies.items.length
        out.push({ kind: 'gap', title: n === 1 ? 'Your 1 recorded allergy was not checked.' : `Your ${n} recorded allergies were not checked.`,
            text: 'Allergy checking against foods is not available in this demo.' })
    } else {
        out.push({ kind: 'info', title: 'No known food allergies recorded.', text: 'Allergy checking against foods is not available in this demo.' })
    }
    const restrictions = needs?.restrictions?.length ?? 0
    if (restrictions) {
        out.push({ kind: 'gap', title: `Your ${restrictions === 1 ? '1 confirmed restriction was' : `${restrictions} confirmed restrictions were`} not checked.`,
            text: 'Checking restrictions against foods is not available in this demo.' })
    }
    const avoid = needs?.avoidFoods?.length ?? 0
    if (avoid) {
        out.push({ kind: 'gap', title: `Your ${avoid === 1 ? '1 food to avoid was' : `${avoid} foods to avoid were`} not checked.`,
            text: 'Matching foods by name is not available in this demo.' })
    }
    return out
})

const value = (n, format, unit) => (typeof n === 'number' ? `${format(n)} ${unit}` : 'Not provided')
</script>

<template>
    <div class="review">
        <section class="review-section" aria-labelledby="impact-title">
            <h3 id="impact-title" class="review-section__title">Effect on {{ formatLongDate(date) }}</h3>
            <div class="table-wrap">
                <table class="impact tabular">
                    <caption class="sr-only">Day totals before and after saving this record</caption>
                    <thead>
                        <tr>
                            <th scope="col"><span class="sr-only">Row</span></th>
                            <th scope="col">Energy</th>
                            <th scope="col">Protein</th>
                        </tr>
                    </thead>
                    <tbody>
                        <tr v-for="r in rows" :key="r.label" :class="{ 'is-strong': r.strong }">
                            <th scope="row">{{ r.label }}</th>
                            <td v-for="(c, i) in r.cells" :key="i" :class="{ 'is-muted': c.muted }">
                                <span v-if="r.sign && !c.muted" class="sign" aria-hidden="true">{{ r.sign }}</span>{{ c.text }}<span
                                    v-if="c.partial" class="partial"> (partial)</span>
                            </td>
                        </tr>
                    </tbody>
                </table>
            </div>

            <ul class="goal-lines">
                <li v-for="g in goalLines" :key="g.label">
                    <strong>{{ g.label }}:</strong> {{ g.text }}
                </li>
            </ul>

            <p v-if="movedFrom" class="note">
                <i class="pi pi-calendar" aria-hidden="true"></i>
                This record moves from {{ formatLongDate(movedFrom.date) }}. That day's total goes from
                {{ formatKcal(movedFrom.before.energyKcal.sum) }} to {{ formatKcal(movedFrom.after.energyKcal.sum) }} kcal.
            </p>
            <p v-if="partialNotes.length" class="note">
                <i class="pi pi-info-circle" aria-hidden="true"></i>
                Partial: {{ partialNotes.join(', ') }}. Missing values are not counted as 0, so the real total may be higher.
            </p>
        </section>

        <section v-if="notices.length" class="review-section goal-notice" aria-labelledby="notice-title">
            <h3 id="notice-title" class="review-section__title">
                <i class="pi pi-info-circle" aria-hidden="true"></i>
                Goal comparison
            </h3>
            <p v-for="n in notices" :key="n.key" class="goal-notice__line">
                {{ n.text }}
            </p>
            <p class="goal-notice__help">
                You can review your portions and goal before saving.
                This comparison does not determine whether your intake is medically unsafe.
            </p>
            <div>
                <button class="secondary" type="button" @click="emit('review-foods')">
                    <i class="pi pi-pencil" aria-hidden="true"></i>
                    Review foods
                </button>
            </div>
        </section>

        <section class="review-section" aria-labelledby="checks-title">
            <h3 id="checks-title" class="review-section__title">Checks</h3>
            <ul class="checks">
                <li v-for="c in checks" :key="c.title" :class="['check', `check--${c.kind}`]">
                    <i :class="['pi', c.kind === 'gap' ? 'pi-exclamation-circle' : 'pi-info-circle']" aria-hidden="true"></i>
                    <div>
                        <p class="check__title">{{ c.title }}</p>
                        <p class="check__text">{{ c.text }}</p>
                    </div>
                </li>
                <li v-if="demoAlerts" class="check check--demo">
                    <i class="pi pi-flag" aria-hidden="true"></i>
                    <div>
                        <p class="check__title"><span class="tag tag--demo">Demo alert · sample only</span></p>
                        <p class="check__text">This shows where alerts will appear. It is not based on your foods or any health rule.</p>
                    </div>
                </li>
            </ul>
            <p class="checks__scope">
                No other alerts from the checks available in this demo. This does not mean a food is suitable for you.
            </p>
        </section>

        <section class="review-section" aria-labelledby="foods-title">
            <h3 id="foods-title" class="review-section__title">Foods in this record</h3>
            <ul class="food-lines">
                <li v-for="item in items" :key="item.key ?? item.id">
                    <span class="food-lines__name">{{ item.name }}</span>
                    <span class="food-lines__portion tabular">{{ item.quantity }} {{ item.unit }}</span>
                    <span class="food-lines__values tabular">
                        <span :class="{ 'is-muted': item.energyKcal == null }">{{ value(item.energyKcal, formatKcal, 'kcal') }}</span>
                        <span :class="{ 'is-muted': item.proteinG == null }">{{ value(item.proteinG, formatGrams, 'g protein') }}</span>
                        <span v-if="item.valueSource === 'demo_estimate'" class="tag tag--demo">Demo estimate</span>
                    </span>
                </li>
            </ul>
        </section>
    </div>
</template>

<style scoped>
.review {
    display: grid;
    gap: 1.25rem;
}

.review-section {
    display: grid;
    gap: 0.75rem;
}

.review-section__title {
    margin: 0;
    font-size: 1rem;
}

.table-wrap {
    overflow-x: auto;
}

.impact {
    width: 100%;
    border-collapse: collapse;
    border-radius: 14px;
    overflow: hidden;
    background: rgb(255 255 255 / 75%);
}

.impact th,
.impact td {
    padding: 0.625rem 0.875rem;
    border-bottom: 1px solid var(--rp-border);
    text-align: start;
    vertical-align: top;
}

.impact thead th {
    color: var(--rp-muted);
    font-size: 0.8125rem;
    font-weight: 650;
}

.impact tbody th {
    color: var(--rp-text);
    font-weight: 500;
}

.impact tr.is-strong th,
.impact tr.is-strong td {
    color: var(--rp-ink);
    font-weight: 700;
    border-bottom: 0;
    background: rgb(233 225 250 / 45%);
}

.impact td {
    color: var(--rp-ink);
    white-space: nowrap;
}

.sign {
    margin-inline-end: 0.25rem;
    color: var(--rp-muted);
}

.is-muted {
    color: var(--unknown-ink);
    font-style: italic;
}

.partial {
    color: var(--unknown-ink);
    font-weight: 500;
}

.goal-lines {
    display: grid;
    gap: 0.25rem;
    margin: 0;
    padding: 0;
    list-style: none;
    color: var(--rp-text);
    font-size: 0.9375rem;
}

.goal-lines strong {
    color: var(--rp-ink);
}

.note {
    display: flex;
    align-items: flex-start;
    gap: 0.5rem;
    margin: 0;
    padding: 0.625rem 0.875rem;
    border-radius: 12px;
    color: var(--unknown-ink);
    background: var(--unknown-bg);
    font-size: 0.875rem;
}

.note .pi {
    margin-top: 0.15rem;
}

.goal-notice {
    gap: 0.5rem;
    padding: 1rem 1.125rem;
    border: 1px solid rgb(106 82 158 / 22%);
    border-radius: 16px;
    background: rgb(233 225 250 / 55%);
}

.goal-notice .review-section__title {
    display: flex;
    align-items: center;
    gap: 0.5rem;
}

.goal-notice .review-section__title .pi {
    color: var(--rp-lavender-strong);
}

.goal-notice p {
    margin: 0;
}

.goal-notice__line {
    color: var(--rp-ink);
}

.goal-notice__help {
    color: var(--rp-text);
    font-size: 0.875rem;
}

.checks {
    display: grid;
    gap: 0.5rem;
    margin: 0;
    padding: 0;
    list-style: none;
}

.check {
    display: flex;
    align-items: flex-start;
    gap: 0.625rem;
    padding: 0.75rem 0.875rem;
    border-radius: 14px;
}

.check .pi {
    margin-top: 0.2rem;
}

.check p {
    margin: 0;
}

.check__title {
    color: var(--rp-ink);
    font-weight: 650;
}

.check__text {
    color: var(--rp-text);
    font-size: 0.875rem;
}

.check--gap {
    background: var(--unknown-bg);
}

.check--gap .pi {
    color: var(--unknown-ink);
}

.check--info {
    background: rgb(233 225 250 / 55%);
}

.check--info .pi {
    color: var(--rp-lavender-strong);
}

.check--demo {
    border: 1px dashed rgb(105 66 0 / 35%);
    background: rgb(255 241 201 / 45%);
}

.check--demo .pi {
    color: var(--caution-ink);
}

.checks__scope {
    margin: 0;
    color: var(--rp-muted);
    font-size: 0.875rem;
}

.tag {
    display: inline-block;
    padding: 0.0625rem 0.5rem;
    border-radius: 999px;
    font-size: 0.75rem;
    font-weight: 650;
}

.tag--demo {
    color: var(--caution-ink);
    background: var(--caution-bg);
}

.food-lines {
    display: grid;
    gap: 0.375rem;
    margin: 0;
    padding: 0;
    list-style: none;
}

.food-lines li {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    gap: 0.25rem 0.75rem;
    padding-bottom: 0.375rem;
    border-bottom: 1px solid var(--rp-border);
}

.food-lines__name {
    color: var(--rp-ink);
    font-weight: 650;
    overflow-wrap: anywhere;
}

.food-lines__portion {
    color: var(--rp-text);
}

.food-lines__values {
    display: flex;
    flex-wrap: wrap;
    gap: 0.25rem 0.75rem;
    margin-inline-start: auto;
    color: var(--rp-text);
    font-size: 0.9375rem;
}

@media (max-width: 420px) {
    .impact th,
    .impact td {
        padding: 0.5rem 0.5rem;
        font-size: 0.875rem;
    }

    .impact td {
        white-space: normal;
    }
}
</style>
