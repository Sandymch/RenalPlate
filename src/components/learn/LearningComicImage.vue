<script setup>
import { computed, nextTick, ref, useId } from 'vue'

/**
 * A topic's comic as one complete picture (Direct Original-Image Replacement v1.1, D-153).
 *
 * The picture already carries its own heading, three panels and note, so nothing in it is repeated
 * on the page. What the page adds:
 *   - the "Draft — Pending Clinical Review" status as live text, while the comic isn't approved
 *   - optional `labels`: words placed on the picture as page text (Topic 03's clipboard), shown on
 *     the picture when it is wide enough to read them, and always in the enlarged view
 *   - "View full size": a dialog with the original at its own size (scrolls on small screens),
 *     closed with its button or Escape, focus returned to the opener
 *   - a "Text in this picture" transcript, written from the picture itself
 *   - "Skip introduction" (on focus) and "Explore articles", both to the article list
 * The picture is never stretched or cropped (width 100%, height auto, object-fit contain).
 */
const props = defineProps({
    comic: { type: Object, required: true },
    images: { type: Object, default: () => ({}) },
    targetId: { type: String, required: true },
})

const uid = useId()
const titleId = `comic-image-title-${uid}`
const dialogTitleId = `comic-image-dialog-${uid}`
const image = computed(() => props.comic.image ?? {})
const src = computed(() => props.images[image.value.file] ?? null)
const t = computed(() => props.comic.transcript ?? {})
const labels = computed(() => props.comic.labels ?? [])
const draft = computed(() => ['draft', 'pending_clinical_review'].includes(props.comic.reviewStatus))
const ratio = computed(() => (Array.isArray(image.value.size) ? `${image.value.size[0]} / ${image.value.size[1]}` : 'auto'))
const boxStyle = (l) => ({ top: `${l.top}%`, left: `${l.left}%`, width: `${l.width}%`, height: `${l.height}%` })

const dialog = ref(null)
const opener = ref(null)
const closer = ref(null)

async function openFull() {
    dialog.value?.showModal()
    await nextTick()
    closer.value?.focus()
}

function closeFull() {
    if (dialog.value?.open) dialog.value.close()
}

function onBackdrop(event) {
    if (event.target === dialog.value) closeFull()
}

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
    <section class="comic-image" :aria-labelledby="titleId">
        <h2 :id="titleId" class="sr-only">{{ t.heading }}: introduction</h2>
        <a class="comic-image__skip" :href="`#${targetId}`" @click="goToTarget">Skip introduction</a>
        <p v-if="draft" class="comic-image__status"><span class="draft-badge">Draft — Pending Clinical Review</span></p>

        <div v-if="src" class="comic-image__frame" :style="{ aspectRatio: ratio }">
            <img :src="src" :alt="image.alt ?? ''" decoding="async" />
            <ul v-if="labels.length" class="pic-labels">
                <li v-for="l in labels" :key="l.title" :style="boxStyle(l)">
                    <strong>{{ l.title }}</strong>
                    <span>{{ l.detail }}</span>
                </li>
            </ul>
        </div>
        <div v-else class="comic-image__missing" role="img" :aria-label="image.alt">
            <i class="pi pi-image" aria-hidden="true"></i>
            <span>Artwork pending · {{ comic.id }}</span>
        </div>

        <div class="comic-image__tools">
            <button v-if="src" ref="opener" class="secondary comic-image__open" type="button" @click="openFull">
                <i class="pi pi-search-plus" aria-hidden="true"></i>
                View full size
            </button>
            <a class="primary comic-image__browse" :href="`#${targetId}`" @click="goToTarget">
                Explore articles
                <i class="pi pi-arrow-down" aria-hidden="true"></i>
            </a>
        </div>

        <details class="comic-image__transcript">
            <summary>Text in this picture</summary>
            <div class="transcript">
                <p class="transcript__heading">{{ t.heading }}</p>
                <p v-if="t.subtitle">{{ t.subtitle }}</p>
                <p v-if="t.words?.length">In the pictures: {{ t.words.join(' · ') }}</p>
                <p v-if="t.note" class="transcript__note">{{ t.note }}</p>
            </div>
        </details>

        <dialog v-if="src" ref="dialog" class="comic-full" :aria-labelledby="dialogTitleId" @click="onBackdrop" @close="opener?.focus()">
            <div class="comic-full__bar">
                <p :id="dialogTitleId" class="comic-full__title">{{ t.heading }}</p>
                <button ref="closer" class="secondary comic-full__close" type="button" @click="closeFull">
                    <i class="pi pi-times" aria-hidden="true"></i>
                    Close
                </button>
            </div>
            <p class="comic-full__hint">Swipe sideways to see all three panels.</p>
            <div class="comic-full__body">
                <div class="comic-image__frame comic-full__frame" :style="{ aspectRatio: ratio }">
                    <img :src="src" :alt="image.alt ?? ''" decoding="async" />
                    <ul v-if="labels.length" class="pic-labels pic-labels--always" aria-hidden="true">
                        <li v-for="l in labels" :key="l.title" :style="boxStyle(l)">
                            <strong>{{ l.title }}</strong>
                            <span>{{ l.detail }}</span>
                        </li>
                    </ul>
                </div>
            </div>
        </dialog>
    </section>
</template>

