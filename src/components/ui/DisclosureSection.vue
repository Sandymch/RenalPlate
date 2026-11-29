<script setup>
/**
 * An expandable section with a real heading (UX-REC-REFINE-001 §4). The heading holds a button
 * with aria-expanded and aria-controls, so screen readers announce "collapsed" or "expanded" and
 * the section stays in the heading outline. Content stays in the page when closed (hidden), so
 * nothing is removed, only folded away.
 */
import { nextTick, ref, useId } from 'vue'

const props = defineProps({
    title: { type: String, required: true },
    hint: { type: String, default: '' }, // short summary shown next to the title, e.g. "4 steps"
    level: { type: Number, default: 2 },
    open: { type: Boolean, default: false },
})
const expanded = ref(props.open)
const id = useId()

// for links elsewhere on the page ("More nutrition details"): open, bring into view, move focus here
async function openAndFocus() {
    expanded.value = true
    await nextTick()
    const button = document.getElementById(`${id}-button`)
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    button?.scrollIntoView({ block: 'start', behavior: reduce ? 'auto' : 'smooth' })
    button?.focus({ preventScroll: true })
}
defineExpose({ openAndFocus })
</script>

<template>
    <section class="disclosure" :class="{ 'is-open': expanded }">
        <component :is="`h${level}`" class="disclosure__heading">
            <button :id="`${id}-button`" type="button" class="disclosure__button" :aria-expanded="expanded ? 'true' : 'false'"
                :aria-controls="`${id}-panel`" @click="expanded = !expanded">
                <span class="disclosure__text">
                    <span class="disclosure__title">{{ title }}</span>
                    <span v-if="hint" class="disclosure__hint">{{ hint }}</span>
                </span>
                <i class="pi pi-chevron-down disclosure__icon" aria-hidden="true"></i>
            </button>
        </component>
        <div v-show="expanded" :id="`${id}-panel`" class="disclosure__panel" role="region" :aria-labelledby="`${id}-button`">
            <slot />
        </div>
    </section>
</template>

<style scoped>
.disclosure__heading {
    margin: 0;
    font-size: 1rem;
}

.disclosure__button {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    width: 100%;
    min-height: 48px;
    padding: 0.625rem 0.25rem;
    border: 0;
    border-radius: 10px;
    color: var(--rp-ink);
    background: none;
    font: inherit;
    font-weight: 650;
    text-align: start;
    cursor: pointer;
}

.disclosure__button:hover {
    background: rgb(233 225 250 / 35%);
}

.disclosure__button:focus-visible {
    outline: 3px solid rgb(106 82 158 / 45%);
    outline-offset: 2px;
}

.disclosure__text {
    display: flex;
    flex: 1 1 auto;
    flex-wrap: wrap;
    align-items: baseline;
    justify-content: space-between;
    gap: 0 0.75rem;
    min-width: 0;
}

.disclosure__title {
    overflow-wrap: anywhere;
}

.disclosure__hint {
    color: var(--rp-muted);
    font-size: 0.875rem;
    font-weight: 500;
}

.disclosure__icon {
    flex: none;
    color: var(--rp-lavender-strong);
    font-size: 0.875rem;
    transition: transform 150ms ease;
}

.is-open .disclosure__icon {
    transform: rotate(180deg);
}

.disclosure__panel {
    display: grid;
    gap: 0.75rem;
    padding: 0.25rem 0.25rem 1rem;
}

@media (prefers-reduced-motion: reduce) {
    .disclosure__icon {
        transition: none;
    }
}
</style>
