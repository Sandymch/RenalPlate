<script setup>
import { computed } from 'vue'
import MarkdownBody from './MarkdownBody.vue'
import ServingCards from './ServingCards.vue'
import ArticleSketch from './ArticleSketch.vue'
import { TOPICS, reviewLines, isDraftPreview } from '../../services/learn/index.js'
import { formatDate } from '../../utils/format.js'

/**
 * One Learn article (DH-SPEC-002 §5.3 to §5.5): title, body, sources, review records. The summary is
 * the preview on cards (the quick answer's first sentence, D-158), so it isn't repeated here.
 * Used by the article page and by the dialog that opens from Food Review, so both read the same.
 * Shows only what the article file records: no source, date or review is ever filled in here.
 */
const props = defineProps({
    article: { type: Object, required: true },
    titleId: { type: String, required: true },
    level: { type: Number, default: 1 }, // 1 on its own page, 2 inside a dialog
})

const topic = computed(() => TOPICS.find((t) => t.key === props.article.topic)?.label)
const reviews = computed(() => reviewLines(props.article))
const sub = computed(() => `h${props.level + 1}`)
const draft = computed(() => isDraftPreview(props.article))

// order: Quick answer, then the serving cards or the small drawings (if any), then the rest (LEARN-HUB-001, D-158)
const split = computed(() => {
    const blocks = props.article.blocks ?? []
    const next = blocks.findIndex((b, i) => i > 0 && b.type === 'h2')
    return next < 0 ? [blocks, []] : [blocks.slice(0, next), blocks.slice(next)]
})
</script>

<template>
    <div class="article">
        <header class="article__head">
            <p class="eyebrow">{{ topic }} · {{ article.readingMinutes }} min read</p>
            <div class="article__title-row">
                <component :is="`h${level}`" :id="titleId" class="article__title">{{ article.title }}</component>
                <span v-if="draft" class="draft-badge">Draft — Pending Clinical Review</span>
            </div>
        </header>

        <MarkdownBody :blocks="split[0]" :heading-level="level + 1" />
        <ServingCards v-if="article.cards?.length" :cards="article.cards" :note="article.cardsNote ?? ''" :heading-level="level + 1" />
        <ArticleSketch v-else-if="article.sketch?.length" :names="article.sketch" :caption="article.sketchCaption" :tone="article.sketchTone ?? 'sand'" />
        <MarkdownBody v-if="split[1].length" :blocks="split[1]" :heading-level="level + 1" />

        <p class="article__applies">
            <i class="pi pi-info-circle" aria-hidden="true"></i>
            <span>This is general information. Your own needs may differ, so check with your care team before changing what you eat.</span>
        </p>

        <section class="article__meta" :aria-labelledby="`${titleId}-sources`">
            <component :is="sub" :id="`${titleId}-sources`" class="article__meta-title">Trusted Sources</component>
            <ul class="sources">
                <li v-for="(s, n) in article.sources" :key="n">
                    <a v-if="s.url" :href="s.url" :lang="s.language" target="_blank" rel="noopener noreferrer">{{ s.title }}<span class="sr-only" lang="en"> (opens in a new tab)</span></a>
                    <span v-else class="sources__title" :lang="s.language">{{ s.title }}</span>
                    <!-- a source in Chinese: its English title and the language, so readers know before they open it (D-164) -->
                    <span v-if="s.language === 'zh-Hant'" class="sources__lang">
                        <template v-if="s.titleEn">English title: <span class="sources__en">{{ s.titleEn }}</span> · </template>In Traditional Chinese
                    </span>
                    <span class="sources__detail">
                        {{ s.organisation }}<template v-if="s.kind"> · {{ s.kind }}</template><template v-if="s.internal"> · internal product brief</template><template v-if="s.section"> · {{ s.section }}</template><template v-if="s.version"> · {{ s.version }}</template><template v-if="s.published"> · Published {{ formatDate(s.published) }}</template><template v-if="s.updated"> · Updated {{ formatDate(s.updated) }}</template>
                    </span>
                    <span v-if="s.note" class="sources__note">{{ s.note }}</span>
                </li>
            </ul>

            <dl class="reviews">
                <div v-for="r in reviews" :key="r.kind">
                    <dt>{{ r.label }}</dt>
                    <dd>{{ r.text }} on {{ formatDate(r.date) }}.</dd>
                </div>
                <div>
                    <dt>Last updated</dt>
                    <dd>{{ formatDate(article.updated) }}</dd>
                </div>
            </dl>
        </section>
    </div>
</template>

<style scoped>
.article {
    display: grid;
    gap: 1.25rem;
    min-width: 0;
}

.article__head {
    display: grid;
    gap: 0.5rem;
}

.eyebrow {
    margin: 0;
    color: var(--rp-muted);
    font-size: 0.875rem;
    font-weight: 600;
}

.article__title-row {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.5rem 0.875rem;
}

.draft-badge {
    padding: 0.3rem 0.75rem;
    border-radius: 999px;
    color: var(--caution-ink);
    background: var(--caution-bg);
    font-size: 0.8125rem;
    font-weight: 700;
}

.article__title {
    margin: 0;
    font-size: clamp(1.5rem, 1.3rem + 1vw, 2rem);
    overflow-wrap: anywhere;
}

.article__applies {
    display: flex;
    gap: 0.5rem;
    max-width: 42rem;
    margin: 0;
    padding: 0.75rem 0.875rem;
    border-radius: 12px;
    color: var(--rp-text);
    background: rgb(233 225 250 / 45%);
    font-size: 0.9375rem;
}

.article__applies .pi {
    margin-top: 0.2rem;
    color: var(--rp-lavender-strong);
}

.article__meta {
    display: grid;
    gap: 0.75rem;
    padding-top: 1rem;
    border-top: 1px solid rgb(52 45 92 / 12%);
}

.article__meta-title {
    margin: 0;
    font-size: 1rem;
}

.sources {
    display: grid;
    gap: 0.625rem;
    margin: 0;
    padding-left: 1.25rem;
}

.sources li {
    display: grid;
    gap: 0.125rem;
}

.sources a {
    color: var(--rp-lavender-strong);
    font-weight: 600;
    overflow-wrap: anywhere;
}

.sources__title {
    font-weight: 600;
}

.sources__lang {
    display: block;
    color: var(--rp-text);
    font-size: 0.875rem;
}

.sources__en {
    font-style: italic;
}

.sources__detail,
.sources__note {
    color: var(--rp-muted);
    font-size: 0.875rem;
}

.reviews {
    display: grid;
    gap: 0.375rem;
    margin: 0;
    font-size: 0.9375rem;
}

.reviews div {
    display: flex;
    flex-wrap: wrap;
    gap: 0 0.5rem;
}

.reviews dt {
    color: var(--rp-muted);
    font-weight: 600;
}

.reviews dd {
    margin: 0;
}
</style>
