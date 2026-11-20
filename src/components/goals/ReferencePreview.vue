<script setup>
import { computed, ref, useId } from 'vue'
import GlassCard from '../ui/GlassCard.vue'
import { REFERENCE_SCENARIOS } from '../../prototype/referenceScenarios.js'
import { formatDate } from '../../utils/format.js'

/**
 * UX preview of the five proposed Calculated Reference states (DH-NG-004 §11, §12; Q7; D-105).
 * Opened with ?preview=reference. It only reads frozen fixtures: no API call, no store write,
 * no goal action. Every state is labelled Illustrative. Buttons only move the view to the
 * relevant part of the page (emitted as 'go').
 */
const emit = defineEmits(['go'])
const uid = useId()

const selected = ref(REFERENCE_SCENARIOS[0].key)
const scenario = computed(() => REFERENCE_SCENARIOS.find((s) => s.key === selected.value))

const COPY = {
    'invalid-input': {
        heading: 'Some details need checking',
        text: 'Please review the highlighted fields. Your information will be kept while you make changes.',
        action: 'Check highlighted fields', go: 'health',
    },
    incomplete: {
        heading: 'A little more information is needed',
        text: 'Some details are not yet confirmed. You can review them now or continue using other food logging features.',
        action: 'Review health details', go: 'health',
    },
    'outside-v1-scope': {
        heading: 'This calculation isn’t available for your situation',
        text: 'The current calculation method only covers certain situations. You can still record food and use a goal recommended by your care team or a goal you enter yourself.',
        action: 'Explore other goal options', go: 'goals',
    },
    'review-needed': {
        heading: 'Some details need further review',
        text: 'Some of your health information may need additional review before a calculated reference can be shown.',
        action: 'Review details', go: 'health',
    },
    'reference-available': {
        heading: 'Your reference is ready to review',
        text: 'This is a calculated reference, not a personalised prescription. Review the details before deciding whether to use it.',
        action: null, go: null,
    },
}
const copy = computed(() => COPY[scenario.value.status])
const SECTION_NAMES = { measurements: 'Your measurements', kidney: 'Your kidney care', recent: 'Recent health changes', other: 'Other health information' }
</script>

<template>
    <GlassCard class="ref-preview" icon="pi-eye" title="UX preview: calculated reference states"
        subtitle="Illustrative examples for design review. Not your results, and they can't be saved as a goal.">
        <fieldset class="ref-preview__picker">
            <legend class="sr-only">Example state</legend>
            <label v-for="(s, i) in REFERENCE_SCENARIOS" :key="s.key" :class="['ref-preview__tab', { 'is-selected': selected === s.key }]">
                <input v-model="selected" type="radio" :name="`${uid}-state`" :value="s.key" class="ref-preview__radio">
                <span>{{ String.fromCharCode(65 + i) }} · {{ s.status }}</span>
            </label>
        </fieldset>

        <article class="ref-state" :aria-labelledby="`${uid}-heading`" aria-live="polite">
            <p class="ref-state__tag"><span class="tag tag--demo">Illustrative · UX preview</span></p>
            <h3 :id="`${uid}-heading`" class="ref-state__heading">{{ copy.heading }}</h3>
            <p class="ref-state__text">{{ copy.text }}</p>

            <ul v-if="scenario.fieldErrors.length" class="ref-state__list">
                <li v-for="e in scenario.fieldErrors" :key="e.field">
                    <strong>{{ e.field }}</strong> ({{ SECTION_NAMES[e.section] }}): {{ e.message }}
                </li>
            </ul>
            <ul v-if="scenario.reasons.length" class="ref-state__list">
                <li v-for="r in scenario.reasons" :key="r.text">{{ r.text }} <span class="ref-state__where">· {{ SECTION_NAMES[r.section] }}</span></li>
            </ul>

            <template v-if="scenario.reference">
                <div class="ref-state__values">
                    <div class="ref-state__value">
                        <span>Protein reference</span>
                        <strong class="tabular">{{ scenario.reference.protein.value.toFixed(1) }} <small>{{ scenario.reference.protein.unit }}</small></strong>
                    </div>
                    <div class="ref-state__value">
                        <span>Energy reference range</span>
                        <strong class="tabular">{{ scenario.reference.energy.min }}–{{ scenario.reference.energy.max }} <small>{{ scenario.reference.energy.unit }}</small></strong>
                    </div>
                </div>
                <details class="ref-state__details">
                    <summary>Calculation details</summary>
                    <dl>
                        <div><dt>Weight used</dt><dd>{{ scenario.reference.weight.kg }} kg</dd></div>
                        <div><dt>Weight basis</dt><dd>{{ scenario.reference.weight.basis }} <em>(example only)</em></dd></div>
                        <div><dt>Weight measured on</dt><dd>{{ formatDate(scenario.reference.weight.measuredOn) }}</dd></div>
                        <div v-for="g in scenario.reference.guidance" :key="g.nutrient">
                            <dt>{{ g.nutrient }} guidance</dt><dd>{{ g.name }}, {{ g.year }}, section {{ g.section }}</dd>
                        </div>
                        <div><dt>Calculation version</dt><dd>{{ scenario.reference.formulaVersion }}</dd></div>
                    </dl>
                </details>
                <p class="field-hint">Preview only: this example can't be used as a goal.</p>
            </template>

            <button v-if="copy.action" class="secondary ref-state__action" type="button" @click="emit('go', copy.go)">
                {{ copy.action }}
            </button>
        </article>
    </GlassCard>
