<script setup>
import { h } from 'vue'

/**
 * Renders the parsed Markdown subset (services/learn/markdown.js) as elements. Text is always set as
 * text, so HTML inside an article file is never run. Outside links open in a new tab.
 * `headingLevel` shifts "##" to h2 (article page) or h3 (inside a dialog that has its own h2).
 */
const props = defineProps({
    blocks: { type: Array, required: true },
    headingLevel: { type: Number, default: 2 },
})

function inline(x, key) {
    if (x.type === 'strong') return h('strong', { key }, x.value)
    if (x.type === 'link')
        return h('a', { key, href: x.href, target: '_blank', rel: 'noopener noreferrer' }, [x.text, h('span', { class: 'sr-only' }, ' (opens in a new tab)')])
    return x.value
}
const inlines = (xs) => xs.map(inline)

function Body() {
    return props.blocks.map((b, i) => {
        if (b.type === 'h2') return h(`h${props.headingLevel}`, { key: i, class: 'md__h2' }, b.text)
        if (b.type === 'h3') return h(`h${props.headingLevel + 1}`, { key: i, class: 'md__h3' }, b.text)
        if (b.type === 'ul' || b.type === 'ol') return h(b.type, { key: i, class: 'md__list' }, b.items.map((it, j) => h('li', { key: j }, inlines(it))))
        return h('p', { key: i, class: 'md__p' }, inlines(b.inlines))
    })
}
</script>

<template>
    <div class="md">
        <Body />
    </div>
</template>

<style scoped>
.md {
    display: grid;
    gap: 0.75rem;
    max-width: 42rem;
    line-height: 1.65;
}

.md :deep(.md__h2) {
    margin: 1rem 0 0;
    font-size: clamp(1.125rem, 1.05rem + 0.3vw, 1.3rem);
}

.md :deep(.md__h2:first-child) {
    margin-top: 0;
}

.md :deep(.md__h3) {
    margin: 0.5rem 0 0;
    font-size: 1.0625rem;
}

.md :deep(.md__p),
.md :deep(.md__list) {
    margin: 0;
}

.md :deep(.md__list) {
    display: grid;
    gap: 0.375rem;
    padding-left: 1.25rem;
}

.md :deep(a) {
    color: var(--rp-lavender-strong);
    font-weight: 600;
    overflow-wrap: anywhere;
}
</style>
