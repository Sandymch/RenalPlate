<script setup>
import ScreenLayout from '../components/ScreenLayout/ScreenLayout.vue'
import LearningComicIntro from '../components/learn/LearningComicIntro.vue'
import introComic from '../assets/learning/comics/intro/manifest.json'
import { learnArticles, topicGroups, isDraftPreview } from '../services/learn/index.js'
import { HUB_QUESTIONS } from '../content/learn/hub.js'

/**
 * Learning Hub (LEARN-HUB-001, D-145; builds on DH-SPEC-002 §5 and D-144).
 *
 * First, questions people ask: a question opens its article when that article can be opened in
 * this build, otherwise it is marked Planned and is not a link. Below, the six knowledge modules,
 * each with one sentence on what it covers and the articles it has. Free browsing only: no
 * quizzes, scores or required order. Articles shown here are published, or (internal preview
 * builds only) drafts clearly labelled as waiting for clinical review.
 */
const byId = new Map(learnArticles.map((a) => [a.id, a]))
const questions = HUB_QUESTIONS.map((q) => ({ ...q, article: q.articleId ? (byId.get(q.articleId) ?? null) : null }))
const modules = topicGroups(learnArticles)
const anyArticle = learnArticles.length > 0

// introductory comic (UX-COMIC-001, D-146): approved panel images live next to the manifest
const introImages = Object.fromEntries(
    Object.entries(import.meta.glob('../assets/learning/comics/intro/*.{png,jpg,jpeg,webp,svg}', { eager: true, import: 'default' })).map(
        ([path, url]) => [path.split('/').pop(), url],
    ),
)
</script>

<template>
    <ScreenLayout>
        <div class="learn">
            <header class="learn__head">
                <h1 class="learn__title">Learn about kidney nutrition</h1>
                <p class="learn__intro">Explore short, practical information about food, nutrition and everyday choices when living with CKD.</p>
            </header>

            <LearningComicIntro :comic="introComic" :images="introImages" target-id="learn-questions" />

            <section class="learn__section" aria-labelledby="learn-questions">
                <h2 id="learn-questions" class="learn__section-title" tabindex="-1">Start with a question</h2>
                <ul class="questions">
                    <li v-for="q in questions" :key="q.text">
                        <RouterLink v-if="q.article" class="question glass question--open" :to="`/learning/${q.article.id}`">
                            <span class="question__text">{{ q.text }}</span>
                            <span v-if="isDraftPreview(q.article)" class="tag tag--demo">Draft · Pending clinical review</span>
                            <span class="question__go">Read article <i class="pi pi-arrow-right" aria-hidden="true"></i></span>
                        </RouterLink>
                        <div v-else class="question question--planned">
                            <span class="question__text">{{ q.text }}</span>
                            <span class="tag tag--planned">Planned</span>
                        </div>
                    </li>
                </ul>
                <p v-if="!anyArticle" class="learn__note">
                    Articles appear here after review. For advice about your own diet, your care team is the best place to ask.
                </p>
            </section>

            <section class="learn__section" aria-labelledby="learn-modules">
                <h2 id="learn-modules" class="learn__section-title">Explore by topic</h2>
                <ul class="modules">
                    <li v-for="(m, i) in modules" :key="m.key" class="module glass">
                        <p class="module__number" aria-hidden="true">{{ i + 1 }}</p>
                        <h3 class="module__title">{{ m.label }}</h3>
                        <p class="module__summary">{{ m.summary }}</p>
                        <ul v-if="m.articles.length" class="module__articles">
                            <li v-for="a in m.articles" :key="a.id">
                                <RouterLink :to="`/learning/${a.id}`">{{ a.title }}</RouterLink>
                                <span v-if="isDraftPreview(a)" class="tag tag--demo">Draft</span>
                            </li>
                        </ul>
                        <p v-else class="module__planned"><span class="tag tag--planned">Planned</span></p>
                    </li>
                </ul>
            </section>

            <p v-if="anyArticle" class="learn__note">General information only. For advice about your own diet, ask your care team.</p>
        </div>
    </ScreenLayout>
</template>

<style scoped>
.learn {
    display: grid;
    gap: 1.75rem;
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

.learn__section {
    display: grid;
    gap: 0.875rem;
}

.learn__section-title {
    margin: 0;
    font-size: 1.1875rem;
    scroll-margin-top: 7rem; /* clear of the floating navigation after "Browse topics" */
}

.learn__section-title:focus {
    outline: none;
}

.learn__section-title:focus-visible {
    outline: 3px solid var(--rp-lavender-strong);
    outline-offset: 4px;
    border-radius: 4px;
}

.learn__note {
    margin: 0;
    color: var(--rp-muted);
    font-size: 0.9375rem;
}

.questions,
.modules,
.module__articles {
    margin: 0;
    padding: 0;
    list-style: none;
}

.questions {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(100%, 16rem), 1fr));
    gap: 0.875rem;
}

.questions > li {
    display: grid;
}

.question {
    display: grid;
    align-content: start;
    gap: 0.625rem;
    min-height: 100%;
    padding: 1.125rem 1.25rem;
    border-radius: 18px;
    text-decoration: none;
}

.question__text {
    color: var(--rp-ink);
    font-size: 1.125rem;
    font-weight: 700;
    line-height: 1.3;
    overflow-wrap: anywhere;
}

.question--open {
    color: inherit;
    border: 1px solid rgb(106 82 158 / 30%);
}

.question--open:hover .question__text {
    color: var(--rp-lavender-strong);
}

.question--open:focus-visible {
    outline: 3px solid var(--rp-lavender-strong);
    outline-offset: 2px;
}

.question__go {
    display: inline-flex;
    align-items: center;
    gap: 0.375rem;
    margin-top: auto;
    color: var(--rp-lavender-strong);
    font-weight: 650;
}

.question--planned {
    border: 1px dashed rgb(52 45 92 / 24%);
    background: rgb(255 255 255 / 40%);
}

.question--planned .question__text {
    color: var(--rp-text);
}

.question .tag,
.module .tag {
    justify-self: start;
}

.tag--planned {
    color: var(--rp-text);
    background: rgb(52 45 92 / 8%);
}

.modules {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(min(100%, 18rem), 1fr));
    gap: 0.875rem;
}

.module {
    display: grid;
    align-content: start;
    gap: 0.375rem;
    padding: 1.125rem 1.25rem;
}

.module__number {
    margin: 0;
    color: var(--rp-lavender);
    font-size: 0.8125rem;
    font-weight: 750;
}

.module__title {
    margin: 0;
    font-size: 1.0625rem;
    overflow-wrap: anywhere;
}

.module__summary {
    margin: 0;
    color: var(--rp-text);
    font-size: 0.9375rem;
}

.module__articles {
    display: grid;
    gap: 0.375rem;
    margin-top: 0.375rem;
}

.module__articles li {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.25rem 0.5rem;
}

.module__articles a {
    color: var(--rp-lavender-strong);
    font-weight: 650;
}

.module__planned {
    margin: 0.375rem 0 0;
}
</style>
