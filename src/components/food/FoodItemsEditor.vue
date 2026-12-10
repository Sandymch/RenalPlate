<script setup>
import { formatKcal } from '../../utils/format.js'
import { nextTick } from 'vue'
import { tfdaUnitOptions } from '../../services/tfdaFoodCatalog.js'
import { lookupTfdaNutrition } from '../../api/index.js'
import { blankItem, onFieldEdited, confirmItemCheck, setEnergyText, setEnergyUnit, setExploreChanges } from '../../utils/foodDraft.js'
import { ENERGY_UNITS, kjToKcal, parseEnergyNumber, formatEnergyInput } from '../../utils/energyUnits.js'
import SuggestionPanel from './SuggestionPanel.vue'
import ExploreSourcePanel from './ExploreSourcePanel.vue'
import TfdaFoodMatch from './TfdaFoodMatch.vue'

/**
 * Review foods & portions: the editable food list shared by Manual Log, Food Photo and
 * Edit record (v0.1 §3, A-5, A-6). Each item has a name, amount, unit and optional energy
 * and protein. Empty means Not provided, which is different from 0.
 * Errors block (D-061); large numbers only ask "Is this right?".
 */
const items = defineModel('items', { type: Array, required: true })
defineProps({
    maxItems: { type: Number, default: Infinity },
    errors: { type: Object, default: () => ({}) }, // `items-${i}-${field}` -> message
    checks: { type: Object, default: () => ({}) }, // typing-mistake prompts, same keys
})

const fieldId = (item, field) => `food-${item.key}-${field}`
const err = (errors, i, field) => errors[`items-${i}-${field}`]

function edited(item, field) {
    if (item.tfda) {
        if (field === 'name') item.tfda.enabled = true
        if (field === 'energyKcal' || field === 'proteinG') item.tfda.manual[field] = true
    }
    onFieldEdited(item, field)
}

// energy box (D-093, D-094): typing is a value edit, switching the unit is not
function energyTyped(item, value) {
    setEnergyText(item, value)
    edited(item, 'energyKcal')
}
const energyUnitChanged = (item, unit) => setEnergyUnit(item, unit)

// an AI suggestion: keeping the suggested name or picking an alternative confirms it (DH-SPEC-002 §4.3)
function chooseName(item, name) {
    item.name = name
    item.nameConfirmed = true
    edited(item, 'name')
}

/** In kJ mode, show the approximate kcal equivalent. */
function savedKcal(item) {
    if (item.energyUnit !== 'kJ') return null
    const kj = parseEnergyNumber(item.energyText)
    return kj === null ? null : formatEnergyInput(kjToKcal(kj), 'kcal')
}

/** The large-value prompt, in the unit the user typed. */
function checkText(checks, item, i, field) {
    const text = err(checks, i, field)
    if (!text || field !== 'energyKcal' || item.energyUnit !== 'kJ') return text
    const kj = parseEnergyNumber(item.energyText)
    if (kj === null) return text
    return `${item.energyText.trim()} kJ (about ${formatKcal(kjToKcal(kj))} kcal) for one item is high. Is this right?`
}

function keepValue(item, field) {
    if (!item.confirmedChecks.includes(field)) item.confirmedChecks.push(field)
}

async function addItem() {
    const item = blankItem(items.value.at(-1)?.energyUnit) // same unit as the food above (D-094)
    items.value.push(item)
    await nextTick()
    document.getElementById(fieldId(item, 'name'))?.focus()
}

async function removeItem(index) {
    items.value.splice(index, 1)
    await nextTick()
    // keep focus in the list: the next item's name, or the add button
    const next = items.value[index] ?? items.value[index - 1]
    const target = next ? document.getElementById(`food-${next.key}-name`) : document.getElementById('add-food-item')
    target?.focus()
}

const describedBy = (item, i, field, errors, checks) => [
    err(errors, i, field) ? `${fieldId(item, field)}-error` : null,
    err(checks, i, field) ? `${fieldId(item, field)}-check` : null,
    field === 'energyKcal' && savedKcal(item) !== null ? `${fieldId(item, field)}-saved` : null,
    field === 'energyKcal' || field === 'proteinG' ? 'values-hint' : null,
].filter(Boolean).join(' ') || undefined
</script>

