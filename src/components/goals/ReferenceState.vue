<script setup>
import { computed, useId } from 'vue'
import { STATE_COPY, SECTION_NAMES } from '../../utils/referenceDisplay.js'
import { formatDate, formatGrams, formatKcal, formatKg } from '../../utils/format.js'
import { calcSpecV1 } from '../../config/calcSpecV1.js'

/**
 * One calculated reference state (DH-SPEC-001 §6, §7; Q3, Q4). Shared by the live card in Goal
 * Plans and the illustrative UX preview, so both look the same. Results first, then an
 * expandable "How is this calculated?". Buttons only emit where to go next ('go', target,
 * section): this component never saves or activates anything.
 */
const props = defineProps({
    state: { type: Object, required: true }, // utils/referenceDisplay.js describeAssessment shape
    illustrative: { type: Boolean, default: false },
})
const emit = defineEmits(['go'])
const uid = useId()

const copy = computed(() => STATE_COPY[props.state.status])
const mainReasons = computed(() => props.state.reasons.filter((r) => !r.group || r.group === props.state.status))
const otherReasons = computed(() => props.state.reasons.filter((r) => r.group && r.group !== props.state.status))
const reference = computed(() => props.state.reference)
const missing = 'Not available'

function go(target) {
    emit('go', target, props.state.firstSection ?? null)
}
</script>

<template>
    <article class="ref-state" :aria-labelledby="`${uid}-heading`" :data-status="state.status">
        <p class="ref-state__tag">
            <span v-if="illustrative" class="tag tag--demo">Illustrative · UX preview</span>
            <span v-else-if="reference" class="tag">Reference only</span>
        </p>
        <h3 :id="`${uid}-heading`" class="ref-state__heading">{{ copy.heading }}</h3>
        <p class="ref-state__text">{{ copy.text }}</p>

        <ul v-if="state.fieldErrors.length" class="ref-state__list">
            <li v-for="e in state.fieldErrors" :key="e.field">
                <strong>{{ e.field }}</strong> <span class="ref-state__where">({{ SECTION_NAMES[e.section] }})</span>: {{ e.message }}
            </li>
        </ul>
        <ul v-if="mainReasons.length" class="ref-state__list">
            <li v-for="r in mainReasons" :key="r.text">{{ r.text }} <span class="ref-state__where">· {{ SECTION_NAMES[r.section] }}</span></li>
        </ul>
        <div v-if="otherReasons.length" class="ref-state__also">
            <p class="ref-state__also-title">Also noted</p>
            <ul class="ref-state__list">
                <li v-for="r in otherReasons" :key="r.text">{{ r.text }} <span class="ref-state__where">· {{ SECTION_NAMES[r.section] }}</span></li>
            </ul>
        </div>
        <p v-if="copy.support" class="ref-state__support">{{ copy.support }}</p>

        <template v-if="reference">
            <dl class="ref-state__values">
                <div class="ref-state__value">
                    <dt>Protein reference target</dt>
                    <dd v-if="reference.protein" class="tabular">{{ formatGrams(reference.protein.value) }} <small>g/day</small></dd>
                    <dd v-else class="ref-state__unset">Not set by this tool</dd>
                </div>
                <div class="ref-state__value">
                    <dt>Energy reference range</dt>
                    <dd class="tabular">{{ formatKcal(reference.energy.min) }}–{{ formatKcal(reference.energy.max) }} <small>kcal/day</small></dd>
                </div>
            </dl>
            <p v-for="note in reference.notes ?? []" :key="note" class="ref-state__note">{{ note }}</p>
            <p class="ref-state__text">
                Based on your recorded weight of {{ formatKg(reference.weight.kg) }} kg.
                This reference is intended for review and discussion with your care team.
            </p>
            <details class="ref-state__details">
                <summary>How is this calculated?</summary>
                <dl>
                    <div><dt>Weight used</dt><dd class="tabular">{{ formatKg(reference.weight.kg) }} kg</dd></div>
                    <div><dt>Weight basis</dt><dd>{{ reference.weight.basis ?? missing }}</dd></div>
                    <div><dt>Measured on</dt><dd>{{ reference.weight.measuredOn ? formatDate(reference.weight.measuredOn) : missing }}</dd></div>
                    <div><dt>Energy</dt><dd>{{ calcSpecV1.energyKcalPerKg.min }} to {{ calcSpecV1.energyKcalPerKg.max }} kcal per kg of weight used, per day</dd></div>
                    <div v-if="reference.protein"><dt>Protein</dt><dd>{{ calcSpecV1.proteinGPerKg }} g per kg of weight used, per day</dd></div>
                    <div v-for="g in reference.guidance" :key="g.nutrient">
                        <dt>{{ g.nutrient === 'energy' ? 'Energy' : 'Protein' }} guidance</dt>
                        <dd><span :title="g.name">{{ g.label }}</span></dd>
                    </div>
                    <div><dt>Formula version</dt><dd>{{ reference.formulaVersion ?? missing }}</dd></div>
                </dl>
            </details>
            <p v-if="illustrative" class="field-hint">Preview only: this example can’t be used as a goal.</p>
        </template>

        <div v-if="copy.actions.length" class="ref-state__actions">
            <button v-for="a in copy.actions" :key="a.go" class="secondary ref-state__action"
                type="button" @click="go(a.go)">
                {{ a.label }}
            </button>
        </div>
    </article>
