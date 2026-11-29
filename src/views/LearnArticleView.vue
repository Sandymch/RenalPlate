<script setup>
import { computed } from 'vue'
import { useRoute } from 'vue-router'
import ScreenLayout from '../components/ScreenLayout/ScreenLayout.vue'
import ArticleContent from '../components/learn/ArticleContent.vue'
import { findArticle } from '../services/learn/index.js'

/**
 * One Learn article on its own page (DH-SPEC-002 §5.3). An id that isn't published (draft,
 * waiting for review, removed) gets a plain "not available" page, never the unreviewed text.
 */
const route = useRoute()
const article = computed(() => findArticle(String(route.params.id)))
</script>

<template>
    <ScreenLayout>
        <RouterLink class="back-link" to="/learning">
            <i class="pi pi-arrow-left" aria-hidden="true"></i>
            Back to Learning
        </RouterLink>

        <section v-if="!article" class="missing glass" aria-labelledby="learn-missing">
            <h1 id="learn-missing">This article is not available</h1>
            <p>It may have been removed or is still being reviewed.</p>
            <RouterLink class="primary" to="/learning">Back to Learning</RouterLink>
        </section>

        <article v-else class="page glass" aria-labelledby="learn-article-title">
            <ArticleContent :article="article" title-id="learn-article-title" />
        </article>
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

.page,
.missing {
    max-width: 48rem;
    padding: clamp(1.125rem, 3vw, 2rem);
}

/* wide enough for the serving cards to sit side by side */
.page {
    max-width: 72rem;
}

.missing {
    display: grid;
    justify-items: start;
    gap: 0.75rem;
}

.missing h1,
.missing p {
    margin: 0;
}
</style>
