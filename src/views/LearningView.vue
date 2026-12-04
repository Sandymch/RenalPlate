<script setup>
import ScreenLayout from '../components/ScreenLayout/ScreenLayout.vue'
import LearningComicIntro from '../components/learn/LearningComicIntro.vue'
import ModuleIcon from '../components/learn/ModuleIcon.vue'
import FoodIllustration from '../components/learn/FoodIllustration.vue'
import introComic from '../assets/learning/comics/intro/manifest.json'
import { TOPICS, findArticle, findTopic, isDraftPreview, learnPreview } from '../services/learn/index.js'
import { isComicShown } from '../content/learn/comicGate.js'

/**
 * Learning Hub (LEARN-HUB-001 D-145, comic UX-COMIC-001 D-146, layout from Lenina's mockup 2 D-147).
 *
 * The page title and a short line, a three-panel comic introduction, then the six knowledge
 * modules. Every module opens its own page, which lists its articles or says the topic is still
 * being prepared. Free browsing only: no quizzes, scores or required order.
 *
 * The comic follows the same rule as the topic comics (D-159): normal builds show it only once its
 * manifest is approved; preview builds show it as a draft.
 *
 * "Start here" (D-148): one featured article right after the comic, so a finished article is one
 * click away. Shown only when that article can be opened in this build (published, or the
 * internal preview); otherwise the section is left out.
 */
const FEATURED_ID = 'protein-food-serving'
const featured = findArticle(FEATURED_ID)
const featuredTopic = featured ? findTopic(featured.topic) : null
const featuredArt = featured?.cards?.[0]?.illustration ?? null
const skipTarget = featured ? 'learn-start' : 'learn-modules'
const showComic = isComicShown(introComic, { preview: learnPreview })
const TILE = {
    'getting-to-know-ckd': '#fde8e4',
    'understanding-nutrients': '#e4f3e7',
    'food-portions-exchanges': '#fdf3dc',
    'everyday-food-decisions': '#efe9fb',
    'records-and-goals': '#e0f2ea',
    'living-with-care-plan': '#efe9fb',
}

// comic panel images live next to the manifest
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
                <h1 class="learn__title">RenalPlate Learning</h1>
                <p class="learn__intro">Simple, practical guides to help you make everyday food and nutrition choices with CKD, at your own pace.</p>
            </header>

            <LearningComicIntro v-if="showComic" :comic="introComic" :images="introImages" :target-id="skipTarget" />

            <section v-if="featured" class="learn__section" aria-labelledby="learn-start">
                <h2 id="learn-start" class="learn__section-title" tabindex="-1">Start here</h2>
                <RouterLink class="featured glass" :to="`/learning/${featured.id}`">
                    <span v-if="featuredArt" class="featured__art"><FoodIllustration :food="featuredArt" /></span>
                    <span class="featured__text">
                        <span class="featured__meta">{{ featuredTopic?.label }} · {{ featured.readingMinutes }} min read</span>
                        <span class="featured__title">{{ featured.title }}</span>
                        <span class="featured__summary">{{ featured.summary }}</span>
                        <span v-if="isDraftPreview(featured)" class="tag tag--demo featured__tag">Draft · Pending clinical review</span>
                        <span class="featured__go">Read article <i class="pi pi-arrow-right" aria-hidden="true"></i></span>
                    </span>
                </RouterLink>
            </section>

            <section class="learn__section" aria-labelledby="learn-modules">
                <h2 id="learn-modules" class="learn__section-title" tabindex="-1">Explore by topic</h2>
                <ul class="modules">
                    <li v-for="m in TOPICS" :key="m.key">
                        <RouterLink class="module glass" :to="`/learning/topics/${m.key}`">
                            <span class="module__icon" :style="{ background: TILE[m.key] }"><ModuleIcon :topic="m.key" /></span>
                            <span class="module__text">
                                <span class="module__title">{{ m.label }}</span>
                                <span class="module__summary">{{ m.summary }}</span>
                            </span>
                            <span class="module__go" aria-hidden="true"><i class="pi pi-arrow-right"></i></span>
                        </RouterLink>
                    </li>
                </ul>
            </section>

            <p class="learn__note">General information only. For advice about your own diet, ask your care team.</p>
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

.learn__section {
    display: grid;
    gap: 0.875rem;
}

