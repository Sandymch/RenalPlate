<script setup>
import { computed, ref } from 'vue'
import { addDays } from '../../utils/dates.js'
import { formatLongDate, formatShortDate } from '../../utils/format.js'

/**
 * Compact date navigation for the Food Log (DH-FL-002 §3).
 * Previous day, the selected date (opens the native date picker), next day, and
 * "Today" when another day is shown. Dates are local calendar dates (D-073);
 * no future dates (D-066); past dates have no limit.
 */
const props = defineProps({
    date: { type: String, required: true }, // 'YYYY-MM-DD'
    today: { type: String, required: true },
})
const emit = defineEmits(['change'])

const picker = ref(null)
const isToday = computed(() => props.date === props.today)
const label = computed(() => formatLongDate(props.date))
const shortLabel = computed(() => formatShortDate(props.date))

function openPicker() {
    const input = picker.value
    if (!input) return
    try {
        input.showPicker()
    } catch {
        // older browsers: the input itself is focusable and opens on click
        input.focus()
        input.click()
    }
}

function onPicked(event) {
    const value = event.target.value
    if (value && value <= props.today) emit('change', value)
}
</script>

<template>
    <nav class="date-nav" aria-label="Food Log date">
        <button class="date-nav__step" type="button" aria-label="Previous day" @click="emit('change', addDays(date, -1))">
            <i class="pi pi-chevron-left" aria-hidden="true"></i>
        </button>

        <div class="date-nav__current">
            <button class="date-nav__date" type="button" :aria-label="`Change date. Showing ${label}`" @click="openPicker">
                <i class="pi pi-calendar" aria-hidden="true"></i>
                <span class="date-nav__label date-nav__label--long" aria-live="polite">{{ label }}</span>
                <span class="date-nav__label date-nav__label--short" aria-hidden="true">{{ shortLabel }}</span>
            </button>
            <input ref="picker" class="date-nav__input" type="date" tabindex="-1" aria-hidden="true"
                :value="date" :max="today" @change="onPicked">
        </div>

        <button class="date-nav__step" type="button" aria-label="Next day" :disabled="isToday"
            @click="emit('change', addDays(date, 1))">
            <i class="pi pi-chevron-right" aria-hidden="true"></i>
        </button>

        <span v-if="isToday" class="date-nav__today">Today</span>
        <button v-else class="date-nav__back" type="button" @click="emit('change', today)">Today</button>
    </nav>
</template>

<style scoped>
.date-nav {
    display: inline-flex;
    align-items: center;
    gap: 0.25rem;
    max-width: 100%;
    padding: 0.25rem;
    border: 1px solid var(--glass-border);
    border-radius: 999px;
    background: var(--glass-nav-bg);
    box-shadow: 0 4px 14px rgb(52 45 92 / 8%);
}

.date-nav__step {
    display: grid;
    flex: none;
    width: 44px;
    height: 44px;
    place-items: center;
    border: 0;
    border-radius: 999px;
    color: var(--rp-lavender-strong);
    background: transparent;
}

.date-nav__step:hover:not(:disabled) {
    background: var(--rp-lavender-soft);
}

.date-nav__current {
    position: relative;
    min-width: 0;
}

.date-nav__date {
    display: inline-flex;
    align-items: center;
    gap: 0.5rem;
    min-height: 44px;
    max-width: 100%;
    padding: 0 0.875rem;
    border: 0;
    border-radius: 999px;
    color: var(--rp-ink);
    background: var(--rp-white);
    font-family: var(--font-display);
    font-weight: 650;
    white-space: nowrap;
}

.date-nav__date .pi {
    color: var(--rp-lavender-strong);
    font-size: 0.875rem;
}

.date-nav__label {
    overflow: hidden;
    text-overflow: ellipsis;
}

.date-nav__label--short {
    display: none;
}

/* kept in the layout (showPicker needs a rendered input) but invisible and under the button */
.date-nav__input {
    position: absolute;
    inset: auto 0 0;
    width: 100%;
    height: 1px;
    padding: 0;
    border: 0;
    opacity: 0;
    pointer-events: none;
}

.date-nav__today,
.date-nav__back {
    flex: none;
    min-height: 32px;
    margin: 0 0.375rem 0 0.125rem;
    padding: 0.25rem 0.75rem;
    border-radius: 999px;
    font-size: 0.8125rem;
    font-weight: 650;
}

.date-nav__today {
    display: inline-flex;
    align-items: center;
    color: var(--rp-lavender-strong);
    background: var(--rp-lavender-soft);
}

.date-nav__back {
    min-height: 44px;
    border: 1px solid rgb(106 82 158 / 28%);
    color: var(--rp-lavender-strong);
    background: var(--rp-white);
}

@media (max-width: 520px) {
    .date-nav {
        display: flex;
        width: 100%;
    }

    .date-nav__current {
        flex: 1;
    }

    /* the long label stays for screen readers; the short one is what fits on screen */
    .date-nav__label--long {
        position: absolute;
        width: 1px;
        height: 1px;
        overflow: hidden;
        clip: rect(0 0 0 0);
        white-space: nowrap;
    }

    .date-nav__label--short {
        display: inline;
    }

    .date-nav__date {
        justify-content: center;
        width: 100%;
        padding: 0 0.5rem;
        font-size: 0.9375rem;
    }
}

@media (max-width: 360px) {
    .date-nav__date .pi {
        display: none;
    }

    .date-nav__date {
        padding: 0 0.25rem;
    }

    .date-nav__today,
    .date-nav__back {
        margin-inline-end: 0.125rem;
        padding-inline: 0.5rem;
    }
}
</style>