<template>
    <div class="items-editor">
        <p id="values-hint" class="items-editor__hint">
            Leave energy or protein empty if you don't know it. Empty shows as Not provided, which is different from 0.
        </p>

        <ol v-if="items.length" class="item-list">
            <li v-for="(item, i) in items" :key="item.key" class="item-card" :aria-labelledby="`${item.key}-title`">
                <div class="item-card__head">
                    <h3 :id="`${item.key}-title`" class="item-card__title">{{ item.name.trim() || `Food item ${i + 1}` }}</h3>
                    <span v-if="item.valueSource === 'demo_estimate'" class="tag tag--demo">Demo estimate</span>
                    <span v-if="item.ai" class="item-card__photo">From photo {{ item.ai.photoNumber }}</span>
                    <button class="remove-button" type="button" :aria-label="`Remove ${item.name.trim() || `food item ${i + 1}`}`"
                        @click="removeItem(i)">
                        <i class="pi pi-trash" aria-hidden="true"></i>
                        <span>Remove</span>
                    </button>
                </div>

                <SuggestionPanel v-if="item.ai" :item="item" :name-input-id="fieldId(item, 'name')"
                    :amount-input-id="fieldId(item, 'quantity')" @choose="(name) => chooseName(item, name)" />

                <ExploreSourcePanel v-if="item.explore" :item="item" :error="err(errors, i, 'exploreChanges')"
                    @answer="(a) => setExploreChanges(item, a)" />

                <div v-if="item.needsCheck" class="check-banner" role="status">
                    <i class="pi pi-info-circle" aria-hidden="true"></i>
                    <span>
                        {{ item.needsCheck === 'values'
                            ? 'The amount changed. Check that the energy and protein values match the new amount.'
                            : item.needsCheck === 'modified'
                                ? 'You changed this food. Check that the energy and protein values match what you ate.'
                                : 'Check this portion. The amount is a suggestion.' }}
                    </span>
                    <button class="secondary" type="button" @click="confirmItemCheck(item)">
                        {{ item.needsCheck === 'portion' ? 'Portion is right' : 'Values are right' }}
                    </button>
                </div>

                <div class="item-fields">
                    <div class="field field--name">
                        <label class="field-label" :for="fieldId(item, 'name')">Food name <span class="req" aria-hidden="true">*</span></label>
                        <input :id="fieldId(item, 'name')" v-model="item.name" type="text" autocomplete="off" required
                            :aria-invalid="Boolean(err(errors, i, 'name'))"
                            :aria-describedby="describedBy(item, i, 'name', errors, checks)"
                            @input="edited(item, 'name')">
                        <span v-if="err(errors, i, 'name')" :id="`${fieldId(item, 'name')}-error`" class="field-error">{{ err(errors, i, 'name') }}</span>
                        <TfdaFoodMatch v-if="lookupTfdaNutrition && !item.explore" :key="item.key" :item="item" />
                    </div>

                    <div class="field">
                        <label class="field-label" :for="fieldId(item, 'quantity')">Amount <span class="req" aria-hidden="true">*</span></label>
                        <input :id="fieldId(item, 'quantity')" v-model="item.quantity" type="text" inputmode="decimal" required
                            :aria-invalid="Boolean(err(errors, i, 'quantity'))"
                            :aria-describedby="describedBy(item, i, 'quantity', errors, checks)"
                            @input="edited(item, 'quantity')">
                        <span v-if="err(errors, i, 'quantity')" :id="`${fieldId(item, 'quantity')}-error`" class="field-error">{{ err(errors, i, 'quantity') }}</span>
                    </div>

                    <div class="field">
                        <label class="field-label" :for="fieldId(item, 'unit')">Unit <span class="req" aria-hidden="true">*</span></label>
                        <select :id="fieldId(item, 'unit')" v-model="item.unit" required
                            :aria-invalid="Boolean(err(errors, i, 'unit'))"
                            :aria-describedby="describedBy(item, i, 'unit', errors, checks)"
                            @change="edited(item, 'unit')">
                            <option value="" disabled>Choose</option>
                            <option v-for="u in tfdaUnitOptions(item, item.tfda?.food)" :key="u.code" :value="u.code">{{ u.label }}</option>
                        </select>
                        <span v-if="err(errors, i, 'unit')" :id="`${fieldId(item, 'unit')}-error`" class="field-error">{{ err(errors, i, 'unit') }}</span>
                    </div>

                    <div class="field field--energy">
                        <label class="field-label" :for="fieldId(item, 'energyKcal')">Energy <small>Optional</small></label>
                        <div class="energy-input">
                            <input :id="fieldId(item, 'energyKcal')" :value="item.energyText" type="text" inputmode="decimal"
                                placeholder="Not provided"
                                :aria-invalid="Boolean(err(errors, i, 'energyKcal'))"
                                :aria-describedby="describedBy(item, i, 'energyKcal', errors, checks)"
                                @input="energyTyped(item, $event.target.value)">
                            <select :id="fieldId(item, 'energyUnit')" :value="item.energyUnit" aria-label="Energy unit"
                                @change="energyUnitChanged(item, $event.target.value)">
                                <option v-for="u in ENERGY_UNITS" :key="u" :value="u">{{ u }}</option>
                            </select>
                        </div>
                        <span v-if="savedKcal(item) !== null && !err(errors, i, 'energyKcal')" :id="`${fieldId(item, 'energyKcal')}-saved`"
                            class="field-hint">About {{ savedKcal(item) }} kcal.</span>
                        <span v-if="err(errors, i, 'energyKcal')" :id="`${fieldId(item, 'energyKcal')}-error`" class="field-error">{{ err(errors, i, 'energyKcal') }}</span>
                    </div>

                    <div class="field field--protein">
                        <label class="field-label" :for="fieldId(item, 'proteinG')">Protein (g) <small>Optional</small></label>
                        <input :id="fieldId(item, 'proteinG')" v-model="item.proteinG" type="text" inputmode="decimal"
                            placeholder="Not provided"
                            :aria-invalid="Boolean(err(errors, i, 'proteinG'))"
                            :aria-describedby="describedBy(item, i, 'proteinG', errors, checks)"
                            @input="edited(item, 'proteinG')">
                        <span v-if="err(errors, i, 'proteinG')" :id="`${fieldId(item, 'proteinG')}-error`" class="field-error">{{ err(errors, i, 'proteinG') }}</span>
                    </div>
                </div>

                <!-- typing-mistake prompts (D-061): not errors, the user can keep the value -->
                <template v-for="field in ['quantity', 'energyKcal', 'proteinG']" :key="field">
                    <p v-if="err(checks, i, field)" :id="`${fieldId(item, field)}-check`" class="prompt">
                        <i class="pi pi-question-circle" aria-hidden="true"></i>
                        <span>{{ checkText(checks, item, i, field) }}</span>
                        <button class="link-button" type="button" @click="keepValue(item, field)">Yes, keep it</button>
                    </p>
                </template>
            </li>
        </ol>

        <div v-else class="items-empty">
            <p>No food items yet.</p>
        </div>

        <p v-if="errors.items" class="field-error" role="alert">{{ errors.items }}</p>

        <button id="add-food-item" class="secondary add-item" type="button"  :disabled="items.length >= maxItems" @click="addItem">
            <i class="pi pi-plus" aria-hidden="true"></i>
            Add food item
        </button>
    </div>
