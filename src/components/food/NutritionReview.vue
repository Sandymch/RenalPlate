<script setup>
import { computed, ref } from 'vue'
import { projectTotals, itemTotals, goalDifference } from '../../services/foodTotals.js'
import { energyText, proteinText, formatKcal, formatGrams, formatLongDate, plural } from '../../utils/format.js'
import { matchReminders, sourceLink } from '../../services/reminders/match.js'
import { learnArticles, articleForReminder } from '../../services/learn/index.js'
import PersonalReminders from './PersonalReminders.vue'
import ArticleDialog from '../learn/ArticleDialog.vue'
import { goalNutrientText } from '../../utils/goalDisplay.js'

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
    dietaryNeedsUnavailable: { type: Boolean, default: false },
    editingId: { type: String, default: null },
    reminderItems: { type: Array, default: () => [] },
    reminderRules: { type: Array, default: () => [] },
    remindersUnavailable: { type: Boolean, default: false },
    allowSampleRules: { type: Boolean, default: false },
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
    if (!props.plan) return { label: n.label, text: 'No nutrition goal selected.' }
    // same wording as Home and My Nutrition ("Not set by this tool", "Not provided by care team")
    if (!goalText) return { label: n.label, text: goalNutrientText(props.plan, n.key === 'energyKcal' ? 'energy' : 'protein').missing }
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

// ---- general CKD reminders (DH-SPEC-001 §11, DH-SPEC-002 §4.8): amber, only from a rule that
// matches a confirmed food name; never changes, removes or rejects anything ----
const reminders = computed(() => matchReminders(props.reminderItems, props.reminderRules, { allowSamples: props.allowSampleRules })
    .map(({ rule, foods, terms }) => ({
        id: rule.id,
        sample: rule.status === 'sample',
        title: rule.title,
        statement: rule.statement,
        why: `${foods.map((f) => `“${f}”`).join(', ')} ${foods.length === 1 ? 'matches' : 'match'} ${terms.map((t) => `“${t}”`).join(', ')} in this reminder’s food list.`,
        source: rule.source?.verified
            ? [rule.source.organisation, rule.source.title, rule.source.section].filter(Boolean).join(', ')
            : null,
        link: sourceLink(rule.source),
        // Learn more only when the linked article is published (DH-SPEC-002 §5.8: no broken links)
        article: articleForReminder(learnArticles, rule),
    })))
const articleDialog = ref(null)

// ---- ingredient and allergy information (DH-SPEC-002 §4.9): recorded status and personal matches ----
const recorded = computed(() => {
    if (props.dietaryNeedsUnavailable) return ['Dietary needs could not be loaded right now. Unable to check allergies and foods to avoid.']
    const needs = props.dietaryNeeds
    if (!needs) return ['Checking Dietary Needs…']
    const out = []
    const allergies = needs?.allergies
    if (!allergies || allergies.status === 'unanswered') {
        out.push('Your allergy status is not recorded yet. You can add it in My Nutrition, under Dietary Needs.')
    } else if (allergies.status === 'unknown') {
        out.push('You recorded that you are not sure whether you have food allergies.')
    } else if (allergies.status === 'specified') {
        out.push(`You have recorded ${plural(allergies.items.length, 'food allergy', 'food allergies')} in Dietary Needs.`)
    } else if (allergies.status === 'none_known') {
        out.push('You have recorded no known food allergies.')
    }
    const avoid = needs?.avoidFoods?.length ?? 0
    if (avoid) out.push(`You have recorded ${plural(avoid, 'food to avoid', 'foods to avoid')}.`)
    const restrictions = needs?.restrictions?.length ?? 0
    if (restrictions) out.push(`You have recorded ${plural(restrictions, 'dietary restriction')}.`)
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

        <p v-if="remindersUnavailable" class="info-bar" role="status">Food reminders are unavailable right now.</p>
        <section v-else-if="reminders.length" class="review-section reminders" aria-labelledby="reminders-title">
            <h3 id="reminders-title" class="review-section__title">
                <i class="pi pi-book" aria-hidden="true"></i>
                Food information to consider
            </h3>
            <p class="reminders__intro">
                This is general kidney nutrition information. Whether it applies to you may depend on your individual care plan.
            </p>
            <article v-for="r in reminders" :key="r.id" class="reminder" :aria-labelledby="`reminder-${r.id}`">
                <p v-if="r.sample" class="reminder__tag"><span class="tag tag--demo">Sample rule · for testing, not reviewed</span></p>
                <h4 :id="`reminder-${r.id}`" class="reminder__title">{{ r.title }}</h4>
                <p class="reminder__text">{{ r.statement }}</p>
                <p class="reminder__why"><strong>Why this appeared:</strong> {{ r.why }}</p>
                <p class="reminder__source">
                    <template v-if="r.source">Source: {{ r.source }}</template>
                    <template v-else>Source: not verified yet</template>
                    <a v-if="r.link" :href="r.link" target="_blank" rel="noopener noreferrer" class="reminder__link">
                        Read source<span class="sr-only"> (opens in a new tab)</span>
                    </a>
                </p>
                <p v-if="r.article" class="reminder__learn">
                    <button class="link-button" type="button" :aria-label="`Learn more: ${r.article.title}`" @click="articleDialog.open(r.article)">
                        Learn more
                    </button>
                </p>
            </article>
            <ArticleDialog ref="articleDialog" />
        </section>

        <section class="review-section" aria-labelledby="allergy-title">
            <h3 id="allergy-title" class="review-section__title">Ingredient and allergy information</h3>
            <div class="allergy-note">
                <PersonalReminders v-if="dietaryNeeds && !dietaryNeedsUnavailable" :items="reminderItems" :needs="dietaryNeeds" />
                <p>Please check the ingredients yourself. No reminder does not mean a food is free from your recorded allergens or suitable for you.</p>
                <ul class="allergy-note__recorded">
                    <li v-for="line in recorded" :key="line">{{ line }}</li>
                </ul>
            </div>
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

.reminders {
    padding: 0.875rem 1rem;
    border: 1px solid rgb(105 66 0 / 28%);
    border-left: 4px solid rgb(176 116 0 / 75%);
    border-radius: 14px;
    background: rgb(255 241 201 / 45%);
}

.reminders .review-section__title .pi {
    color: var(--caution-ink);
}

.reminders__intro,
.reminder p {
    margin: 0;
    color: var(--rp-text);
}

.reminder {
    display: grid;
    gap: 0.375rem;
    padding: 0.75rem 0.875rem;
    border-radius: 12px;
    background: rgb(255 255 255 / 70%);
}

.reminder__title {
    margin: 0;
    color: var(--rp-ink);
    font-size: 0.9375rem;
}

.reminder__why,
.reminder__source {
    font-size: 0.875rem;
}

.reminder__learn {
    margin: 0;
}

.reminder__link {
    display: inline-block;
    margin-left: 0.5rem;
    min-height: 32px;
    font-weight: 650;
}

.allergy-note {
    display: grid;
    gap: 0.5rem;
    padding: 0.75rem 0.875rem;
    border-radius: 14px;
    background: rgb(233 225 250 / 45%);
    color: var(--rp-text);
}

.allergy-note p {
    margin: 0;
}

.allergy-note__recorded {
    margin: 0;
    padding-left: 1.25rem;
    font-size: 0.875rem;
}

.tag {
    display: inline-block;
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
