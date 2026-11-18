<script setup>
import { useId } from 'vue'

defineProps({
    icon: { type: String, default: '' },
    title: { type: String, required: true },
    subtitle: { type: String, default: '' },
})

const headingId = useId()
</script>

<template>
    <section class="glass-card glass" :aria-labelledby="headingId">
        <header class="glass-card__head">
            <span v-if="icon" class="icon-tile" aria-hidden="true">
                <i :class="['pi', icon]"></i>
            </span>
            <h2 :id="headingId" class="glass-card__title">{{ title }}</h2>
            <p v-if="subtitle" class="glass-card__subtitle">{{ subtitle }}</p>
            <div v-if="$slots.actions" class="glass-card__actions">
                <slot name="actions"></slot>
            </div>
        </header>

        <div class="glass-card__body">
            <slot></slot>
        </div>
    </section>
</template>

<style scoped>
.glass-card {
    padding: clamp(1.125rem, 2.4vw, 1.5rem);
}

/* icon | title | action on the first row; subtitle runs under title and action */
.glass-card__head {
    display: grid;
    grid-template-columns: auto minmax(0, 1fr) auto;
    grid-template-areas:
        "icon title actions"
        "icon subtitle actions";
    align-items: center;
    column-gap: 0.875rem;
    row-gap: 0.125rem;
}

.glass-card__head > .icon-tile {
    grid-area: icon;
    align-self: start;
}

.glass-card__title {
    grid-area: title;
    margin: 0;
    font-size: clamp(1.125rem, 1rem + 0.4vw, 1.25rem);
    font-weight: 700;
}

.glass-card__subtitle {
    grid-area: subtitle;
    margin: 0;
    color: var(--rp-muted);
    font-size: 0.875rem;
}

.glass-card__actions {
    grid-area: actions;
}

/* narrow screens: let the subtitle use the width under the action button */
@media (max-width: 520px) {
    .glass-card__head {
        grid-template-areas:
            "icon title actions"
            "icon subtitle subtitle";
    }
}

.glass-card__body {
    margin-top: 1.125rem;
}
</style>