</template>

<style scoped>
.items-editor {
    display: grid;
    gap: 1rem;
}

.items-editor__hint {
    margin: 0;
    color: var(--rp-text);
    font-size: 0.9375rem;
}

.item-list {
    display: grid;
    gap: 0.875rem;
    margin: 0;
    padding: 0;
    list-style: none;
}

.item-card {
    display: grid;
    gap: 0.75rem;
    padding: 1rem;
    border: 1px solid rgb(255 255 255 / 90%);
    border-radius: 18px;
    background: rgb(255 255 255 / 78%);
    box-shadow: 0 4px 14px rgb(52 45 92 / 6%);
}

.item-card__head {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.5rem;
}

.item-card__photo {
    color: var(--rp-muted);
    font-size: 0.8125rem;
}

.item-card__title {
    flex: 1 1 12rem;
    min-width: 0;
    margin: 0;
    font-size: 1rem;
    overflow-wrap: anywhere;
}

.remove-button {
    display: inline-flex;
    align-items: center;
    gap: 0.375rem;
    min-height: 44px;
    padding: 0 0.75rem;
    border: 0;
    border-radius: 12px;
    color: var(--avoid-ink);
    background: transparent;
    font-weight: 650;
}

.remove-button:hover {
    background: var(--avoid-bg);
}