.learn__section-title {
    margin: 0;
    font-size: 1.375rem;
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

.featured {
    display: grid;
    grid-template-columns: minmax(0, 13rem) minmax(0, 1fr);
    align-items: center;
    gap: 1.25rem;
    padding: 1rem 1.5rem 1rem 1rem;
    border: 1px solid rgb(106 82 158 / 24%);
    border-radius: 22px;
    color: inherit;
    text-decoration: none;
    transition: transform 0.15s ease, box-shadow 0.15s ease;
}

.featured:hover {
    transform: translateY(-2px);
    box-shadow: 0 12px 28px rgb(52 45 92 / 10%);
}

.featured:focus-visible {
    outline: 3px solid var(--rp-lavender-strong);
    outline-offset: 3px;
}

.featured__art {
    overflow: hidden;
    border-radius: 16px;
}

.featured__text {
    display: grid;
    gap: 0.375rem;
    min-width: 0;
}

.featured__meta {
    color: var(--rp-muted);
    font-size: 0.8125rem;
    font-weight: 600;
}

.featured__title {
    color: var(--rp-ink);
    font-size: clamp(1.125rem, 1.05rem + 0.4vw, 1.35rem);
    font-weight: 750;
    line-height: 1.25;
    overflow-wrap: anywhere;
}

.featured__summary {
    max-width: 40rem;
    color: var(--rp-text);
}

.featured__tag {
    justify-self: start;
}

.featured__go {
    display: inline-flex;
    align-items: center;
    gap: 0.375rem;
    margin-top: 0.25rem;
    color: var(--rp-lavender-strong);
    font-weight: 650;
}

.featured:hover .featured__title {
    color: var(--rp-lavender-strong);
}

.modules {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 1rem;
    margin: 0;
    padding: 0;
    list-style: none;
}

.modules > li {
    display: grid;
}

.module {
    display: grid;
    grid-template-columns: 3.75rem minmax(0, 1fr) auto;
    align-items: center;
    gap: 1rem;
    padding: 1.125rem 1.125rem 1.125rem 1rem;
    border-radius: 20px;
    color: inherit;
    text-decoration: none;
    transition: transform 0.15s ease, box-shadow 0.15s ease;
}

.module:hover {
    transform: translateY(-2px);
    box-shadow: 0 12px 28px rgb(52 45 92 / 10%);
}

.module:focus-visible {
    outline: 3px solid var(--rp-lavender-strong);
    outline-offset: 3px;
}

.module__icon {
    display: grid;
    width: 3.75rem;
    height: 3.75rem;
    place-items: center;
    padding: 0.75rem;
    border-radius: 50%;
}

.module__text {
    display: grid;
    gap: 0.25rem;
    min-width: 0;
}

.module__title {
    color: var(--rp-ink);
    font-size: 1.0625rem;
    font-weight: 700;
    line-height: 1.3;
    overflow-wrap: anywhere;
}

.module__summary {
    color: var(--rp-text);
    font-size: 0.9375rem;
    line-height: 1.45;
}

.module__go {
    display: grid;
    width: 2.25rem;
    height: 2.25rem;
    place-items: center;
    border: 1px solid rgb(106 82 158 / 22%);
    border-radius: 50%;
    color: var(--rp-lavender-strong);
    background: var(--rp-white);
    font-size: 0.875rem;
}

.module:hover .module__go {
    background: var(--rp-lavender-soft);
}

@media (prefers-reduced-motion: reduce) {
    .module,
    .featured {
        transition: none;
    }

    .module:hover,
    .featured:hover {
        transform: none;
    }
}

@media (max-width: 1100px) {
    .modules {
        grid-template-columns: repeat(2, minmax(0, 1fr));
    }
}

@media (max-width: 640px) {
    .modules {
        grid-template-columns: 1fr;
    }

    .featured {
        grid-template-columns: 6.5rem minmax(0, 1fr);
        align-items: start;
        gap: 0.875rem;
        padding: 0.875rem;
    }

    .featured__art {
        border-radius: 12px;
    }

    .module {
        grid-template-columns: 3rem minmax(0, 1fr) auto;
        gap: 0.875rem;
        padding: 1rem 0.875rem;
    }

    .module__icon {
        width: 3rem;
        height: 3rem;
        padding: 0.5625rem;
    }
}
</style>
