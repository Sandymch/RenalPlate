<script setup>
/**
 * Getting Started guide (DH-ACC-002 §5, D-111): four short screens, opened automatically once for a
 * new local profile and reopenable from Account. Setup steps open the existing My Nutrition tabs
 * (no forms here); "Maybe later" moves on. Nothing is required and nothing is reset.
 * Progress records only what was seen or chosen, never health answers. In demo mode nothing is saved.
 */
import { computed, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import WelcomePreview from '../components/welcome/WelcomePreview.vue'
import logoUrl from '../assets/brand/renalplate-logo.png'
import { storage, dataMode } from '../api/index.js'
import { loadOnboarding, updateOnboarding } from '../prototype/localProfile.js'
import { GUIDE, GUIDE_KEYS, guideStep, nextGuideStep } from '../config/gettingStarted.js'
import { safeRedirect } from '../router/entryGuard.js'

const route = useRoute()
const router = useRouter()
const inDemo = dataMode === 'demo'

const step = computed(() => guideStep(route.query.step))
const index = computed(() => GUIDE_KEYS.indexOf(step.value.key))
const after = computed(() => safeRedirect(route.query.after))
const keep = () => (after.value ? { after: after.value } : {})
const onboarding = ref(loadOnboarding(storage))
const heading = ref(null)

function record(patch) {
    if (inDemo) return // the demo never writes personal progress
    try {
        onboarding.value = updateOnboarding(storage, patch)
    } catch {
        // progress is a convenience; the guide still works if it cannot be saved
    }
}

if (!onboarding.value.guideShownAt) record({ guideShownAt: new Date().toISOString() })

// the new screen's heading takes focus once it is in place (after the short fade, if any)
const focusHeading = () => heading.value?.focus()

function goTo(key) {
    router.push({ name: 'getting-started', query: { ...keep(), ...(key === 'intro' ? {} : { step: key }) } })
}

function finish() {
    record({ guideFinishedAt: new Date().toISOString() })
    router.push(after.value ?? '/home')
}

function next() {
    const key = nextGuideStep(step.value.key)
    if (key) goTo(key)
    else finish()
}

function later() {
    if (!onboarding.value.steps[step.value.key]) record({ steps: { [step.value.key]: 'later' } })
    next()
}

function start() {
    record({ steps: { [step.value.key]: 'started' } })
    const query = { from: 'guide', step: step.value.key, ...keep() }
    if (step.value.tab !== 'plans') query.tab = step.value.tab
    router.push({ path: '/nutrition-goals', query })
}

const finishLabel = computed(() => (after.value ? 'Continue' : 'Go to Home'))
const isLast = computed(() => index.value === GUIDE.length - 1)
</script>

<template>
    <div class="guide">
        <header class="guide__top">
            <img class="guide__logo" :src="logoUrl" alt="RenalPlate" width="157" height="42">
            <button type="button" class="link-button guide__skip" @click="finish">Skip for now</button>
        </header>

        <main id="main-content" class="guide__main">
            <p v-if="inDemo" class="guide__demo">
                <i class="pi pi-eye" aria-hidden="true"></i>
                Demo mode · Fictional sample data
            </p>

            <section class="guide__card glass" aria-labelledby="guide-title">
                <p class="guide__count">Getting started · Step {{ index + 1 }} of {{ GUIDE.length }}</p>
                <ol class="guide__dots" aria-hidden="true">
                    <li v-for="(s, i) in GUIDE" :key="s.key" :class="{ 'is-current': i === index, 'is-done': i < index }"></li>
                </ol>

                <Transition name="guide-step" mode="out-in" @after-enter="focusHeading">
                    <div :key="step.key" class="guide__content">
                        <span class="icon-tile guide__icon" aria-hidden="true"><i :class="['pi', step.icon]"></i></span>
                        <h1 id="guide-title" ref="heading" class="guide__title" tabindex="-1">{{ step.title }}</h1>
                        <p v-for="(line, i) in step.body" :key="i" class="guide__text">{{ line }}</p>
                        <WelcomePreview v-if="step.key === 'intro'" class="guide__preview" />
                        <p v-if="step.key !== 'intro' && onboarding.steps[step.key] === 'started'" class="guide__note">
                            <i class="pi pi-check" aria-hidden="true"></i>
                            You opened this earlier. You can open it again or continue.
                        </p>
                    </div>
                </Transition>

                <div class="guide__actions">
                    <template v-if="step.action">
                        <button type="button" class="primary" @click="start">{{ step.action }}</button>
                        <button type="button" class="secondary" @click="later">
                            {{ onboarding.steps[step.key] === 'started' ? (isLast ? finishLabel : 'Continue') : 'Maybe later' }}
                        </button>
                    </template>
                    <button v-else type="button" class="primary" @click="next">Continue</button>
                </div>
                <button v-if="index > 0" type="button" class="link-button guide__back" @click="goTo(GUIDE[index - 1].key)">
                    <i class="pi pi-arrow-left" aria-hidden="true"></i>
                    Back
                </button>
            </section>
        </main>
    </div>
</template>

<style scoped>
.guide {
    display: flex;
    flex-direction: column;
    min-height: 100dvh;
    padding: clamp(1rem, 3vw, 2rem) clamp(1rem, 4vw, 3rem) 2rem;
}

.guide__top {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 1rem;
    width: 100%;
    max-width: 1100px;
    margin-inline: auto;
}

.guide__logo {
    display: block;
    width: auto;
    height: 42px;
}

.guide__skip {
    min-height: 44px;
    padding: 0 0.25rem;
}

.guide__main {
    display: grid;
    flex: 1;
    place-items: center;
    gap: 1rem;
    padding-block: clamp(1rem, 4vw, 3rem);
}

.guide__demo {
    display: inline-flex;
    align-items: center;
    gap: 0.375rem;
    margin: 0;
    padding: 0.25rem 0.875rem;
    border-radius: 999px;
    color: var(--rp-ink);
    background: rgb(233 225 250 / 80%);
    font-size: 0.8125rem;
    font-weight: 600;
}

.guide__card {
    display: grid;
    gap: 1rem;
    width: 100%;
    max-width: 40rem;
    padding: clamp(1.5rem, 4vw, 2.5rem);
    border-radius: var(--glass-radius);
}

.guide__count {
    margin: 0;
    color: var(--rp-muted);
    font-size: 0.8125rem;
    font-weight: 650;
    letter-spacing: 0.04em;
    text-transform: uppercase;
}

.guide__dots {
    display: flex;
    gap: 0.375rem;
    margin: -0.25rem 0 0;
    padding: 0;
    list-style: none;
}

.guide__dots li {
    width: 1.75rem;
    height: 0.3125rem;
    border-radius: 999px;
    background: rgb(128 103 178 / 18%);
}

.guide__dots li.is-done {
    background: rgb(128 103 178 / 45%);
}

.guide__dots li.is-current {
    background: var(--rp-lavender-strong);
}

.guide__content {
    display: grid;
    gap: 0.75rem;
}

.guide__icon {
    width: 3rem;
    height: 3rem;
}

.guide__title {
    margin: 0.25rem 0 0;
    font-size: clamp(1.75rem, 1.35rem + 1.4vw, 2.375rem);
    line-height: 1.15;
}

.guide__title:focus {
    outline: none;
}

.guide__title:focus-visible {
    outline: 2px solid var(--brand-action);
    outline-offset: 4px;
}

.guide__text {
    margin: 0;
    font-size: 1.0625rem;
}

.guide__preview {
    margin-top: 0.5rem;
}

.guide__note {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    margin: 0;
    color: #2f6b5d;
    font-size: 0.9375rem;
    font-weight: 600;
}

.guide__actions {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 0.75rem;
    margin-top: 0.5rem;
}

.guide__actions > :only-child {
    grid-column: 1 / -1;
}

.guide__actions button {
    min-height: 48px;
}

.guide__back {
    display: inline-flex;
    align-items: center;
    justify-self: start;
    gap: 0.375rem;
    min-height: 44px;
    padding: 0;
}

/* short fade between screens; none when the person prefers reduced motion */
.guide-step-enter-active,
.guide-step-leave-active {
    transition: opacity 160ms ease, transform 160ms ease;
}

.guide-step-enter-from {
    opacity: 0;
    transform: translateY(6px);
}

.guide-step-leave-to {
    opacity: 0;
}

@media (prefers-reduced-motion: reduce) {
    .guide-step-enter-active,
    .guide-step-leave-active {
        transition: none;
    }
}

@media (max-width: 560px) {
    .guide__logo {
        height: 36px;
    }

    .guide__actions {
        grid-template-columns: minmax(0, 1fr);
    }
}
</style>
