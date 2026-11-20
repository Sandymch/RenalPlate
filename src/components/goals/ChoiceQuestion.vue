<script setup>
import { useId } from 'vue'

/**
 * One single-choice question as native radio buttons in a fieldset (DH-NG-004 §15): the
 * legend is the question, arrow keys move between options, the checked option is announced.
 * "I'm not sure" is an ordinary option. No option is pre-selected; unanswered stays empty.
 */
const props = defineProps({
    label: { type: String, required: true },
    hint: { type: String, default: '' },
    options: { type: Array, required: true }, // [{ value, label }]
    error: { type: String, default: '' },
    name: { type: String, default: '' },
})
const model = defineModel({ type: String, default: '' })
const uid = useId()
const groupName = props.name || `choice-${uid}`
const hintId = `${uid}-hint`
const errorId = `${uid}-error`
</script>

<template>
    <fieldset class="choice" :aria-describedby="[hint ? hintId : null, error ? errorId : null].filter(Boolean).join(' ') || undefined"
        :aria-invalid="error ? 'true' : undefined">
        <legend class="choice__label">{{ label }}</legend>
        <p v-if="hint" :id="hintId" class="field-hint choice__hint">{{ hint }}</p>
        <div class="choice__options">
            <label v-for="o in options" :key="o.value" :class="['choice__option', { 'is-checked': model === o.value }]">
                <input v-model="model" type="radio" :name="groupName" :value="o.value" class="choice__input">
                <span>{{ o.label }}</span>
            </label>
        </div>
        <p v-if="error" :id="errorId" class="field-error" role="alert">{{ error }}</p>
    </fieldset>
</template>

<style scoped>
.choice {
    display: grid;
    gap: 0.375rem;
    min-width: 0;
    margin: 0;
    padding: 0;
    border: 0;
}

.choice__label {
    padding: 0;
    color: var(--rp-ink);
    font-weight: 650;
}

.choice__hint {
    margin: 0;
}

.choice__options {
    display: flex;
    flex-wrap: wrap;
    gap: 0.5rem;
    margin-top: 0.25rem;
}

.choice__option {
    position: relative;
    display: inline-flex;
    align-items: center;
    min-height: 44px;
    padding: 0.5rem 1rem;
    border: 1px solid var(--rp-field-border);
    border-radius: 12px;
    color: var(--rp-ink);
    background: var(--glass-field-bg);
    font-weight: 600;
    cursor: pointer;
}

.choice__option:hover {
    border-color: var(--rp-lavender-strong);
}

.choice__option.is-checked {
    border-color: var(--rp-lavender-strong);
    color: #ffffff;
    background: var(--rp-lavender-strong);
}

.choice__input {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    margin: 0;
    opacity: 0;
    cursor: pointer;
}

.choice__option:has(.choice__input:focus-visible) {
    outline: 2px solid var(--rp-lavender-strong);
    outline-offset: 2px;
}
</style>
