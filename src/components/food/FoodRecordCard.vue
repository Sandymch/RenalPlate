<script setup>
import { foodRecordApi } from '../../api/index.js'
import { PHOTOS_NOT_AVAILABLE } from '../../config/storageCopy.js'
import { computed } from 'vue'
import { recordTotals } from '../../services/foodTotals.js'
import { formatKcal, formatGrams, plural } from '../../utils/format.js'

/**
 * One saved food record in the Food Log (read view). No meal type and no eating time (A-1).
 * Photos: the mock phase keeps metadata only, so each photo shows a placeholder (D-075).
 */
const props = defineProps({
    record: { type: Object, required: true },
})

const totals = computed(() => recordTotals(props.record))
const method = computed(() => (props.record.method === 'photo'
    ? { icon: 'pi-camera', label: 'Food photo' }
    : { icon: 'pi-pencil', label: 'Manual log' }))

// a readable name for the record: its foods, not a meal type (A-1)
const title = computed(() => {
    const names = props.record.items.map((i) => i.name)
    return names.length > 2 ? `${names.slice(0, 2).join(', ')} and ${names.length - 2} more` : names.join(', ')
})

const value = (n, format, unit) => (typeof n === 'number' ? `${format(n)} ${unit}` : 'Not provided')
const photos = computed(() => props.record.photos ?? [])
const missingPhotos = computed(() => photos.value.filter((p) => !p.url).length)

// a nutrient with no known value at all is "not provided", never 0 (D-068)
function totalText(t, format, unit, word) {
    if (t.knownItems === 0) return `${word} not provided`
    return `${format(t.sum)} ${unit}${t.complete ? '' : ' (partial)'}`
}
</script>

<template>
    <article class="food-record" :aria-labelledby="`record-${record.id}-title`">
        <header class="food-record__head">
            <div class="food-record__heading">
                <h3 :id="`record-${record.id}-title`" class="food-record__title">{{ title }}</h3>
                <span class="food-record__method">
                    <i :class="['pi', method.icon]" aria-hidden="true"></i>
                    {{ method.label }} · {{ plural(record.items.length, 'item') }}
                </span>
            </div>
            <slot name="actions"></slot>
        </header>

        <p v-if="foodRecordApi && record.method === 'photo'" class="photo-strip__note">Photos were not kept with this record.</p>
        <ul v-else-if="photos.length" class="photo-strip" :aria-label="`${plural(photos.length, 'photo')}`">
            <li v-for="(photo, i) in photos" :key="photo.id" :class="photo.url ? 'photo-thumb' : 'photo-placeholder'">
                <img v-if="photo.url" :src="photo.url" :alt="`Food photo ${i + 1}`" width="64" height="64" loading="lazy">
                <i v-else class="pi pi-image" aria-hidden="true"></i>
            </li>
            <li v-if="missingPhotos" class="photo-strip__note">
                {{ missingPhotos === photos.length ? PHOTOS_NOT_AVAILABLE : 'Some photo previews are not available.' }}
            </li>
        </ul>

        <ul class="food-items">
            <li v-for="item in record.items" :key="item.id" class="food-item">
                <div class="food-item__main">
                    <span class="food-item__name">{{ item.name }}</span>
                    <span class="food-item__portion tabular">{{ item.quantity }} {{ item.unit }}</span>
                </div>
                <div class="food-item__values tabular">
                    <span :class="{ 'is-missing': item.energyKcal == null }">{{ value(item.energyKcal, formatKcal, 'kcal') }}</span>
                    <span :class="{ 'is-missing': item.proteinG == null }">{{ value(item.proteinG, formatGrams, 'g protein') }}</span>
                    <span v-if="item.valueSource === 'demo_estimate'" class="tag tag--demo">Demo estimate</span>
                </div>
            </li>
        </ul>

        <footer class="food-record__total tabular">
            <span>Record total</span>
            <span>{{ totalText(totals.energyKcal, formatKcal, 'kcal', 'energy') }} · {{ totalText(totals.proteinG, formatGrams, 'g protein', 'protein') }}</span>
        </footer>
    </article>
</template>

<style scoped>
.food-record {
    display: grid;
    gap: 0.75rem;
    padding: 0.875rem 1rem;
    border: 1px solid rgb(255 255 255 / 85%);
    border-radius: 16px;
    background: rgb(255 255 255 / 72%);
}

.food-record__head {
    display: flex;
    align-items: flex-start;
    gap: 0.5rem 0.75rem;
}

.food-record__heading {
    display: grid;
    flex: 1;
    gap: 0.125rem;
    min-width: 0;
}

.food-record__title {
    margin: 0;
    font-size: 1.0625rem;
    overflow-wrap: anywhere;
}

.food-record__method {
    display: inline-flex;
    align-items: center;
    gap: 0.375rem;
    color: var(--rp-muted);
    font-size: 0.8125rem;
}

.food-record__method .pi {
    font-size: 0.8125rem;
}

.photo-strip {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.5rem;
    margin: 0;
    padding: 0;
    list-style: none;
}

.photo-thumb img {
    display: block;
    width: 64px;
    height: 64px;
    border-radius: 12px;
    object-fit: cover;
    background: var(--unknown-bg);
}

.photo-placeholder {
    display: grid;
    width: 48px;
    height: 48px;
    place-items: center;
    border: 1px dashed var(--rp-field-border);
    border-radius: 12px;
    color: var(--rp-muted);
    background: var(--unknown-bg);
}

.photo-strip__note {
    color: var(--rp-muted);
    font-size: 0.8125rem;
}

.food-items {
    display: grid;
    gap: 0.5rem;
    margin: 0;
    padding: 0;
    list-style: none;
}

.food-item {
    display: flex;
    flex-wrap: wrap;
    justify-content: space-between;
    gap: 0.25rem 1rem;
    padding-bottom: 0.5rem;
    border-bottom: 1px solid var(--rp-border);
}

.food-item__main {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    gap: 0.25rem 0.625rem;
    min-width: 0;
}

.food-item__name {
    color: var(--rp-ink);
    font-weight: 650;
    overflow-wrap: anywhere;
}

.food-item__portion {
    color: var(--rp-text);
    font-size: 0.9375rem;
}

.food-item__values {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.25rem 0.75rem;
    color: var(--rp-text);
    font-size: 0.9375rem;
}

.is-missing {
    color: var(--unknown-ink);
    font-style: italic;
}

.food-record__total {
    display: flex;
    flex-wrap: wrap;
    justify-content: space-between;
    gap: 0.25rem 1rem;
    color: var(--rp-ink);
    font-size: 0.9375rem;
    font-weight: 650;
}
</style>
