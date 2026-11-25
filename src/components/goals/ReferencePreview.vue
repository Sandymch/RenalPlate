<script setup>
import { computed, ref, useId } from 'vue'
import GlassCard from '../ui/GlassCard.vue'
import ReferenceState from './ReferenceState.vue'
import { REFERENCE_SCENARIOS } from '../../prototype/referenceScenarios.js'

/**
 * UX preview of the five Calculated Reference states (DH-NG-004 §11, §12; Q7; D-105; DH-SPEC-001 §6).
 * Opened with ?preview=reference. It only reads frozen fixtures: no API call, no store write,
 * no goal action. Every state is labelled Illustrative. Buttons only move the view ('go').
 */
const emit = defineEmits(['go'])
const uid = useId()

const selected = ref(REFERENCE_SCENARIOS[0].key)
const scenario = computed(() => REFERENCE_SCENARIOS.find((s) => s.key === selected.value))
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
        <div aria-live="polite">
            <ReferenceState class="ref-preview__state" :state="scenario" illustrative @go="(target, section) => emit('go', target, section)" />
        </div>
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

.ref-preview__state {
    border-style: dashed;
}
</style>
