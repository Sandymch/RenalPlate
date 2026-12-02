<script setup>
import { computed, nextTick, ref, useId } from 'vue'

/**
 * A topic's comic as one complete picture (Direct Original-Image Replacement v1.1, D-153).
 *
 * The picture already carries its own heading, three panels and note, so nothing in it is repeated
 * on the page. What the page adds:
 *   - the "Draft — Pending Clinical Review" status as live text, while the comic isn't approved
 *   - optional `labels`: words filled into blank areas of the picture as page text (clipboards,
 *     checklists, labels), shown on the picture when it is wide enough to read them, and always in
 *     the enlarged view; each may set `tone` (paper | lavender) or `bg` (colour sampled from the
 *     picture), `rotate` (deg) and `size` (scale)
 *   - optional `captions`: one story line per panel under the picture, styled like the Hub comic
 *   - optional `panelCrops` ([{x, y, w, h}] in %): the picture's own title, subtitle and note are
 *     shown as text, the picture itself only as its three panels: one strip on wider screens
 *     (D-156), one panel at a time on phones with each caption under it (D-155). Each crop sits a
 *     little outside the panel's drawn frame, so no outline is cut.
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
const captions = computed(() => props.comic.captions ?? [])
const crops = computed(() => props.comic.panelCrops ?? [])
// desktop (D-156): just the three panels, as one strip; the picture's title and note become text
const banded = computed(() => crops.value.length === 3)
const band = computed(() => {
    const cs = crops.value
    if (!cs.length) return null
    const x = Math.min(...cs.map((c) => c.x))
    const y = Math.min(...cs.map((c) => c.y))
    return { x, y, w: Math.max(...cs.map((c) => c.x + c.w)) - x, h: Math.max(...cs.map((c) => c.y + c.h)) - y }
})
// captions line up under their panels: one column per panel, in proportion to its width
const bandColumns = computed(() => crops.value.map((c) => `minmax(0, ${c.w}fr)`).join(' '))
// a window onto one panel: the whole picture is scaled up and shifted so only that panel shows
const cropBox = (c) => ({ aspectRatio: `${c.w * (image.value.size?.[0] ?? 1)} / ${c.h * (image.value.size?.[1] ?? 1)}` })
const cropInner = (c) => ({ width: `${(100 / c.w) * 100}%`, left: `${(-c.x / c.w) * 100}%`, top: `${(-c.y / c.h) * 100}%` })
const boxStyle = (l) => ({
    top: `${l.top}%`,
    left: `${l.left}%`,
    width: `${l.width}%`,
    height: `${l.height}%`,
    transform: l.rotate ? `rotate(${l.rotate}deg)` : undefined,
    background: l.bg ?? undefined, // the paper colour sampled from the picture, so the box blends in
    '--label-scale': l.size ?? 1,
})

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

        <!-- with panel crops: the picture's own title and note are shown as text, the picture as its three panels only -->
        <p v-if="banded" class="comic-head" aria-hidden="true">
            <strong>{{ t.heading }}</strong>
            <span v-if="t.subtitle">{{ t.subtitle }}</span>
        </p>

        <template v-if="src && banded">
            <div class="comic-band" :style="cropBox(band)">
                <div class="comic-band__inner" :style="cropInner(band)">
                    <img :src="src" :alt="image.alt ?? ''" decoding="async" />
                    <ul v-if="labels.length" class="pic-labels pic-labels--always">
                        <li v-for="l in labels" :key="l.title" :class="`tone-${l.tone ?? 'paper'}`" :style="boxStyle(l)">
                            <strong>{{ l.title }}</strong>
                            <span v-if="l.detail">{{ l.detail }}</span>
                        </li>
                    </ul>
                </div>
            </div>
            <ol v-if="captions.length" class="comic-image__captions comic-image__captions--wide" :style="{ gridTemplateColumns: bandColumns }">
                <li v-for="(c, i) in captions" :key="i">
                    <p class="caption__text">{{ c }}</p>
                </li>
            </ol>
        </template>
        <template v-else-if="src">
            <div class="comic-image__frame" :style="{ aspectRatio: ratio }">
                <img :src="src" :alt="image.alt ?? ''" decoding="async" />
                <ul v-if="labels.length" class="pic-labels">
                    <li v-for="l in labels" :key="l.title" :class="`tone-${l.tone ?? 'paper'}`" :style="boxStyle(l)">
                        <strong>{{ l.title }}</strong>
                        <span v-if="l.detail">{{ l.detail }}</span>
                    </li>
                </ul>
            </div>
            <ol v-if="captions.length" class="comic-image__captions">
                <li v-for="(c, i) in captions" :key="i">
                    <p class="caption__text">{{ c }}</p>
                </li>
            </ol>
        </template>
        <div v-else class="comic-image__missing" role="img" :aria-label="image.alt">
            <i class="pi pi-image" aria-hidden="true"></i>
            <span>Artwork pending · {{ comic.id }}</span>
        </div>

        <!-- phones: one panel at a time, its words right under it -->
        <div v-if="src && banded" class="comic-strips">
            <ol class="comic-strips__list">
                <li v-for="(c, i) in crops" :key="i" class="strip">
                    <div class="strip__crop" :style="cropBox(c)">
                        <div class="strip__inner" :style="cropInner(c)">
                            <img :src="src" alt="" decoding="async" />
                            <ul v-if="labels.length" class="pic-labels pic-labels--always strip__labels">
                                <li v-for="l in labels" :key="l.title" :class="`tone-${l.tone ?? 'paper'}`" :style="boxStyle(l)">
                                    <strong>{{ l.title }}</strong>
                                    <span v-if="l.detail">{{ l.detail }}</span>
                                </li>
                            </ul>
                        </div>
                    </div>
                    <p v-if="captions[i]" class="caption__text strip__caption">{{ captions[i] }}</p>
                </li>
            </ol>
        </div>

        <p v-if="banded && t.note" class="comic-note">
            <i class="pi pi-info-circle" aria-hidden="true"></i>
            <span>{{ t.note }}</span>
        </p>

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
                <div v-if="banded" class="comic-band comic-full__frame" :style="cropBox(band)">
                    <div class="comic-band__inner" :style="cropInner(band)">
                        <img :src="src" :alt="image.alt ?? ''" decoding="async" />
                        <ul v-if="labels.length" class="pic-labels pic-labels--always" aria-hidden="true">
                            <li v-for="l in labels" :key="l.title" :class="`tone-${l.tone ?? 'paper'}`" :style="boxStyle(l)">
                                <strong>{{ l.title }}</strong>
                                <span v-if="l.detail">{{ l.detail }}</span>
                            </li>
                        </ul>
                    </div>
                </div>
                <div v-else class="comic-image__frame comic-full__frame" :style="{ aspectRatio: ratio }">
                    <img :src="src" :alt="image.alt ?? ''" decoding="async" />
                    <ul v-if="labels.length" class="pic-labels pic-labels--always" aria-hidden="true">
                        <li v-for="l in labels" :key="l.title" :class="`tone-${l.tone ?? 'paper'}`" :style="boxStyle(l)">
                            <strong>{{ l.title }}</strong>
                            <span v-if="l.detail">{{ l.detail }}</span>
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
    line-height: 1.12;
    white-space: normal;
    overflow-wrap: break-word;
    transform-origin: left center;
}

.pic-labels .tone-paper {
    background: rgb(255 254 250);
}

.pic-labels .tone-lavender {
    background: rgb(233 227 247);
}

.pic-labels strong {
    font-size: calc(1cqi * var(--label-scale, 1));
    font-weight: 800;
}

.pic-labels span {
    font-size: calc(0.82cqi * var(--label-scale, 1));
    font-weight: 550;
}

/* words on the picture only where they are big enough to read (picture about 1000 px wide or more) */
@container comic-pic (min-width: 1000px) {
    .pic-labels {
        display: block;
    }
}

