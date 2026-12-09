<script setup>
import { computed } from 'vue'
import { canRetry, failureText } from '../../services/recognition/index.js'

/**
 * Per-photo analysis status (DH-SPEC-001 §9.2 to §9.7; D-133). Each photo is a separate request,
 * so each line shows its real state: no percentages. Used as the waiting screen on the Photos
 * step and as a compact strip above the food list while photos are still analysed or failed.
 */
const props = defineProps({
    photos: { type: Array, required: true }, // [{ id, url }]
    statuses: { type: Object, required: true }, // photoId -> { state, kind?, count? }
    live: { type: Boolean, default: false },
    running: { type: Boolean, default: false },
    compact: { type: Boolean, default: false },
})
const emit = defineEmits(['cancel', 'retry', 'manual', 'edit-photos'])

const lines = computed(() => props.photos
    .map((photo, i) => ({ photo, number: i + 1, status: props.statuses[photo.id] }))
    .filter((l) => l.status))
const ready = computed(() => lines.value.filter((l) => l.status.state === 'ready').length)
const failed = computed(() => lines.value.filter((l) => l.status.state === 'failed'))
const pending = computed(() => lines.value.some((l) => ['waiting', 'analysing'].includes(l.status.state)))
const allFailed = computed(() => !props.running && lines.value.length > 0 && failed.value.length === lines.value.length)
const allNoFood = computed(() => allFailed.value && failed.value.every((l) => l.status.kind === 'no-food'))

const heading = computed(() => {
    if (allNoFood.value) return 'No food detected'
    if (allFailed.value) return lines.value.length === 1 ? 'We couldn’t finish analysing this photo' : 'We couldn’t finish analysing these photos'
    if (pending.value && ready.value > 0) return 'Some suggestions are ready'
    if (pending.value) return lines.value.length === 1 ? 'Looking at your food photo' : 'Looking at your food photos'
    return 'Photo analysis'
})

const STATE_TEXT = { waiting: 'Waiting', analysing: 'Analysing photo', ready: 'Suggestions ready', failed: 'Unable to analyse', cancelled: 'Not analysed' }
function stateText(status) {
    if (status.kind === 'no-food') return 'No food detected'
    if (status.state === 'ready') return status.count === 1 ? 'Suggestions ready · 1 food' : `Suggestions ready · ${status.count} foods`
    return STATE_TEXT[status.state] ?? ''
}
</script>

<template>
    <section :class="['analysis', { 'analysis--compact': compact }]" aria-labelledby="analysis-heading">
        <h3 id="analysis-heading" class="analysis__heading">{{ heading }}</h3>
        <template v-if="!compact && pending && ready === 0">
            <p>We’re checking the photo for possible foods and portions. {{ live ? 'Live analysis can take several minutes.' : 'This may take a little while.' }}</p>
            <p class="analysis__support">You’ll be able to review and edit each suggestion before saving.</p>
            <p class="analysis__support">Protein and energy are not calculated from the photo.</p>
        </template>
        <p v-else-if="pending && ready > 0">You can review completed photos while the remaining photos are still being analysed.</p>
        <p v-else-if="allNoFood">Retake or upload a food photo, or log food manually.</p>
        <p v-else-if="allFailed">Try again, retake or upload a photo, or log food manually.</p>

        <ol class="analysis__list" aria-live="polite">
            <li v-for="l in lines" :key="l.photo.id" :class="['analysis__line', `is-${l.status.state}`]">
                <img v-if="l.photo.url" :src="l.photo.url" alt="" width="40" height="40">
                <span class="analysis__name">Photo {{ l.number }} of {{ photos.length }}</span>
                <span class="analysis__state">
                    <i v-if="l.status.state === 'analysing'" class="pi pi-spin pi-spinner" aria-hidden="true"></i>
                    <i v-else-if="l.status.state === 'ready'" class="pi pi-check" aria-hidden="true"></i>
                    {{ stateText(l.status) }}
                </span>
                <span v-if="l.status.state === 'failed' && l.status.kind !== 'no-food'" class="analysis__why">{{ failureText(l.status.kind) }}</span>
                <button v-if="!running && ((l.status.state === 'failed' && canRetry(l.status.kind)) || (live && l.status.state === 'cancelled'))" class="secondary analysis__retry" type="button"
                    :aria-label="`Try photo ${l.number} again`" @click="emit('retry', l.photo.id)">Try again</button>
            </li>
        </ol>

        <div class="analysis__actions">
            <p v-if="running && live" class="analysis__support">Stopping the wait may leave the current photo running on the server.</p>
            <button v-if="running" class="secondary" type="button" @click="emit('cancel')">{{ live ? 'Stop waiting' : 'Cancel analysis' }}</button>
            <button v-if="allFailed && !compact" class="secondary" type="button" @click="emit('edit-photos')">Retake or upload</button>
            <button v-if="allFailed" class="secondary" type="button" @click="emit('manual')">Log food manually</button>
        </div>
    </section>
</template>

<style scoped>
.analysis {
    display: grid;
    gap: 0.5rem;
    margin-top: 1rem;
    padding: 1rem 1.125rem;
    border: 1px solid rgb(106 82 158 / 20%);
    border-radius: 16px;
    background: rgb(255 255 255 / 60%);
}

.analysis--compact {
    margin: 0 0 1rem;
    padding: 0.75rem 0.875rem;
}

.analysis p {
    margin: 0;
    color: var(--rp-text);
}

.analysis__heading {
    margin: 0;
    font-size: 1.0625rem;
}

.analysis__support {
    font-size: 0.875rem;
}

.analysis__list {
    display: grid;
    gap: 0.5rem;
    margin: 0.25rem 0 0;
    padding: 0;
    list-style: none;
}

.analysis__line {
    display: grid;
    grid-template-columns: 40px minmax(0, 1fr) auto;
    align-items: center;
    gap: 0.125rem 0.75rem;
}

.analysis__line img {
    grid-row: 1 / span 3;
    align-self: start;
    border-radius: 8px;
    object-fit: cover;
}

.analysis__name,
.analysis__state,
.analysis__why {
    grid-column: 2;
}

.analysis__name {
    color: var(--rp-ink);
    font-weight: 650;
}

.analysis__state {
    color: var(--rp-text);
    font-size: 0.875rem;
}

.analysis__why {
    color: var(--rp-text);
    font-size: 0.8125rem;
}

.analysis__retry {
    grid-column: 3;
    grid-row: 1 / span 2;
    min-height: 44px;
}

.analysis__actions {
    display: flex;
    flex-wrap: wrap;
    gap: 0.5rem;
}

.analysis__actions button {
    min-height: 44px;
}

@media (max-width: 420px) {
    .analysis__line {
        grid-template-columns: 40px minmax(0, 1fr);
    }

    .analysis__retry {
        grid-column: 2;
        grid-row: auto;
        justify-self: start;
    }
}
</style>
