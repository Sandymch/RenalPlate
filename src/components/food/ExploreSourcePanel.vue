<script setup>
/**
 * A food added from Explore, inside its item card (DH-REC-001 §12; D-134; Phase REC-D).
 * Shows what one documented serving is, how the amount works, and asks whether the food was
 * changed. Answering "Yes" means the published values may no longer apply: the user checks or
 * changes them, or clears a value they do not know (it is then Not provided, never 0).
 */
import { computed } from 'vue'
import { formatGrams, formatKcal } from '../../utils/format.js'

const props = defineProps({
    item: { type: Object, required: true },
    error: { type: String, default: '' },
})
const emit = defineEmits(['answer'])

const ex = computed(() => props.item.explore)
const isRecipe = computed(() => ex.value.type === 'recipe')
const name = computed(() => `explore-changes-${props.item.key}`)
const question = computed(() => (isRecipe.value
    ? 'Did you make any changes to the ingredients?'
    : 'Did you eat it as it comes in the package?'))
// recipes use the approved wording; packaged snacks ask about what was actually eaten (§12.4)
const options = computed(() => (isRecipe.value
    ? [{ value: 'no', label: 'No, I followed the listed recipe.' }, { value: 'yes', label: 'Yes, I made changes.' }]
    : [{ value: 'no', label: 'Yes, as packaged.' }, { value: 'yes', label: 'No, I added or changed something.' }]))
</script>

<template>
    <div class="explore-source">
        <p class="explore-source__from">
            <i class="pi pi-compass" aria-hidden="true"></i>
            <span>From Explore</span>
            <span v-if="ex.sample" class="tag tag--demo">Sample</span>
        </p>
        <p class="explore-source__serving">
            One serving is {{ ex.servingDescription }}:
            <strong class="tabular">{{ formatGrams(ex.proteinG) }} g protein</strong> and
            <strong class="tabular">{{ formatKcal(ex.energyKcal) }} kcal</strong>.
        </p>
        <p class="explore-source__hint">Set the amount to the number of servings you ate, for example 0.5 or 2. Energy and protein follow the amount while the unit is "serving".</p>

        <fieldset class="explore-source__question" :aria-describedby="error ? `${name}-error` : undefined">
            <legend>{{ question }} <span class="req" aria-hidden="true">*</span></legend>
            <label v-for="(o, k) in options" :key="o.value" class="radio-row">
                <input type="radio" :name="name" :value="o.value" :checked="ex.changes === o.value"
                    :aria-invalid="error && k === 0 ? 'true' : undefined" @change="emit('answer', o.value)">
                <span>{{ o.label }}</span>
            </label>
            <p :id="`${name}-error`" class="field-error" aria-live="polite">{{ error }}</p>
        </fieldset>

        <p v-if="ex.changes === 'yes'" class="explore-source__changed" role="status">
            The published nutrition values may no longer apply to what you ate. Check the energy and protein below and change
            them if you know the right amounts. Clear a value you don't know: it is saved as Not provided, not as 0.
        </p>
    </div>
</template>

<style scoped>
.explore-source {
    display: grid;
    gap: 0.5rem;
    margin: 0.25rem 0 0.75rem;
    padding: 0.75rem 0.875rem;
    border: 1px solid rgb(128 103 178 / 30%);
    border-radius: 12px;
    background: rgb(233 225 250 / 45%);
}

.explore-source p {
    margin: 0;
}

.explore-source__from {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.375rem;
    color: var(--rp-lavender-strong);
    font-weight: 700;
}

.explore-source__serving {
    color: var(--rp-ink);
}

.explore-source__hint {
    color: var(--rp-muted);
    font-size: 0.875rem;
}

.explore-source__question {
    display: grid;
    gap: 0.375rem;
    min-width: 0;
    margin: 0.25rem 0 0;
    padding: 0;
    border: 0;
}

.explore-source__question legend {
    margin-bottom: 0.25rem;
    padding: 0;
    color: var(--rp-ink);
    font-weight: 650;
}

.radio-row {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    min-height: 44px;
    cursor: pointer;
}

.radio-row input {
    flex: none;
    width: 1.125rem;
    height: 1.125rem;
    margin: 0;
    accent-color: var(--rp-lavender-strong);
}

.field-error {
    margin: 0;
}

.field-error:empty {
    display: none;
}

.explore-source__changed {
    padding: 0.625rem 0.75rem;
    border-radius: 10px;
    color: var(--rp-text);
    background: rgb(240 240 243 / 90%);
}

@media (max-width: 480px) {
    .explore-source {
        padding: 0.625rem;
    }
}
</style>
