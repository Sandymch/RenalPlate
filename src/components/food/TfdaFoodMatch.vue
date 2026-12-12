<script setup>
import { computed, watch } from 'vue'
import { lookupTfdaNutrition } from '../../api/index.js'
import { matchTfdaFood, normalizeFoodName, tfdaVersion } from '../../services/tfdaFoodCatalog.js'
import { formatEnergyInput } from '../../utils/energyUnits.js'
import { markBasis, portionChanged } from '../../utils/foodDraft.js'
import { parseQuantity } from '../../utils/foodValidation.js'
import { formatGrams } from '../../utils/format.js'
import { nameConfirmed } from '../../utils/suggestions.js'

const props = defineProps({ item: { type: Object, required: true } })
const item = props.item
item.tfda ??= {
    enabled: !item.id,
    food: null,
    selection: null,
    manualQuery: null,
    manual: { energyKcal: item.energyKcal !== '', proteinG: item.proteinG !== '' },
    owned: {},
    pending: false,
    error: '',
    applied: '',
    edibleGrams: null,
}
const state = item.tfda
const foodName = computed(() => item.name)
const query = computed(() => normalizeFoodName(item.name))
const matches = computed(() => matchTfdaFood(item.name))
const eligible = computed(() => state.enabled && Boolean(query.value))
const manualMode = computed(() => state.manualQuery === query.value)
const match = computed(() => eligible.value && !manualMode.value
    ? matches.value.candidates.find(({ id }) => id === state.selection?.id && foodName.value === state.selection.name)
        ?? matches.value.exact
    : null)
const unsupported = computed(() => match.value && item.unit &&
    item.unit !== 'g' && !Object.hasOwn(match.value.portions ?? {}, item.unit))

function choose(food) {
    state.selection = { id: food.id, name: foodName.value }
    if (item.ai) item.nameConfirmed = true
}

function useManual() {
    state.owned = {}
    state.manualQuery = query.value
}

function useAutomatic() {
    state.manual = { energyKcal: false, proteinG: false }
    state.manualQuery = null
}

function clearAutoValues() {
    for (const field of ['energyKcal', 'proteinG']) {
        if (!state.owned[field] || state.manual[field]) continue
        item[field] = ''
        if (field === 'energyKcal') item.energyText = ''
    }
    state.owned = {}
    state.applied = ''
    state.edibleGrams = null
    if (item.needsCheck === 'values' && item.energyKcal === '' && item.proteinG === '') item.needsCheck = null
}

function requestForRow() {
    const food = match.value
    const { value } = parseQuantity(item.quantity)
    if (!food || !value || !item.unit || unsupported.value || !nameConfirmed(item) ||
        item.needsCheck === 'portion' || Object.values(state.manual).every(Boolean)) return null
    return { foodId: food.id, version: tfdaVersion, quantity: value, unit: item.unit }
}
const requestSignature = (request) => request ? JSON.stringify([foodName.value, request.foodId, request.quantity, request.unit]) : ''
const requestKey = computed(() => requestSignature(requestForRow()))

watch([foodName, match, requestKey], ([name, food, key], previous, onCleanup) => {
    const priorFood = state.food
    state.food = food
    if (state.applied && state.applied === key) return
    if (state.selection && state.selection.name !== name) state.selection = null
    if ((priorFood && food?.id !== priorFood.id) || (previous.length && name !== previous[0])) {
        if (Object.keys(state.owned).length && Object.keys(state.manual).some(
            (field) => state.manual[field] && item[field] !== '',
        )) item.needsCheck = 'modified'
    }
    state.error = ''
    clearAutoValues()
    if (!key) return

    const request = requestForRow()
    const grams = request.quantity * (food.portions?.[request.unit]?.grams ?? 1)
    let current = true
    state.pending = true
    const timer = setTimeout(async () => {
        try {
            const { data } = await lookupTfdaNutrition(request)
            if (!current || requestKey.value !== key) return
            if (data?.foodId !== request.foodId || data.version !== request.version ||
                data.quantity !== request.quantity || data.unit !== request.unit ||
                !Number.isFinite(data.edibleGrams) || !Number.isFinite(grams) ||
                Math.abs(data.edibleGrams - grams) > Number.EPSILON * Math.abs(grams) ||
                !['energyKcal', 'crudeProteinG'].every((field) =>
                    data.nutrition?.[field] === null ||
                    (Number.isFinite(data.nutrition?.[field]) && data.nutrition[field] >= 0))) {
                throw new Error('The catalog result could not be verified.')
            }
            const nutrients = { energyKcal: data.nutrition.energyKcal, proteinG: data.nutrition.crudeProteinG }
            const checkManualPortion = portionChanged(item) && Object.keys(nutrients).some(
                (field) => state.manual[field] && item[field] !== '',
            )
            for (const [field, value] of Object.entries(nutrients)) {
                if (state.manual[field]) continue
                item[field] = value === null ? '' : String(value)
                if (field === 'energyKcal') {
                    item.energyText = value !== null && item.energyUnit === 'kJ' ? formatEnergyInput(value, 'kJ') : item[field]
                }
                item.confirmedChecks = item.confirmedChecks.filter((check) => check !== field)
                state.owned[field] = true
            }
            if (!checkManualPortion && (item.needsCheck !== 'modified' || !Object.values(state.manual).some(Boolean))) {
                item.needsCheck = null
                markBasis(item)
            }
            state.applied = key
            state.edibleGrams = data.edibleGrams
        } catch (error) {
            if (current && requestKey.value === key) state.error = error?.message || 'Could not load catalog nutrition.'
        } finally {
            if (current) state.pending = false
        }
    }, 250)
    onCleanup(() => {
        current = false
        clearTimeout(timer)
        state.pending = false
    })
}, { immediate: true })
</script>

<template>
    <div v-if="eligible" class="tfda-match">
        <template v-if="manualMode">
            <p role="status">Manual nutrition entry.</p>
            <button type="button" class="link-button" @click="useAutomatic">Use automatic nutrition</button>
        </template>
        <template v-else-if="match">
            <p role="status">
                TFDA match <strong>{{ match.label }}</strong>
                <span v-if="state.pending"> · Calculating…</span>
                <span v-else-if="state.edibleGrams !== null && item.unit !== 'g'">
                    · About {{ formatGrams(state.edibleGrams) }} g edible weight
                </span>
            </p>
            <p v-if="unsupported">Choose a documented unit to calculate, or enter nutrition manually.</p>
            <p v-if="state.error" role="alert">{{ state.error }} You can enter nutrition manually.</p>
            <button type="button" class="link-button" @click="useManual">
                Use manual values
            </button>
        </template>
        <div v-else-if="matches.candidates.length" role="group" aria-label="Confirm TFDA food match">
            <p>Choose the catalog food that matches what you ate.</p>
            <button v-for="food in matches.candidates" :key="food.id" type="button" class="secondary" @click="choose(food)">
                {{ food.label }}
            </button>
            <button type="button" class="link-button" @click="useManual">Use manual values</button>
        </div>
        <p v-else role="status">No TFDA match. You can enter nutrition manually.</p>
    </div>
</template>

<style scoped>
.tfda-match {
    color: var(--rp-text);
    font-size: 0.875rem;
}

.tfda-match p {
    margin: 0.375rem 0;
}

.tfda-match button {
    margin: 0 0.375rem 0.375rem 0;
}
</style>
