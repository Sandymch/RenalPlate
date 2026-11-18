<script setup>
import { computed, ref, useId } from 'vue'

/**
 * Toggle chips for listed options plus an "Add other" field (D-042).
 * v-model: [{ code, label, custom }]
 */
const props = defineProps({
    options: { type: Array, default: () => [] }, // [{ code, label }]
    addLabel: { type: String, default: 'Add other' },
    addPlaceholder: { type: String, default: '' },
    groupLabel: { type: String, required: true },
    maxLength: { type: Number, default: 60 },
    describedBy: { type: String, default: undefined },
})
const model = defineModel({ type: Array, default: () => [] })

const otherText = ref('')
const otherError = ref('')
const inputId = `chip-other-${useId()}`

const selectedCodes = computed(() => new Set(model.value.filter((i) => !i.custom).map((i) => i.code)))
const customItems = computed(() => model.value.filter((i) => i.custom))

function toggle(option) {
    model.value = selectedCodes.value.has(option.code)
        ? model.value.filter((i) => i.custom || i.code !== option.code)
        : [...model.value, { code: option.code, label: option.label, custom: false }]
}

function addOther() {
    const label = otherText.value.trim()
    otherError.value = ''
    if (!label) return
    if (label.length > props.maxLength) {
        otherError.value = `Use ${props.maxLength} characters or fewer.`
        return
    }
    const exists = model.value.some((i) => i.label.toLowerCase() === label.toLowerCase())
    if (exists) {
        otherError.value = 'Already added.'
        return
    }
    model.value = [...model.value, { code: 'other', label, custom: true }]
    otherText.value = ''
}

function remove(item) {
    model.value = model.value.filter((i) => i !== item)
}
</script>

<template>
    <div class="chip-select">
        <div v-if="options.length" class="chip-row" role="group" :aria-label="groupLabel" :aria-describedby="describedBy">
            <button v-for="option in options" :key="option.code" type="button" class="chip"
                :class="{ 'is-on': selectedCodes.has(option.code) }" :aria-pressed="selectedCodes.has(option.code)"
                @click="toggle(option)">
                <i v-if="selectedCodes.has(option.code)" class="pi pi-check" aria-hidden="true"></i>
                {{ option.label }}
            </button>
        </div>

        <ul v-if="customItems.length" class="chip-row chip-row--custom" :aria-label="`Added ${groupLabel.toLowerCase()}`">
            <li v-for="item in customItems" :key="item.label" class="chip is-on">
                {{ item.label }}
                <button type="button" class="chip__remove" :aria-label="`Remove ${item.label}`" @click="remove(item)">
                    <i class="pi pi-times" aria-hidden="true"></i>
                </button>
            </li>
        </ul>

        <div class="chip-add">
            <label class="sr-only" :for="inputId">{{ addLabel }}</label>
            <input :id="inputId" v-model="otherText" type="text" :placeholder="addPlaceholder || addLabel"
                :aria-invalid="Boolean(otherError)" :aria-describedby="otherError ? `${inputId}-error` : undefined"
                @input="otherError = ''" @keydown.enter.prevent="addOther">
            <button type="button" class="secondary" @click="addOther">
                <i class="pi pi-plus" aria-hidden="true"></i>
                Add
            </button>
        </div>
        <p v-if="otherError" :id="`${inputId}-error`" class="chip-error" role="alert">{{ otherError }}</p>
    </div>
</template>

<style scoped>
.chip-select {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    min-width: 0;
    gap: 0.75rem;
}

.chip-row {
    display: flex;
    flex-wrap: wrap;
    gap: 0.5rem;
    margin: 0;
    padding: 0;
    list-style: none;
}

.chip {
    display: inline-flex;
    align-items: center;
    gap: 0.375rem;
    min-height: 40px;
    padding: 0.375rem 0.875rem;
    border: 1px solid var(--rp-field-border);
    border-radius: 999px;
    color: var(--rp-ink);
    background: var(--glass-field-bg);
    font-size: 0.9375rem;
    font-weight: 500;
    transition: background-color 160ms ease, border-color 160ms ease;
}

.chip:hover {
    border-color: var(--rp-lavender-strong);
}

.chip.is-on {
    border-color: var(--rp-lavender-strong);
    color: var(--rp-lavender-strong);
    background: var(--rp-lavender-soft);
    font-weight: 650;
}

.chip .pi-check {
    font-size: 0.75rem;
}

.chip__remove {
    display: inline-grid;
    width: 28px;
    height: 28px;
    margin-right: -0.5rem;
    place-items: center;
    padding: 0;
    border: 0;
    border-radius: 50%;
    color: inherit;
    background: transparent;
}

.chip__remove:hover {
    background: rgb(106 82 158 / 15%);
}

.chip__remove .pi {
    font-size: 0.75rem;
}

.chip-add {
    display: flex;
    gap: 0.5rem;
}

.chip-add input {
    flex: 1;
    min-width: 0;
    min-height: 44px;
    padding: 0.5rem 0.875rem;
    border: 1px solid var(--rp-field-border);
    border-radius: 12px;
    color: var(--rp-ink);
    background: var(--glass-field-bg);
}

.chip-add input:focus-visible {
    outline: none;
    border-color: var(--rp-lavender-strong);
    box-shadow: 0 0 0 3px rgb(106 82 158 / 25%);
}

.chip-error {
    margin: 0;
    color: var(--avoid-ink);
    font-size: 0.875rem;
}
</style>
