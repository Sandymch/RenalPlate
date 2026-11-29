<script setup>
import ScreenLayout from '../components/ScreenLayout/ScreenLayout.vue'
import { learnArticles, topicGroups } from '../services/learn/index.js'

/**
 * Learn (DH-SPEC-002 §5.1, §5.2, §5.10; D-144). A small library of reviewed articles. Only
 * published articles appear, grouped by topic, and a topic with no article is not shown. With no
 * published article the page says the collection is being prepared, in every mode: unreviewed
 * health information is never shown to fill the page.
 */
const groups = topicGroups(learnArticles)
// one topic only: a heading per group would add nothing, so the label stays on the cards
const showHeadings = groups.length > 1
</script>

<template>
    <ScreenLayout>
        <div class="learn">
            <header class="learn__head">
                <h1 class="learn__title">Learn about kidney nutrition</h1>
                <p class="learn__intro">Explore short, practical information about food, nutrition and everyday choices when living with CKD.</p>
            </header>

            <section v-if="!groups.length" class="learn__pending glass" aria-labelledby="learn-pending">
                <span class="icon-tile" aria-hidden="true"><i class="pi pi-book"></i></span>
                <h2 id="learn-pending">Learning resources are being prepared</h2>
                <p>We're preparing a small collection of source-backed articles. They'll appear here after review.</p>
                <p class="learn__note">For advice about your own diet, your care team is the best place to ask.</p>
                <div class="learn__actions">
                    <RouterLink class="primary" to="/home">Go to Home</RouterLink>
                    <RouterLink class="secondary" to="/meal-records">Open Food Log</RouterLink>
                </div>
            </section>

            <template v-else>
                <section v-for="g in groups" :key="g.key" class="learn__group" :aria-labelledby="showHeadings ? `topic-${g.key}` : undefined" :aria-label="showHeadings ? undefined : 'Articles'">
                    <h2 v-if="showHeadings" :id="`topic-${g.key}`" class="learn__group-title">{{ g.label }}</h2>
                    <ul class="learn__grid">
                        <li v-for="a in g.articles" :key="a.id">
                            <article class="card glass" :aria-labelledby="`card-${a.id}`">
                                <p class="card__meta">
                                    <span v-if="!showHeadings">{{ g.label }} · </span>{{ a.readingMinutes }} min read
                                </p>
                                <h3 :id="`card-${a.id}`" class="card__title">{{ a.title }}</h3>
                                <p class="card__summary">{{ a.summary }}</p>
                                <RouterLink class="card__link" :to="`/learning/${a.id}`" :aria-label="`Read article: ${a.title}`">
                                    Read article
                                    <i class="pi pi-arrow-right" aria-hidden="true"></i>
                                </RouterLink>
                            </article>
                        </li>
                    </ul>
                </section>
                <p class="learn__note">General information only. For advice about your own diet, ask your care team.</p>
            </template>
        </div>
    </ScreenLayout>
</template>

<style scoped>
.learn {
    display: grid;
    gap: 1.5rem;
}

.learn__head {
    display: grid;
    gap: 0.5rem;
}

.learn__title {
    margin: 0;
}

.learn__intro {
    max-width: 40rem;
    margin: 0;
    color: var(--rp-text);
}

.learn__pending {
    display: grid;
    justify-items: start;
    gap: 0.75rem;
    max-width: 44rem;
    padding: clamp(1.25rem, 3vw, 2rem);
}

.learn__pending h2 {
    margin: 0;
    font-size: clamp(1.25rem, 1.1rem + 0.5vw, 1.5rem);
}

.learn__pending p {
    max-width: 38rem;
    margin: 0;
}

.learn__note {
    margin: 0;
    color: var(--rp-muted);
    font-size: 0.9375rem;
}

.learn__actions {
    display: flex;
    flex-wrap: wrap;
    gap: 0.75rem;
    margin-top: 0.5rem;
}

.learn__group {
    display: grid;
    gap: 0.75rem;
}

.learn__group-title {
    margin: 0;
    font-size: 1.125rem;
}

.learn__grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(min(100%, 18rem), 1fr));
    gap: 1rem;
    margin: 0;
    padding: 0;
    list-style: none;
}

.learn__grid > li {
    display: grid;
}

.card {
    display: grid;
    grid-template-rows: auto auto 1fr auto;
    gap: 0.5rem;
    min-width: 0;
    padding: 1.125rem 1.25rem;
}

.card__meta {
    margin: 0;
    color: var(--rp-muted);
    font-size: 0.8125rem;
    font-weight: 600;
}

.card__title {
    margin: 0;
    font-size: 1.125rem;
    overflow-wrap: anywhere;
}

.card__summary {
    margin: 0;
    color: var(--rp-text);
}

.card__link {
    display: inline-flex;
    align-items: center;
    gap: 0.375rem;
    justify-self: start;
    margin-top: 0.25rem;
    color: var(--rp-lavender-strong);
    font-weight: 650;
}

@media (max-width: 480px) {
    .learn__actions > * {
        flex: 1 1 100%;
        justify-content: center;
    }
}
</style>