</template>

<style scoped>
.ref-preview__picker {
    display: flex;
    flex-wrap: wrap;
    gap: 0.375rem;
    margin: 1rem 0;
    padding: 0;
    border: 0;
}

.ref-preview__tab {
    position: relative;
    display: inline-flex;
    align-items: center;
    min-height: 44px;
    padding: 0.375rem 0.875rem;
    border: 1px solid var(--rp-field-border);
    border-radius: 12px;
    color: var(--rp-ink);
    background: var(--glass-field-bg);
    font-size: 0.875rem;
    font-weight: 600;
    cursor: pointer;
}

.ref-preview__tab.is-selected {
    border-color: var(--rp-lavender-strong);
    color: #ffffff;
    background: var(--rp-lavender-strong);
}

.ref-preview__radio {
    position: absolute;
    inset: 0;
    margin: 0;
    opacity: 0;
    cursor: pointer;
}

.ref-preview__tab:has(.ref-preview__radio:focus-visible) {
    outline: 2px solid var(--rp-lavender-strong);
    outline-offset: 2px;
}

.ref-state {
    display: grid;
    gap: 0.625rem;
    padding: 1rem 1.125rem;
    border: 1px dashed rgb(106 82 158 / 35%);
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

.ref-state__text {
    color: var(--rp-text);
}

.ref-state__list {
    margin: 0;
    padding-left: 1.25rem;
    color: var(--rp-text);
}

.ref-state__where {
    color: var(--rp-muted);
}

.ref-state__values {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(11rem, 100%), 1fr));
    gap: 0.75rem;
}

.ref-state__value {
    display: grid;
    gap: 0.25rem;
    padding: 0.75rem 0.875rem;
    border-radius: 14px;
    background: rgb(233 225 250 / 40%);
}

.ref-state__value span {
    color: var(--rp-text);
    font-size: 0.8125rem;
    font-weight: 600;
}

.ref-state__value strong {
    color: var(--rp-ink);
    font-size: 1.375rem;
}

.ref-state__value small {
    font-size: 0.8125rem;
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

.ref-state__action {
    justify-self: start;
    min-height: 44px;
}

@media (max-width: 480px) {
    .ref-state__details dl div {
        grid-template-columns: minmax(0, 1fr);
        gap: 0;
    }
}
</style>
