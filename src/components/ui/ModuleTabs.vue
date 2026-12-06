<script setup>
import { nextTick, ref } from 'vue'

/**
 * Page-level tabs (DH-NG-006 §3). WAI-ARIA tabs pattern: one tab in the Tab order, arrow keys,
 * Home and End move between tabs and select them. The parent decides whether a change is
 * allowed (it may ask about unsaved changes first), so selecting emits `select` and the parent
 * updates `modelValue` when it accepts.
 */
const props = defineProps({
    tabs: { type: Array, required: true }, // [{ key, label, icon }]
    modelValue: { type: String, required: true },
    label: { type: String, required: true },
    idPrefix: { type: String, required: true },
})
const emit = defineEmits(['select'])
const buttons = ref([])

const tabId = (key) => `${props.idPrefix}-tab-${key}`
const panelId = (key) => `${props.idPrefix}-panel-${key}`

async function move(index) {
    const i = (index + props.tabs.length) % props.tabs.length
    emit('select', props.tabs[i].key)
    await nextTick()
    buttons.value[props.tabs.findIndex((t) => t.key === props.modelValue)]?.focus()
}

function onKey(event, index) {
    const keys = { ArrowRight: index + 1, ArrowLeft: index - 1, Home: 0, End: props.tabs.length - 1 }
    if (!(event.key in keys)) return
    event.preventDefault()
    move(keys[event.key])
}

defineExpose({ tabId, panelId })
</script>

<template>
    <div class="module-tabs" role="tablist" :aria-label="label">
        <button v-for="(tab, i) in tabs" :id="tabId(tab.key)" :key="tab.key" ref="buttons" type="button" role="tab"
            :class="['module-tabs__tab', { 'is-selected': modelValue === tab.key }]"
            :aria-selected="modelValue === tab.key ? 'true' : 'false'" :aria-controls="panelId(tab.key)"
            :tabindex="modelValue === tab.key ? 0 : -1"
            @click="emit('select', tab.key)" @keydown="onKey($event, i)">
            <i v-if="tab.icon" :class="['pi', tab.icon]" aria-hidden="true"></i>
            <span>{{ tab.label }}</span>
        </button>
    </div>
</template>

<style scoped>
.module-tabs {
    display: inline-flex;
    flex-wrap: wrap;
    gap: 0.25rem;
    padding: 0.25rem;
    border: 1px solid rgb(255 255 255 / 85%);
    border-radius: 16px;
    background: rgb(255 255 255 / 55%);
    box-shadow: 0 2px 10px rgb(52 45 92 / 6%);
}

.module-tabs__tab {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 0.5rem;
    min-height: 44px;
    padding: 0.5rem 1.125rem;
    border: 0;
    border-radius: 12px;
    color: var(--rp-text);
    background: transparent;
    box-shadow: none;
    font-weight: 650;
    white-space: nowrap;
    cursor: pointer;
}

.module-tabs__tab .pi {
    font-size: 0.875rem;
}

.module-tabs__tab:hover {
    color: var(--rp-ink);
    background: rgb(255 255 255 / 75%);
}

.module-tabs__tab.is-selected {
    color: #ffffff;
    background: var(--rp-lavender-strong);
    box-shadow: 0 4px 12px rgb(106 82 158 / 22%);
}

.module-tabs__tab:focus-visible {
    outline: 2px solid var(--rp-lavender-strong);
    outline-offset: 2px;
}

/* narrow screens: two rows of two, labels never squeezed */
@media (max-width: 560px) {
    .module-tabs {
        display: grid;
        grid-template-columns: repeat(2, minmax(0, 1fr));
        width: 100%;
    }

    .module-tabs__tab {
        padding-inline: 0.5rem;
    }
}
</style>
