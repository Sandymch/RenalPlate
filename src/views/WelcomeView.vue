<script setup>
/**
 * Welcome, local profile and Before you begin (DH-ACC-002 Phase B, ACC-D1, D3, D5, D6, D7, ACC-UX-01).
 * One view for three routes; the step comes from route.meta.step.
 *
 * A local profile is a display name in this browser, not an account (no email, no password).
 * Existing RenalPlate data is kept by default; Start over is a confirmed deletion (ACC-D7, ACC-D8).
 * The browser-local copy is used only when the data really stays in this browser (dataInBrowser).
 */
import { computed, nextTick, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import AppFooter from '../components/ScreenLayout/AppFooter.vue'
import ConfirmDialog from '../components/ui/ConfirmDialog.vue'
import WelcomePreview from '../components/welcome/WelcomePreview.vue'
import logoUrl from '../assets/brand/renalplate-logo.png'
import { storage, dataInBrowser } from '../api/index.js'
import { findPersonalData, deletePersonalData } from '../prototype/dataScope.js'
import {
    loadLocalProfile, createLocalProfile, acknowledgeLocalProfile, continueLocalProfile, profileState,
    storageWorks, DISPLAY_NAME_MAX, loadOnboarding, guideDue,
} from '../prototype/localProfile.js'
import { enterDemo } from '../prototype/demoPersona.js'
import { safeRedirect } from '../router/entryGuard.js'

const route = useRoute()
const router = useRouter()

const step = computed(() => route.meta.step ?? 'entry')
const redirect = computed(() => safeRedirect(route.query.redirect))
const keepQuery = () => (redirect.value ? { redirect: redirect.value } : {})

const profile = ref(loadLocalProfile(storage))
const state = computed(() => profileState(profile.value))
const found = ref(profile.value ? [] : findPersonalData(storage))
const canSave = storageWorks(storage)
const foundText = computed(() => listText(found.value))

function listText(items) {
    if (items.length <= 1) return items[0] ?? ''
    return `${items.slice(0, -1).join(', ')} and ${items.at(-1)}`
}

const error = ref('')
const feedback = ref('')
const busy = ref(false)
const stepHeading = ref(null)

// each step starts clean and moves focus to its heading, so keyboard and screen reader users
// land on the new content
watch(step, async () => {
    error.value = ''
    feedback.value = ''
    profile.value = loadLocalProfile(storage)
    await nextTick()
    stepHeading.value?.focus()
})

// ---- entry ----
function getStarted() {
    router.push({ name: 'welcome-profile', query: keepQuery() })
}

function continueProfile() {
    if (state.value === 'unconfirmed') {
        router.push({ name: 'welcome-acknowledge', query: keepQuery() })
        return
    }
    continueLocalProfile(storage)
    router.replace(redirect.value ?? '/home')
}

async function tryDemo() {
    busy.value = true
    error.value = ''
    try {
        await enterDemo(storage)
        window.location.assign('/home') // a full reload switches every screen to the demo data
    } catch {
        busy.value = false
        error.value = 'The demo could not be opened in this browser. Try again, or check that this browser allows saving site data.'
    }
}

const confirmStartOver = ref(null)
const startOverMessage = computed(() =>
    `This will permanently remove the RenalPlate information saved in this browser (${foundText.value}). `
    + 'Older RenalPlate data in this browser is removed too. Demo data and other websites are not affected. This cannot be undone.')

async function startOver() {
    if (!(await confirmStartOver.value.ask())) return
    const { failed } = deletePersonalData(storage)
    found.value = findPersonalData(storage)
    if (failed.length) error.value = 'Some RenalPlate information could not be removed. Try again, or clear this site’s data in your browser settings.'
    else feedback.value = 'Your RenalPlate information was removed from this browser.'
}

// ---- profile ----
const name = ref('')
const nameError = ref('')

function saveName() {
    error.value = ''
    try {
        const result = createLocalProfile(storage, name.value)
        if (result.error) {
            nameError.value = result.error
            document.getElementById('display-name')?.focus()
            return
        }
    } catch {
        error.value = 'Your profile could not be saved in this browser. Private browsing or full storage can cause this.'
        return
    }
    nameError.value = ''
    router.push({ name: 'welcome-acknowledge', query: keepQuery() })
}

// ---- before you begin ----
const understood = ref(false)
const understoodError = ref('')

function acknowledge() {
    if (!understood.value) {
        understoodError.value = 'Tick the box to continue.'
        document.getElementById('understood')?.focus()
        return
    }
    try {
        acknowledgeLocalProfile(storage)
        continueLocalProfile(storage)
    } catch {
        error.value = 'This could not be saved in this browser. Private browsing or full storage can cause this.'
        return
    }
    // first use of a new profile: the short guide, once (D-111); the first address waits in ?after
    if (guideDue(loadOnboarding(storage))) {
        router.replace({ name: 'getting-started', query: redirect.value ? { after: redirect.value } : {} })
        return
    }
    router.replace(redirect.value ?? '/home')
}
</script>

<template>
    <div class="welcome">
        <div class="welcome__grid">
            <section class="welcome__brand" aria-labelledby="welcome-title">
                <p class="welcome__logo">
                    <img :src="logoUrl" alt="RenalPlate" width="225" height="60">
                </p>
                <h1 id="welcome-title" class="welcome__title">Your food, your pace.</h1>
                <p class="welcome__lead">Track what you eat, understand your nutrition, and find helpful guidance along the way.</p>
            </section>

            <!-- decorative; on phones it moves below the actions so they stay near the top -->
            <WelcomePreview class="welcome__preview" />

            <main id="main-content" class="welcome__panel glass">
                <p v-if="!canSave" class="info-bar info-bar--error" role="alert">
                    <i class="pi pi-exclamation-circle" aria-hidden="true"></i>
                    <span>RenalPlate can’t save information in this browser right now. Private browsing or full storage can cause this.</span>
                </p>
                <p v-if="error" class="info-bar info-bar--error" role="alert">
                    <i class="pi pi-exclamation-circle" aria-hidden="true"></i>
                    <span>{{ error }}</span>
                </p>

                <!-- entry -->
                <template v-if="step === 'entry'">
                    <template v-if="state === 'none'">
                        <h2 ref="stepHeading" class="panel__title" tabindex="-1">Welcome to RenalPlate</h2>
                        <p class="panel__text">Start on this device in a minute, or look around first with fictional sample data.</p>

                        <div v-if="found.length" class="found" role="status">
                            <p class="found__title">We found RenalPlate information saved in this browser</p>
                            <p class="found__text">It includes {{ foundText }}. Continuing keeps it exactly as it is.</p>
                        </div>
                        <p v-if="feedback" class="section-feedback" role="status">{{ feedback }}</p>

                        <div class="panel__actions">
                            <button type="button" class="primary" :disabled="busy" @click="getStarted">
                                {{ found.length ? 'Continue with existing data' : 'Get started' }}
                            </button>
                            <button type="button" class="secondary" :disabled="busy" @click="tryDemo">
                                {{ busy ? 'Opening the demo…' : 'Try the demo' }}
                            </button>
                        </div>
                        <p class="panel__hint">The demo opens fictional sample data. It doesn’t change your own information.</p>
                        <p v-if="found.length" class="panel__hint">
                            Prefer a fresh start?
                            <button type="button" class="link-button" :disabled="busy" @click="startOver">Start over</button>
                        </p>
                    </template>

                    <template v-else>
                        <h2 ref="stepHeading" class="panel__title" tabindex="-1">Welcome back</h2>
                        <p class="panel__text">Your local profile <strong>{{ profile.displayName }}</strong> is saved in this browser.</p>
                        <p class="panel__hint">Anyone using this browser can continue this profile. It isn’t protected by a password.</p>
                        <div class="panel__actions">
                            <button type="button" class="primary" :disabled="busy" @click="continueProfile">Continue with your local profile</button>
                            <button type="button" class="secondary" :disabled="busy" @click="tryDemo">
                                {{ busy ? 'Opening the demo…' : 'Try the demo' }}
                            </button>
                        </div>
                        <p class="panel__hint">The demo opens fictional sample data. It doesn’t change your own information.</p>
                    </template>
                    <p class="panel__disclaimer">RenalPlate supports nutrition awareness. It does not replace advice from your healthcare team.</p>
                </template>

                <!-- local profile -->
                <form v-else-if="step === 'profile'" class="panel__form" novalidate @submit.prevent="saveName">
                    <h2 ref="stepHeading" class="panel__title" tabindex="-1">Let’s get started.</h2>
                    <div class="field">
                        <label class="field-label" for="display-name">What would you like us to call you?</label>
                        <input id="display-name" v-model="name" type="text" autocomplete="nickname" :aria-invalid="nameError ? 'true' : undefined"
                            aria-describedby="display-name-hint display-name-error" @input="nameError = ''">
                        <p id="display-name-hint" class="field-hint">Display name, up to {{ DISPLAY_NAME_MAX }} characters. This creates a local profile on this device, not an online account.</p>
                        <p id="display-name-error" class="field-error" aria-live="polite">{{ nameError }}</p>
                    </div>
                    <p v-if="found.length" class="panel__hint">Your saved information ({{ foundText }}) will stay with this profile.</p>
                    <div class="panel__actions">
                        <button type="submit" class="primary">Continue</button>
                        <RouterLink class="secondary" :to="{ name: 'welcome', query: keepQuery() }">Back</RouterLink>
                    </div>
                </form>

                <!-- before you begin -->
                <form v-else class="panel__form" novalidate @submit.prevent="acknowledge">
                    <h2 ref="stepHeading" class="panel__title" tabindex="-1">Before you begin</h2>
                    <div class="panel__copy">
                        <p>RenalPlate is currently a prototype.</p>
                        <template v-if="dataInBrowser">
                            <p>In this browser-local version, the information you enter is saved in this browser rather than in an online account.</p>
                            <p>Other people with access to this browser profile may also be able to view your information. Clearing browser data may remove it.</p>
                        </template>
                        <p v-else>In this version, some of the information you enter is sent to the RenalPlate team’s test server and some is kept in this browser. How the server keeps it has not been confirmed yet.</p>
                        <p>Nutrition reference values are estimates intended to support awareness and conversations with your care team. They are not personalised medical prescriptions.</p>
                    </div>
                    <div class="check" :class="{ 'check--error': understoodError }">
                        <input id="understood" v-model="understood" type="checkbox" :aria-invalid="understoodError ? 'true' : undefined"
                            aria-describedby="understood-error" @change="understoodError = ''">
                        <label for="understood">
                            {{ dataInBrowser
                                ? 'I understand that this is a prototype, my information is stored in this browser, and nutrition references are not medical prescriptions.'
                                : 'I understand that this is a prototype, how my information is stored has not been confirmed, and nutrition references are not medical prescriptions.' }}
                        </label>
                    </div>
                    <p id="understood-error" class="field-error" aria-live="polite">{{ understoodError }}</p>
                    <div class="panel__actions">
                        <button type="submit" class="primary">Continue</button>
                        <RouterLink class="secondary" :to="{ name: 'welcome', query: keepQuery() }">Back</RouterLink>
                    </div>
                </form>
            </main>
        </div>

        <AppFooter class="welcome__footer" />

        <ConfirmDialog ref="confirmStartOver" title="Delete your local RenalPlate data?" :message="startOverMessage"
            confirm-label="Delete local data" cancel-label="Cancel" />
    </div>
</template>

<style scoped>
.welcome {
    display: flex;
    flex-direction: column;
    min-height: 100dvh;
    padding: clamp(1rem, 3vw, 2.5rem) clamp(1rem, 4vw, 3rem) 1.5rem;
}

.welcome__grid {
    display: grid;
    flex: 1;
    grid-template-columns: minmax(0, 1.4fr) minmax(0, 1fr);
    grid-template-rows: auto auto;
    grid-template-areas:
        'brand panel'
        'preview panel';
    column-gap: clamp(1.5rem, 4vw, 4rem);
    row-gap: clamp(1.5rem, 4vw, 3rem);
    align-content: center;
    align-items: center;
    width: 100%;
    max-width: 1240px;
    margin-inline: auto;
}

.welcome__logo {
    display: inline-flex;
    align-items: center;
    gap: 0.5rem;
    margin: 0 0 clamp(1.25rem, 4vw, 3rem);
    color: var(--rp-ink);
    font-family: var(--font-display);
    font-size: 1.25rem;
    font-weight: 750;
}

.welcome__logo img {
    display: block;
    width: auto;
    height: 60px;
}

.welcome__title {
    margin: 0;
    font-size: clamp(2.25rem, 1.4rem + 3.2vw, 4rem);
    line-height: 1.05;
    letter-spacing: -0.025em;
}

.welcome__lead {
    max-width: 34rem;
    margin: 1rem 0 0;
    color: var(--rp-text);
    font-size: clamp(1.0625rem, 1rem + 0.3vw, 1.25rem);
}

.welcome__brand {
    grid-area: brand;
    align-self: end;
}

.welcome__preview {
    grid-area: preview;
    align-self: start;
}

.welcome__panel {
    grid-area: panel;
}

.welcome__panel {
    display: grid;
    gap: 1rem;
    padding: clamp(1.5rem, 3vw, 2.5rem);
    border-radius: var(--glass-radius);
}

.panel__title {
    margin: 0;
    font-size: clamp(1.5rem, 1.25rem + 0.8vw, 1.875rem);
}

.panel__title:focus {
    outline: none;
}

.panel__title:focus-visible {
    outline: 2px solid var(--brand-action);
    outline-offset: 4px;
}

.panel__text,
.panel__copy p {
    margin: 0;
}

.panel__copy {
    display: grid;
    gap: 0.75rem;
}

.panel__form {
    display: grid;
    gap: 1rem;
}

.panel__actions {
    display: grid;
    gap: 0.75rem;
    margin-top: 0.25rem;
}

.panel__actions .primary,
.panel__actions .secondary {
    width: 100%;
    min-height: 48px;
    text-decoration: none;
}

.panel__hint {
    margin: 0;
    color: var(--rp-muted);
    font-size: 0.875rem;
}

.panel__hint .link-button {
    padding: 0;
    font-size: inherit;
}

.panel__disclaimer {
    margin: 0.5rem 0 0;
    padding-top: 1rem;
    border-top: 1px solid var(--rp-border);
    color: var(--rp-muted);
    font-size: 0.875rem;
}

.found {
    padding: 0.875rem 1rem;
    border-radius: 14px;
    background: rgb(221 239 234 / 75%);
}

.found__title {
    margin: 0;
    color: var(--rp-ink);
    font-weight: 650;
}

.found__text {
    margin: 0.25rem 0 0;
    font-size: 0.9375rem;
}

input[type="text"] {
    width: 100%;
    min-width: 0;
    min-height: 48px;
    padding: 0.625rem 0.875rem;
    border: 1px solid var(--rp-field-border);
    border-radius: 12px;
    color: var(--rp-ink);
    background-color: var(--glass-field-bg);
    font-size: 1rem;
}

input[aria-invalid="true"] {
    border-color: var(--avoid-ink);
}

.check {
    display: grid;
    grid-template-columns: auto minmax(0, 1fr);
    gap: 0.75rem;
    align-items: start;
    padding: 0.875rem 1rem;
    border: 1px solid var(--rp-field-border);
    border-radius: 14px;
    background: var(--glass-field-bg);
}

.check--error {
    border-color: var(--avoid-ink);
}

.check input {
    width: 1.25rem;
    height: 1.25rem;
    margin: 0.15rem 0 0;
    accent-color: var(--rp-lavender-strong);
}

.check label {
    color: var(--rp-ink);
    font-weight: 550;
}

.field-error:empty {
    display: none;
}

.welcome__footer {
    margin-top: 2rem;
    text-align: center;
}

@media (max-width: 860px) {
    .welcome__grid {
        grid-template-columns: minmax(0, 1fr);
        grid-template-areas:
            'brand'
            'panel'
            'preview';
        align-content: start;
        row-gap: 1.25rem;
    }

    .welcome__logo {
        margin-bottom: 0.75rem;
    }

    .welcome__logo img {
        height: 44px;
    }

    .welcome__lead {
        margin-top: 0.625rem;
    }
}
</style>