/* the full-size view and the phone panels always show them */
.pic-labels--always {
    display: block;
}

/* one story line per panel, under the picture, as speech bubbles: the same look as the Hub comic */
.comic-image__captions {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: clamp(0.75rem, 1.6vw, 1rem);
    margin: 0;
    padding: 0 1.5%;
    list-style: none;
}

.comic-image__captions li {
    display: grid;
}

.caption__text {
    position: relative;
    margin: 0.375rem 0 0;
    padding: 0.75rem 1rem;
    border: 2px solid #292726;
    border-radius: 18px;
    color: #292726;
    background: #fffaf0;
    font-size: 0.96875rem;
    font-weight: 600;
    line-height: 1.4;
}

.caption__text::before,
.caption__text::after {
    content: '';
    position: absolute;
    left: 1.75rem;
    border-style: solid;
    border-color: transparent;
}

.caption__text::before {
    top: -0.75rem;
    border-width: 0 0.625rem 0.75rem;
    border-bottom-color: #292726;
}

.caption__text::after {
    top: -0.5rem;
    left: calc(1.75rem + 2px);
    border-width: 0 calc(0.625rem - 2px) calc(0.75rem - 2px);
    border-bottom-color: #fffaf0;
}

/* the picture's title and note as text (pictures with panel crops) */
.comic-head {
    display: grid;
    gap: 0.25rem;
    margin: 0;
    color: #2b2756;
}