.remove-button .pi {
    font-size: 0.875rem;
}

.check-banner {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.5rem 0.75rem;
    padding: 0.625rem 0.875rem;
    border-radius: 14px;
    color: var(--caution-ink);
    background: var(--caution-bg);
    font-size: 0.9375rem;
}

.check-banner span {
    flex: 1 1 14rem;
}

.check-banner button {
    min-height: 40px;
}

.item-fields {
    display: grid;
    /* energy is wider: its box shares the column with the kcal / kJ selector (D-093) */
    grid-template-columns: minmax(0, 1fr) minmax(0, 1fr) minmax(0, 1.6fr) minmax(0, 1fr);
    gap: 0.75rem 1rem;
}

.field {
    min-width: 0;
}

.field--name {
    grid-column: 1 / -1;
}

input,
select {
    width: 100%;
    min-width: 0;
    min-height: 46px;
    padding: 0.625rem 0.875rem;
    border: 1px solid var(--rp-field-border);
    border-radius: 12px;
    color: var(--rp-ink);
    background-color: var(--glass-field-bg);
}

.energy-input {
    display: flex;
    min-width: 0;
}

.energy-input input {
    flex: 1 1 auto;
    border-top-right-radius: 0;
    border-bottom-right-radius: 0;
}

.energy-input select {
    flex: 0 0 4.75rem;
    width: 4.75rem;
    margin-left: -1px;
    padding-right: 0.5rem;
    padding-left: 0.625rem;
    border-top-left-radius: 0;
    border-bottom-left-radius: 0;
}

.energy-input input:focus-visible,
.energy-input select:focus-visible {
    position: relative;
    z-index: 1;
}

input::placeholder {
    color: var(--rp-muted);
    font-style: italic;
}

input:focus-visible,
select:focus-visible {
    outline: none;
    border-color: var(--rp-lavender-strong);
    box-shadow: 0 0 0 3px rgb(106 82 158 / 25%);
}

[aria-invalid="true"] {
    border-color: var(--avoid-ink);
}

.field-error {
    margin: 0;
}

.prompt {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.25rem 0.5rem;
    margin: 0;
    color: var(--rp-ink);
    font-size: 0.9375rem;
}

.prompt .pi {
    color: var(--rp-lavender-strong);
}

.link-button {
    min-height: 40px;
    padding: 0 0.25rem;
}

.items-empty {
    padding: 1.25rem;
    border: 1px dashed rgb(106 82 158 / 28%);
    border-radius: 16px;
    color: var(--rp-text);
    text-align: center;
}

.items-empty p {
    margin: 0;
}

.add-item {
    justify-self: start;
}

/* below about 760px four columns cut off "Not provided": two columns, energy and protein a row each */
@media (max-width: 760px) {
    .item-fields {
        grid-template-columns: repeat(2, minmax(0, 1fr));
    }

    .field--energy,
    .field--protein {
        grid-column: 1 / -1;
    }
}

@media (max-width: 640px) {

    input,
    select {
        padding-inline: 0.625rem;
    }

    input::placeholder {
        font-size: 0.9375rem;
    }
}

@media (max-width: 360px) {
    .item-fields {
        grid-template-columns: minmax(0, 1fr);
    }
}
</style>
