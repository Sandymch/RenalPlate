<script setup>
import { computed, useId } from 'vue'

/**
 * Introductory comic (UX-COMIC-001, D-146): a short, optional, three-panel invitation to learn.
 * Captions are real text from the comic's manifest, never part of the picture, and the actions
 * are real links. A panel without approved artwork shows a labelled "Artwork pending" slot.
 * Nothing here is required reading: "Skip introduction" and "Browse topics" both jump to the
 * content below. Reusable for future comics by passing another manifest and its images.
 *
 * Props:
 *   comic     the manifest: { comicId, intro, panels: [{ id, caption, file, alt }] }
 *   images    { fileName: url } for the manifest's files (import.meta.glob from the comic folder)
 *   targetId  id of the element to move to (it should accept focus: tabindex="-1")
 */
const props = defineProps({
    comic: { type: Object, required: true },
    images: { type: Object, default: () => ({}) },
    targetId: { type: String, required: true },
})

const uid = useId()
const titleId = `comic-title-${uid}`
const TINTS = ['#ece5f8', '#e3f2ea', '#fbeedb'] // lavender, mint, apricot washes (art palette, softened)

const panels = computed(() =>
    (props.comic.panels ?? []).map((p, i) => ({ ...p, src: p.file ? (props.images[p.file] ?? null) : null, tint: TINTS[i % TINTS.length] })),
)

function goToTarget(event) {
    const target = document.getElementById(props.targetId)
    if (!target) return
    event.preventDefault()
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    target.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' })
    target.focus({ preventScroll: true })
}
</script>

<template>
    <section class="comic" :aria-labelledby="titleId">
        <div class="comic__top">
            <h2 :id="titleId" class="comic__title">{{ comic.intro }}</h2>
            <a class="comic__skip" :href="`#${targetId}`" @click="goToTarget">Skip introduction</a>
        </div>

        <ol class="comic__panels">
            <li v-for="(p, i) in panels" :key="p.id" class="panel">
                <div class="panel__art" :style="{ background: p.tint }">
                    <img v-if="p.src" :src="p.src" :alt="p.alt ?? ''" loading="lazy" decoding="async" />
                    <div v-else class="panel__slot" aria-hidden="true">
                        <i class="pi pi-image"></i>
                        <span>Artwork pending</span>
                        <span class="panel__id">{{ p.id }}</span>
                    </div>
                    <span class="panel__number" aria-hidden="true">{{ i + 1 }}</span>
                </div>
                <p class="panel__caption">{{ p.caption }}</p>
            </li>
        </ol>

        <a class="primary comic__browse" :href="`#${targetId}`" @click="goToTarget">
            Browse topics
            <i class="pi pi-arrow-down" aria-hidden="true"></i>
        </a>
    </section>
</template>

<style scoped>
/* the comic is its own editorial layer: cream paper, ink outlines; the rest of the page keeps the app style */
.comic {
    --comic-ink: #292726;
    --comic-cream: #fff8e8;

    display: grid;
    gap: 1rem;
    padding: clamp(1rem, 2.5vw, 1.5rem);
    border: 1px solid rgb(41 39 38 / 10%);
    border-radius: 24px;
    background: var(--comic-cream);
}

.comic__top {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    justify-content: space-between;
    gap: 0.25rem 1rem;
}

.comic__title {
    margin: 0;
    color: var(--comic-ink);
    font-size: clamp(1.125rem, 1.05rem + 0.4vw, 1.35rem);
}

.comic__skip {
    color: var(--rp-lavender-strong);
    font-size: 0.9375rem;
    font-weight: 650;
}

.comic__panels {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: clamp(0.75rem, 2vw, 1.25rem);
    margin: 0;
    padding: 0;
    list-style: none;
}

.panel {
    display: grid;
    align-content: start;
    gap: 0.625rem;
    min-width: 0;
}

.panel__art {
    position: relative;
    overflow: hidden;
    aspect-ratio: 16 / 9;
    border: 2.5px solid var(--comic-ink);
    border-radius: 14px;
}

.panel__art img {
    display: block;
    width: 100%;
    height: 100%;
    object-fit: cover;
}

.panel__slot {
    display: grid;
    height: 100%;
    place-content: center;
    justify-items: center;
    gap: 0.125rem;
    color: rgb(41 39 38 / 60%);
    font-size: 0.875rem;
    font-weight: 650;
    text-align: center;
}

.panel__slot .pi {
    font-size: 1.375rem;
}

.panel__id {
    font-size: 0.75rem;
    font-weight: 500;
    letter-spacing: 0.02em;
}

.panel__number {
    position: absolute;
    top: 0.5rem;
    left: 0.5rem;
    display: grid;
    width: 1.625rem;
    height: 1.625rem;
    place-items: center;
    border: 2px solid var(--comic-ink);
    border-radius: 50%;
    color: var(--comic-ink);
    background: var(--comic-cream);
    font-size: 0.8125rem;
    font-weight: 800;
}

.panel__caption {
    margin: 0;
    color: var(--comic-ink);
    font-size: 0.9875rem;
    line-height: 1.45;
}

.comic__browse {
    justify-self: start;
    display: inline-flex;
    align-items: center;
    gap: 0.5rem;
}

.comic__skip:focus-visible,
.comic__browse:focus-visible {
    outline: 3px solid var(--rp-lavender-strong);
    outline-offset: 3px;
}

/* phones: a short vertical stack of small pictures with their captions beside them */
@media (max-width: 640px) {
    .comic__panels {
        grid-template-columns: 1fr;
    }

    .panel {
        grid-template-columns: 6.75rem minmax(0, 1fr);
        align-items: center;
        gap: 0.75rem;
    }

    .panel__art {
        aspect-ratio: 4 / 3;
    }

    .panel__slot {
        padding-top: 1rem;
    }

    .panel__slot span:not(.panel__id) {
        font-size: 0.6875rem;
    }

    .panel__slot .pi,
    .panel__id {
        display: none;
    }

    .panel__number {
        top: 0.3rem;
        left: 0.3rem;
        width: 1.375rem;
        height: 1.375rem;
        font-size: 0.75rem;
    }

    .comic__browse {
        justify-self: stretch;
        justify-content: center;
    }
}
</style>
