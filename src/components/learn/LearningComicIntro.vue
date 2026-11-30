<script setup>
import { computed, useId } from 'vue'

/**
 * Static three-panel comic introduction, shared by the Learning Hub (UX-COMIC-001, D-146/147) and
 * the topic pages (UX-COMIC-002, D-149). Content-driven: the manifest supplies the panels, so one
 * layout serves every comic.
 *
 * Each panel's words are real text under its picture (a speech bubble), never painted into the
 * image. A panel without artwork shows a labelled "Artwork pending" slot. Nothing here is required:
 * "Skip introduction" (shown when it gets keyboard focus) and the action link jump to the content
 * below. A comic still waiting for clinical review carries a "Draft — Pending Clinical Review" label.
 *
 * Props:
 *   comic        manifest: { id|comicId, intro?, reviewStatus?, supportingNote?,
 *                panels: [{ id, dialogue|caption, file|imageSrc, alt }] }
 *   images       { fileName: url } for the manifest's files (import.meta.glob from the comic folder)
 *   targetId     id of the element to move to (it should accept focus: tabindex="-1")
 *   actionLabel  the visible jump link ("Browse topics", "Explore articles")
 *   actionPhonesOnly  show the action link only on phones, where the panels stack
 */
const props = defineProps({
    comic: { type: Object, required: true },
    images: { type: Object, default: () => ({}) },
    targetId: { type: String, required: true },
    actionLabel: { type: String, default: 'Browse topics' },
    actionPhonesOnly: { type: Boolean, default: true },
})

const uid = useId()
const titleId = `comic-title-${uid}`
const TINTS = ['#ece5f8', '#fbf0cf', '#e3f0dc'] // lavender, butter, mint washes for empty slots

const panels = computed(() =>
    (props.comic.panels ?? []).map((p, i) => {
        const file = p.file ?? p.imageSrc ?? null
        return { ...p, text: p.dialogue ?? p.caption, src: file ? (props.images[file] ?? null) : null, tint: TINTS[i % TINTS.length] }
    }),
)
const draft = computed(() => ['draft', 'pending_clinical_review'].includes(props.comic.reviewStatus))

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
        <h2 :id="titleId" class="sr-only">{{ comic.intro ?? 'Comic introduction' }}</h2>
        <a class="comic__skip" :href="`#${targetId}`" @click="goToTarget">Skip introduction</a>
        <p v-if="draft" class="comic__status"><span class="draft-badge">Draft — Pending Clinical Review</span></p>

        <ol class="comic__panels">
            <li v-for="(p, i) in panels" :key="p.id" class="panel">
                <div class="panel__art" :class="p.src ? 'panel__art--image' : 'panel__art--empty'" :style="p.src ? null : { background: p.tint }">
                    <img v-if="p.src" :src="p.src" :alt="p.alt ?? ''" decoding="async" />
                    <div v-else class="panel__slot" aria-hidden="true">
                        <i class="pi pi-image"></i>
                        <span>Artwork pending</span>
                        <span class="panel__id">{{ p.id }}</span>
                    </div>
                    <span v-if="!p.src" class="panel__number" aria-hidden="true">{{ i + 1 }}</span>
                </div>
                <p class="panel__caption">{{ p.text }}</p>
            </li>
        </ol>

        <p v-if="comic.supportingNote" class="comic__note">
            <i class="pi pi-info-circle" aria-hidden="true"></i>
            <span>{{ comic.supportingNote }}</span>
        </p>

        <a class="primary comic__browse" :class="{ 'comic__browse--always': !actionPhonesOnly }" :href="`#${targetId}`" @click="goToTarget">
            {{ actionLabel }}
            <i class="pi pi-arrow-down" aria-hidden="true"></i>
        </a>
    </section>
</template>

<style scoped>
/* the comic is its own editorial layer: cream paper, ink outlines; the rest of the page keeps the app style */
.comic {
    --comic-ink: #292726;
    --comic-cream: #fffaf0;

    position: relative;
    display: grid;
    gap: 1rem;
    padding: clamp(0.875rem, 2vw, 1.25rem);
    border: 1px solid rgb(255 255 255 / 85%);
    border-radius: 28px;
    background: rgb(255 255 255 / 62%);
    box-shadow: 0 10px 30px rgb(52 45 92 / 7%);
}