.comic-head strong {
    font-size: clamp(1.3rem, 1.15rem + 0.6vw, 1.6rem);
    line-height: 1.2;
}

.comic-head span {
    color: var(--rp-text);
    font-size: 0.9375rem;
}

.comic-note {
    display: flex;
    gap: 0.5rem;
    margin: 0;
    padding: 0.75rem 0.875rem;
    border-radius: 14px;
    color: #2b2756;
    background: rgb(233 227 247 / 70%);
    font-size: 0.9375rem;
    font-weight: 550;
}

.comic-note .pi {
    margin-top: 0.2rem;
    color: var(--rp-lavender-strong);
}

/* the three panels as one strip: a window onto the picture, a little outside the outer frames */
.comic-band {
    position: relative;
    overflow: hidden;
    width: 100%;
}

.comic-band__inner {
    container: comic-pic / inline-size;
    position: absolute;
}

.comic-band__inner img {
    display: block;
    width: 100%;
    height: auto;
}

.comic-image__captions--wide {
    padding: 0;
}

/* phone view (hidden on wider screens) */
.comic-strips {
    display: none;
}

.comic-strips__head {
    display: grid;
    gap: 0.25rem;
    margin: 0;
    color: #2b2756;
}

.comic-strips__head strong {
    font-size: 1.3rem;
    line-height: 1.2;
}

.comic-strips__head span {
    color: var(--rp-text);
    font-size: 0.9375rem;
}

.comic-strips__list {
    display: grid;
    gap: 1.25rem;
    margin: 0;
    padding: 0;
    list-style: none;
}

.strip {
    display: grid;
    gap: 0.5rem;
}

/* the window shows exactly one panel plus the small margin around its frame */
.strip__crop {
    position: relative;
    overflow: hidden;
    width: 100%;
}

.strip__inner {
    container: comic-strip / inline-size;
    position: absolute;
}

.strip__inner img {
    display: block;
    width: 100%;
    height: auto;
}

.comic-strips__note {
    display: flex;
    gap: 0.5rem;
    margin: 0;
    padding: 0.75rem 0.875rem;
    border-radius: 14px;
    color: #2b2756;
    background: rgb(233 227 247 / 70%);
    font-size: 0.9375rem;
    font-weight: 550;
}

.comic-strips__note .pi {
    margin-top: 0.2rem;
    color: var(--rp-lavender-strong);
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

@media (max-width: 760px) {
    .comic-image__captions {
        grid-template-columns: 1fr;
        padding: 0;
    }

}

/* below 1000 px the strip is too small to read the words on it: one panel at a time instead (D-156) */
@media (max-width: 1000px) {
    .comic-band:not(.comic-full__frame),
    .comic-image__captions--wide {
        display: none;
    }

    .comic-strips {
        display: grid;
        gap: 1rem;
    }
}

/* on tablets the single panels need not fill the whole width */
@media (min-width: 761px) and (max-width: 1000px) {
    .comic-strips__list {
        max-width: 40rem;
    }
}

@media (max-width: 640px) {
    .comic-image__tools > * {
        flex: 1 1 100%;
        justify-content: center;
    }
}
</style>