<style scoped>
.comic-image {
    position: relative;
    display: grid;
    gap: 0.875rem;
    padding: clamp(0.75rem, 2vw, 1.25rem);
    border: 1px solid rgb(255 255 255 / 85%);
    border-radius: 28px;
    background: rgb(255 255 255 / 62%);
    box-shadow: 0 10px 30px rgb(52 45 92 / 7%);
}

.comic-image__skip {
    position: absolute;
    top: 0.75rem;
    left: 0.75rem;
    z-index: 2;
    padding: 0.5rem 0.875rem;
    border-radius: 999px;
    color: var(--rp-lavender-strong);
    background: var(--rp-white);
    font-weight: 650;
    box-shadow: 0 4px 14px rgb(52 45 92 / 14%);
    transform: translateY(-200%);
    opacity: 0;
}

.comic-image__skip:focus {
    transform: none;
    opacity: 1;
}

.comic-image__status {
    margin: 0;
}

.draft-badge {
    display: inline-block;
    padding: 0.3rem 0.75rem;
    border-radius: 999px;
    color: var(--caution-ink);
    background: var(--caution-bg);
    font-size: 0.8125rem;
    font-weight: 700;
}

/* the box is exactly the picture, so words can be placed on it in % */
.comic-image__frame {
    container: comic-pic / inline-size;
    position: relative;
    width: 100%;
    min-width: 0; /* no rounding or clipping: the picture is shown whole */
}

.comic-image__frame img {
    display: block;
    width: 100%;
    height: auto;
    object-fit: contain;
}

.pic-labels {
    display: none;
    position: absolute;
    inset: 0;
    margin: 0;
    padding: 0;
    list-style: none;
}

.pic-labels li {
    position: absolute;
    display: flex;
    flex-direction: column;
    justify-content: center;
    padding: 0 0.35cqi;
    border-radius: 0.6cqi;
    color: #2b2756;
    background: rgb(233 227 247);
    line-height: 1.1;
    white-space: nowrap;
}

.pic-labels strong {
    font-size: 1cqi;
    font-weight: 800;
}

.pic-labels span {
    font-size: 0.82cqi;
    font-weight: 550;
}

/* words on the picture only where they are big enough to read (picture about 1000 px wide or more) */
@container comic-pic (min-width: 1000px) {
    .pic-labels {
        display: block;
    }
}

.pic-labels--always {
    display: block;
}

.comic-image__missing {
    display: grid;
    min-height: 12rem;
    place-content: center;
    justify-items: center;
    gap: 0.25rem;
    border: 2px dashed rgb(41 39 38 / 25%);
    border-radius: 18px;
    color: var(--rp-muted);
    font-weight: 650;
}

.comic-image__tools {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.75rem;
}

.comic-image__open,
.comic-image__browse {
    display: inline-flex;
    align-items: center;
    gap: 0.5rem;
}

.comic-image__skip:focus-visible,
.comic-image__open:focus-visible,
.comic-image__browse:focus-visible {
    outline: 3px solid var(--rp-lavender-strong);
    outline-offset: 3px;
}

.comic-image__transcript {
    border-radius: 14px;
    background: rgb(255 255 255 / 70%);
}

.comic-image__transcript summary {
    padding: 0.75rem 1rem;
    color: var(--rp-lavender-strong);
    font-weight: 650;
    cursor: pointer;
}

.comic-image__transcript summary:focus-visible {
    outline: 3px solid var(--rp-lavender-strong);
    outline-offset: 2px;
    border-radius: 14px;
}

.transcript {
    display: grid;
    gap: 0.5rem;
    max-width: 46rem;
    padding: 0 1rem 1rem;
}

.transcript p {
    margin: 0;
}

.transcript__heading {
    font-weight: 700;
}

.transcript__note {
    color: var(--rp-text);
}

/* full-size view */
.comic-full {
    width: min(96vw, 1840px);
    max-width: none;
    max-height: calc(100dvh - 1.5rem);
    padding: 0;
    border: 0;
    border-radius: 20px;
    color: var(--rp-ink);
    background: var(--rp-white);
    box-shadow: 0 24px 60px rgb(52 45 92 / 22%);
}

.comic-full::backdrop {
    background: rgb(32 58 57 / 40%);
}

.comic-full__bar {
    position: sticky;
    top: 0;
    left: 0;
    z-index: 1;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 1rem;
    padding: 0.75rem 1rem;
    border-bottom: 1px solid rgb(52 45 92 / 10%);
    background: var(--rp-white);
}

.comic-full__title {
    margin: 0;
    font-weight: 700;
}

.comic-full__close {
    display: inline-flex;
    align-items: center;
    gap: 0.375rem;
}

.comic-full__hint {
    display: none;
    margin: 0;
    padding: 0.5rem 1rem 0;
    color: var(--rp-muted);
    font-size: 0.875rem;
}

@media (max-width: 1140px) {
    .comic-full__hint {
        display: block;
    }
}

.comic-full__body {
    overflow: auto;
    padding: 1rem;
}

.comic-full__frame {
    width: max(100%, 1100px); /* readable text; scrolls sideways on small screens */
    max-width: 1774px;
    margin: 0 auto;
}

@media (max-width: 640px) {
    .comic-image__tools > * {
        flex: 1 1 100%;
        justify-content: center;
    }
}
</style>