/* keyboard users can skip the panels; the link appears when it is focused */
.comic__skip {
    position: absolute;
    top: 0.75rem;
    left: 0.75rem;
    z-index: 1;
    padding: 0.5rem 0.875rem;
    border-radius: 999px;
    color: var(--rp-lavender-strong);
    background: var(--rp-white);
    font-weight: 650;
    box-shadow: 0 4px 14px rgb(52 45 92 / 14%);
    transform: translateY(-200%);
    opacity: 0;
}

.comic__skip:focus {
    transform: none;
    opacity: 1;
}

.comic__panels {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: clamp(0.75rem, 1.6vw, 1rem);
    margin: 0;
    padding: 0;
    list-style: none;
}

.panel {
    display: grid;
    grid-template-rows: auto 1fr;
    gap: 0.625rem;
    min-width: 0;
}

.panel__art {
    position: relative;
    overflow: hidden;
    aspect-ratio: 8 / 7;
    border-radius: 18px;
}

/* artwork carries its own frame: show the whole picture, never crop or round off its outline */
.panel__art--image {
    overflow: visible;
    border-radius: 0;
}

.panel__art img {
    display: block;
    width: 100%;
    height: 100%;
    object-fit: contain;
}

.panel__art--empty {
    border: 2.5px solid var(--comic-ink);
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

/* the words, as a speech bubble under the picture */
.panel__caption {
    position: relative;
    margin: 0.375rem 0 0;
    padding: 0.75rem 1rem;
    border: 2px solid var(--comic-ink);
    border-radius: 18px;
    color: var(--comic-ink);
    background: var(--comic-cream);
    font-size: 0.96875rem;
    font-weight: 600;
    line-height: 1.4;
}

.panel__caption::before,
.panel__caption::after {
    content: '';
    position: absolute;
    left: 1.75rem;
    border-style: solid;
    border-color: transparent;
}

.panel__caption::before {
    top: -0.75rem;
    border-width: 0 0.625rem 0.75rem;
    border-bottom-color: var(--comic-ink);
}

.panel__caption::after {
    top: -0.5rem;
    left: calc(1.75rem + 2px);
    border-width: 0 calc(0.625rem - 2px) calc(0.75rem - 2px);
    border-bottom-color: var(--comic-cream);
}

.comic__status {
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

.comic__note {
    display: flex;
    gap: 0.5rem;
    margin: 0;
    color: var(--rp-text);
    font-size: 0.9375rem;
}

.comic__note .pi {
    margin-top: 0.2rem;
    color: var(--rp-lavender-strong);
}

/* on the Hub the topics are close by on wide screens, so its button is for phones, where the panels stack */
.comic__browse {
    display: none;
}

.comic__browse--always {
    display: inline-flex;
    align-items: center;
    gap: 0.5rem;
    justify-self: start;
}

.comic__browse:focus-visible,
.comic__skip:focus-visible {
    outline: 3px solid var(--rp-lavender-strong);
    outline-offset: 3px;
}

/* phones: a short vertical stack of small pictures with their words beside them */
@media (max-width: 640px) {
    .comic__panels {
        grid-template-columns: 1fr;
    }

    .panel {
        grid-template-columns: 6.75rem minmax(0, 1fr);
        grid-template-rows: none;
        align-items: center;
        gap: 0.875rem;
    }

    .panel__art {
        aspect-ratio: 1 / 1;
        border-radius: 14px;
    }

    .panel__art--image {
        border-radius: 0;
    }

    .panel__caption {
        margin: 0;
        padding: 0.625rem 0.75rem;
        font-size: 0.9375rem;
    }

    /* the bubble's tail points left, at the picture */
    .panel__caption::before {
        top: 1rem;
        left: -0.75rem;
        border-width: 0.5rem 0.75rem 0.5rem 0;
        border-color: transparent var(--comic-ink) transparent transparent;
    }

    .panel__caption::after {
        top: calc(1rem + 2px);
        left: calc(-0.75rem + 3px);
        border-width: calc(0.5rem - 2px) calc(0.75rem - 2px) calc(0.5rem - 2px) 0;
        border-color: transparent var(--comic-cream) transparent transparent;
    }

    .panel__slot .pi,
    .panel__id {
        display: none;
    }

    .panel__slot span {
        font-size: 0.6875rem;
    }

    .comic__browse {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        gap: 0.5rem;
    }

    .comic__browse--always {
        justify-self: stretch;
    }
}
</style>
