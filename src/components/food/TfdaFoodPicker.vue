<script setup>
import { computed, onBeforeUnmount, ref } from 'vue'
import catalog from '../../../backend/data/tfda_first_batch.json'
import { lookupTfdaNutrition } from '../../api/index.js'
import { parseQuantity } from '../../utils/foodValidation.js'
import { formatGrams } from '../../utils/format.js'

const props = defineProps({ disabled: Boolean })
const emit = defineEmits(['apply'])
const options = catalog.items.filter((item) => item.approved && !item.metadataConflict &&
    !Object.values(item.nutritionStatus).includes('conflict'))
const foodId = ref('')
const quantity = ref('')
const unit = ref('g')
const food = computed(() => options.find(({ id }) => id === foodId.value))
const portions = computed(() => food.value?.portions ?? {})
const equivalentGrams = computed(() => {
    const { value } = parseQuantity(quantity.value)
    const grams = value * portions.value[unit.value]?.grams
    return Number.isFinite(grams) && grams > 0 ? grams : null
})
const loading = ref(false)
const error = ref('')
let active = true
onBeforeUnmount(() => { active = false })

async function apply() {
    if (loading.value || props.disabled) return
    error.value = ''
    const item = food.value
    if (!item) {
        error.value = 'Choose a catalog food.'
        return
    }
    const { value, error: amountError } = parseQuantity(quantity.value)
    if (amountError) {
        error.value = amountError
        return
    }
    const expectedGrams = unit.value === 'g' ? value : equivalentGrams.value
    if (expectedGrams === null) {
        error.value = 'Choose a documented unit for this food.'
        return
    }
    const request = { foodId: item.id, version: catalog.source.version, quantity: value, unit: unit.value }
    loading.value = true
    try {
        const { data } = await lookupTfdaNutrition(request)
        if (data?.foodId !== request.foodId || data.version !== request.version ||
            data.quantity !== value || data.unit !== request.unit || data.edibleGrams !== expectedGrams ||
            !['energyKcal', 'crudeProteinG'].every((key) => data.nutrition?.[key] === null ||
                (Number.isFinite(data.nutrition?.[key]) && data.nutrition[key] >= 0))) {
            throw new Error('The nutrition result could not be verified.')
        }
        if (!active || props.disabled) return
        emit('apply', { ...data, name: item.label })
        foodId.value = ''
        quantity.value = ''
        unit.value = 'g'
    } catch (cause) {
        if (active) error.value = cause.message || 'Could not load the nutrition values.'
    } finally {
        if (active) loading.value = false
    }
}
</script>

<template>
    <details class="tfda-picker">
        <summary>Add from TFDA food catalog</summary>
        <div class="tfda-picker__fields">
            <label for="tfda-food">Catalog food</label>
            <select id="tfda-food" v-model="foodId" :disabled="disabled || loading" @change="unit = 'g'; error = ''">
                <option disabled value="">Choose a food</option>
                <option v-for="item in options" :key="item.id" :value="item.id">{{ item.label }}</option>
            </select>
            <label for="tfda-unit">Unit</label>
            <select id="tfda-unit" v-model="unit" :disabled="disabled || loading">
                <option value="g">Edible weight (g)</option>
                <option v-for="(portion, code) in portions" :key="code" :value="code">{{ portion.label }}</option>
            </select>
            <label for="tfda-quantity">Amount</label>
            <input id="tfda-quantity" v-model="quantity" inputmode="decimal" :disabled="disabled || loading" @keydown.enter.prevent="apply">
            <p v-if="equivalentGrams !== null" role="status">About {{ formatGrams(equivalentGrams) }} g edible weight.</p>
            <button class="secondary" type="button" :disabled="disabled || loading" @click="apply">
                {{ loading ? 'Loading nutrition…' : 'Confirm amount and add' }}
            </button>
            <p v-if="error" class="field-error" role="alert">{{ error }}</p>
        </div>
    </details>
</template>

<style scoped>
.tfda-picker {
    margin-bottom: 1rem;
    padding: 0.75rem;
    border: 1px solid var(--rp-field-border);
    border-radius: 12px;
}

.tfda-picker summary {
    cursor: pointer;
    font-weight: 650;
}

.tfda-picker__fields {
    display: grid;
    gap: 0.5rem;
    margin-top: 0.75rem;
}

.tfda-picker select,
.tfda-picker input {
    min-height: 44px;
    padding: 0.375rem 0.75rem;
    border: 1px solid var(--rp-field-border);
    border-radius: 12px;
    color: var(--rp-ink);
    background: var(--glass-field-bg);
}
</style>