</template>

<style scoped>
.ref-state {
    display: grid;
    gap: 0.625rem;
    padding: 1rem 1.125rem;
    border: 1px solid rgb(106 82 158 / 18%);
    border-radius: 18px;
    background: rgb(255 255 255 / 55%);
}

.ref-state p {
    margin: 0;
}

.ref-state__heading {
    margin: 0;
    font-size: 1.125rem;
}

.ref-state__text,
.ref-state__support,
.ref-state__list {
    color: var(--rp-text);
}

.ref-state__list {
    margin: 0;
    padding-left: 1.25rem;
}

.ref-state__where {
    color: var(--rp-muted);
}

.ref-state__also-title {
    color: var(--rp-muted);
    font-size: 0.8125rem;
    font-weight: 650;
}

.ref-state__values {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(11rem, 100%), 1fr));
    gap: 0.75rem;
    margin: 0;
}

.ref-state__value {
    display: grid;
    gap: 0.25rem;
    padding: 0.75rem 0.875rem;
    border-radius: 14px;
    background: rgb(233 225 250 / 40%);
}

.ref-state__value dt {
    color: var(--rp-text);
    font-size: 0.8125rem;
    font-weight: 600;
}

.ref-state__value dd {
    margin: 0;
    color: var(--rp-ink);
    font-size: 1.375rem;
    font-weight: 700;
}

.ref-state__value small {
    font-size: 0.8125rem;
}

.ref-state__value dd.ref-state__unset {
    color: var(--rp-text);
    font-size: 1rem;
    font-weight: 600;
}

.ref-state__note {
    color: var(--rp-text);
}

.ref-state__details summary {
    min-height: 32px;
    color: var(--rp-lavender-strong);
    font-weight: 650;
    cursor: pointer;
}

.ref-state__details dl {
    display: grid;
    gap: 0.375rem;
    margin: 0.5rem 0 0;
}

.ref-state__details dl div {
    display: grid;
    grid-template-columns: minmax(8rem, 12rem) minmax(0, 1fr);
    gap: 0.75rem;
}

.ref-state__details dt {
    color: var(--rp-muted);
}

.ref-state__details dd {
    margin: 0;
    color: var(--rp-ink);
}

.ref-state__actions {
    display: flex;
    flex-wrap: wrap;
    gap: 0.5rem;
}

.ref-state__action {
    min-height: 44px;
}

@media (max-width: 480px) {
    .ref-state__details dl div {
        grid-template-columns: minmax(0, 1fr);
        gap: 0;
    }
}
</style>
