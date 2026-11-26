<script setup>
import { computed, nextTick, useId } from 'vue'
import { formatGrams } from '../../utils/format.js'
import { reviewState } from '../../utils/suggestions.js'

/**
 * One AI suggestion inside a food card (DH-SPEC-001 §10.2; DH-SPEC-002 §4; D-133).
 * Shows what the model proposed as context, lets the user keep the name, pick an alternative or
 * type their own, and shows a neutral grey status while something is unresolved. Nothing here
 * fills the amount or nutrients: the weight range is an estimate to read, not a value.
 */
const props = defineProps({
    item: { type: Object, required: true }, // draft item with an `ai` block
    nameInputId: { type: String, required: true },
    amountInputId: { type: String, required: true },
})
const uid = useId()

const ai = computed(() => props.item.ai)
const state = computed(() => reviewState(props.item))
const grams = computed(() => (ai.value.estimatedGrams
    ? `${formatGrams(ai.value.estimatedGrams.min)}–${formatGrams(ai.value.estimatedGrams.max)} g` : null))

// the parent owns the draft list; it sets the name and marks it confirmed
const emit = defineEmits(['choose'])
const choose = (name) => emit('choose', name)

async function focusChoices() {
    await nextTick()
    document.getElementById(`${uid}-keep`)?.focus()
}
const focusAmount = () => document.getElementById(props.amountInputId)?.focus()
</script>

<template>
    <div class="suggestion" role="group" :aria-labelledby="`${uid}-title`">
        <p :id="`${uid}-title`" class="suggestion__title">
            <span class="tag tag--ai">AI suggestion · Photo {{ ai.photoNumber }}</span>
            <span v-if="state === 'name'" class="suggestion__status">Not yet confirmed</span>
            <span v-else class="suggestion__status suggestion__status--done">
                <i class="pi pi-check" aria-hidden="true"></i> Name confirmed
            </span>
        </p>

        <div v-if="state === 'name'" class="review-status" role="status">
            <p class="review-status__heading">Please confirm this food</p>
            <p>This is an AI suggestion. Check the name before adding it to your food record.</p>
            <button class="secondary review-status__action" type="button" @click="focusChoices">Review suggestion</button>
        </div>
        <div v-else-if="state === 'portion'" class="review-status" role="status">
            <p class="review-status__heading">Portion not confirmed</p>
            <p>Check the amount you want to record, if available.</p>
            <button class="secondary review-status__action" type="button" @click="focusAmount">Enter amount</button>
        </div>

        <div class="suggestion__names">
            <p class="suggestion__label">Suggested name: <strong>{{ ai.name }}</strong></p>
            <div class="suggestion__choices" role="group" :aria-label="`Name for the food from photo ${ai.photoNumber}`">
                <button :id="`${uid}-keep`" class="chip-button" type="button"
                    :aria-pressed="item.nameConfirmed && item.name.trim() === ai.name" @click="choose(ai.name)">
                    Keep suggested name
                </button>
                <button v-for="alt in ai.foodCandidates" :key="alt" class="chip-button" type="button"
                    :aria-pressed="item.name.trim() === alt" @click="choose(alt)">
                    Use “{{ alt }}”
                </button>
            </div>
            <p class="suggestion__hint">Or type a different name in Food name.</p>
        </div>

        <dl class="suggestion__facts">
            <div>
                <dt>Visible portion</dt>
                <dd>{{ ai.portionDescription }}</dd>
            </div>
            <div>
                <dt>Estimated edible weight</dt>
                <dd v-if="grams">{{ grams }} <span class="suggestion__estimate">AI estimate</span></dd>
                <dd v-else>No estimate from the photo.</dd>
            </div>
        </dl>
        <p class="suggestion__hint">Enter the amount you want to record below. The estimate is not filled in for you.</p>

        <details v-if="ai.portionUncertainty" class="suggestion__more">
            <summary>Why the portion may be uncertain</summary>
            <p>{{ ai.portionUncertainty }}</p>
        </details>
        <div v-if="ai.uncertainIngredients.length" class="suggestion__ingredients">
            <p class="suggestion__label">Ingredients to check</p>
            <ul>
                <li v-for="ing in ai.uncertainIngredients" :key="ing">{{ ing }}</li>
            </ul>
        </div>
    </div>
</template>

<style scoped>
.suggestion {
    display: grid;
    gap: 0.625rem;
    margin-bottom: 0.875rem;
    padding: 0.75rem 0.875rem;
    border: 1px dashed rgb(106 82 158 / 30%);
    border-radius: 14px;
    background: rgb(244 240 252 / 45%);
}

.suggestion p {
    margin: 0;
}

.suggestion__title {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.5rem;
}

.tag--ai {
    border: 1px solid rgb(106 82 158 / 30%);
    background: rgb(233 225 250 / 90%);
    color: var(--rp-ink);
}

.suggestion__status {
    color: var(--rp-text);
    font-size: 0.8125rem;
    font-weight: 600;
}

.suggestion__status--done {
    color: var(--rp-muted);
}

.review-status {
    display: grid;
    gap: 0.375rem;
    padding: 0.625rem 0.75rem;
    border: 1px solid rgb(90 90 100 / 28%);
    border-radius: 12px;
    background: rgb(240 240 243 / 85%);
    color: var(--rp-text);
}

.review-status__heading {
    color: var(--rp-ink);
    font-weight: 700;
}

.review-status__action {
    justify-self: start;
    min-height: 44px;
}

.suggestion__label {
    color: var(--rp-text);
    font-size: 0.875rem;
}

.suggestion__choices {
    display: flex;
    flex-wrap: wrap;
    gap: 0.5rem;
    margin-top: 0.375rem;
}

.chip-button {
    min-height: 44px;
    padding: 0.375rem 0.875rem;
    border: 1px solid rgb(106 82 158 / 35%);
    border-radius: 999px;
    background: rgb(255 255 255 / 80%);
    color: var(--rp-ink);
    font: inherit;
    font-size: 0.875rem;
    cursor: pointer;
}

.chip-button[aria-pressed="true"] {
    border-color: var(--rp-lavender-strong);
    background: rgb(233 225 250 / 90%);
    font-weight: 650;
}

.chip-button:focus-visible {
    outline: 2px solid var(--rp-lavender-strong);
    outline-offset: 2px;
}

.suggestion__hint {
    color: var(--rp-muted);
    font-size: 0.8125rem;
}

.suggestion__facts {
    display: grid;
    gap: 0.375rem;
    margin: 0;
}

.suggestion__facts div {
    display: grid;
    grid-template-columns: minmax(8rem, 11rem) minmax(0, 1fr);
    gap: 0.5rem;
}

.suggestion__facts dt {
    color: var(--rp-muted);
    font-size: 0.875rem;
}

.suggestion__facts dd {
    margin: 0;
    color: var(--rp-ink);
    font-size: 0.875rem;
}

.suggestion__estimate {
    margin-left: 0.25rem;
    color: var(--rp-muted);
    font-size: 0.75rem;
    font-weight: 600;
}

.suggestion__more summary {
    min-height: 32px;
    color: var(--rp-lavender-strong);
    font-size: 0.875rem;
    font-weight: 650;
    cursor: pointer;
}

.suggestion__more p {
    margin-top: 0.25rem;
    color: var(--rp-text);
    font-size: 0.875rem;
}

.suggestion__ingredients ul {
    margin: 0.25rem 0 0;
    padding-left: 1.25rem;
    font-size: 0.875rem;
}

@media (max-width: 480px) {
    .suggestion__facts div {
        grid-template-columns: minmax(0, 1fr);
        gap: 0;
    }
}
</style>
