<script setup>
import { computed } from 'vue'
import { useRoute } from 'vue-router'
import ScreenLayout from '../components/ScreenLayout/ScreenLayout.vue'
import ModuleIcon from '../components/learn/ModuleIcon.vue'
import LearningComicIntro from '../components/learn/LearningComicIntro.vue'
import LearningComicImage from '../components/learn/LearningComicImage.vue'
import { learnArticles, findTopic, isDraftPreview } from '../services/learn/index.js'
import { topicComic } from '../content/learn/topicComics.js'

/**
 * One Learning module (D-147). Lists the articles people can open in this module; a module with
 * none says plainly that it is still being prepared, so every card on the Hub leads somewhere.
 * A topic with an introduction comic (UX-COMIC-002, D-149) shows it between the title and the
 * articles, with "Explore articles" jumping straight to the list.
 */
const route = useRoute()
const topic = computed(() => findTopic(String(route.params.key)))
const articles = computed(() => learnArticles.filter((a) => a.topic === topic.value?.key))
const intro = computed(() => (topic.value ? topicComic(topic.value.key) : null))
// a complete comic picture carries the topic's title and subtitle itself (D-153), so the page's own
// header stays for screen readers only, and nothing is shown twice
const imageComic = computed(() => intro.value?.comic.display === 'image')
const listTarget = computed(() => (articles.value.length ? 'topic-articles' : 'topic-pending'))
</script>

<template>
    <ScreenLayout>
        <RouterLink class="back-link" to="/learning">
            <i class="pi pi-arrow-left" aria-hidden="true"></i>
            Back to Learning
        </RouterLink>

        <section v-if="!topic" class="panel glass" aria-labelledby="topic-missing">
            <h1 id="topic-missing">This topic is not available</h1>
            <RouterLink class="primary" to="/learning">Back to Learning</RouterLink>
        </section>

        <div v-else class="topic">
            <header class="topic__head" :class="{ 'sr-only': imageComic }">
                <span class="topic__icon" aria-hidden="true"><ModuleIcon :topic="topic.key" /></span>
                <div>
                    <h1 id="topic-title" class="topic__title">{{ topic.label }}</h1>
                    <p class="topic__summary">{{ topic.summary }}</p>
                </div>
            </header>

            <LearningComicImage v-if="intro && imageComic" :comic="intro.comic" :images="intro.images" :target-id="listTarget" />
            <LearningComicIntro v-else-if="intro" :comic="intro.comic" :images="intro.images" :target-id="listTarget"
                action-label="Explore articles" :action-phones-only="false" />

            <section v-if="articles.length" class="list" aria-labelledby="topic-articles">
                <h2 id="topic-articles" class="list__title" tabindex="-1">Articles</h2>
                <ul class="articles">
                <li v-for="a in articles" :key="a.id">
                    <RouterLink class="article-card glass" :to="`/learning/${a.id}`">
                        <span class="article-card__meta">{{ a.readingMinutes }} min read</span>
                        <span class="article-card__title">{{ a.title }}</span>
                        <span class="article-card__summary">{{ a.summary }}</span>
                        <span v-if="isDraftPreview(a)" class="tag tag--demo">Draft · Pending clinical review</span>
                        <span class="article-card__go">Read article <i class="pi pi-arrow-right" aria-hidden="true"></i></span>
                    </RouterLink>
                </li>
                </ul>
            </section>

            <section v-else class="panel glass" aria-labelledby="topic-pending">
                <h2 id="topic-pending" tabindex="-1">This topic is being prepared</h2>
                <p>Articles for this topic will appear here after review.</p>
                <p class="panel__note">For advice about your own diet, your care team is the best place to ask.</p>
                <RouterLink class="secondary" to="/learning">Explore other topics</RouterLink>
            </section>
        </div>
    </ScreenLayout>
</template>

<style scoped>
.back-link {
    display: inline-flex;
    align-items: center;
    gap: 0.375rem;
    margin-bottom: 0.75rem;
    color: var(--rp-lavender-strong);
    font-weight: 650;
}

.topic {
    display: grid;
    gap: 1.25rem;
}

.topic__head {
    display: flex;
    align-items: center;
    gap: 1rem;
}

.topic__icon {
    flex: none;
    display: grid;
    width: 4rem;
    height: 4rem;
    place-items: center;
    padding: 0.8rem;
    border-radius: 50%;
    background: rgb(255 255 255 / 80%);
    box-shadow: 0 6px 16px rgb(52 45 92 / 8%);
}

.topic__title {
    margin: 0;
    overflow-wrap: anywhere;
}

.topic__summary {
    margin: 0.25rem 0 0;
    color: var(--rp-text);
}

.list {
    display: grid;
    gap: 0.75rem;
}

.list__title {
    margin: 0;
    font-size: 1.25rem;
    scroll-margin-top: 7rem;
}

.list__title:focus,
.panel h2:focus {
    outline: none;
}

.list__title:focus-visible,
.panel h2:focus-visible {
    outline: 3px solid var(--rp-lavender-strong);
    outline-offset: 4px;
    border-radius: 4px;
}

.articles {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(min(100%, 20rem), 1fr));
    gap: 1rem;
    margin: 0;
    padding: 0;
    list-style: none;
}

.articles > li {
    display: grid;
}

.article-card {
    display: grid;
    align-content: start;
    gap: 0.5rem;
    padding: 1.125rem 1.25rem;
    border-radius: 20px;
    color: inherit;
    text-decoration: none;
}

.article-card:focus-visible {
    outline: 3px solid var(--rp-lavender-strong);
    outline-offset: 3px;
}

.article-card__meta {
    color: var(--rp-muted);
    font-size: 0.8125rem;
    font-weight: 600;
}

.article-card__title {
    color: var(--rp-ink);
    font-size: 1.125rem;
    font-weight: 700;
    line-height: 1.3;
}

.article-card__summary {
    color: var(--rp-text);
}

.article-card .tag {
    justify-self: start;
}

.article-card__go {
    display: inline-flex;
    align-items: center;
    gap: 0.375rem;
    color: var(--rp-lavender-strong);
    font-weight: 650;
}

.panel {
    display: grid;
    justify-items: start;
    gap: 0.75rem;
    max-width: 44rem;
    padding: clamp(1.25rem, 3vw, 2rem);
}

.panel h1,
.panel h2,
.panel p {
    margin: 0;
}

.panel h2 {
    font-size: clamp(1.25rem, 1.1rem + 0.5vw, 1.5rem);
}

.panel__note {
    color: var(--rp-muted);
    font-size: 0.9375rem;
}
</style>
