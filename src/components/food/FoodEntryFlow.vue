<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, ref } from 'vue'
import { onBeforeRouteLeave, onBeforeRouteUpdate, useRoute, useRouter } from 'vue-router'
import GlassCard from '../ui/GlassCard.vue'
import ConfirmDialog from '../ui/ConfirmDialog.vue'
import FoodItemsEditor from './FoodItemsEditor.vue'
import { blankItem, markBasis, validateDraftItems, draftSignature } from '../../utils/foodDraft.js'
import { formatLongDate } from '../../utils/format.js'

/**
 * Add-food flow on /meal-records (plan v2 C-8, ?mode=new&method=…&step=…).
 * Steps: [Photos (F6)] → Review foods & portions (F3) → Nutrition Review (F4).
 * The draft lives in memory only. Leaving with changes asks first (D-070), including the
 * browser Back button and closing the tab.
 */
const props = defineProps({
    date: { type: String, required: true }, // local calendar date of the log (D-073)
    method: { type: String, default: 'manual' }, // 'manual' | 'photo'
})
const emit = defineEmits(['cancel'])

const route = useRoute()
const router = useRouter()

const items = ref([blankItem()])
const initialSignature = draftSignature(items.value)
const isDirty = computed(() => draftSignature(items.value) !== initialSignature)

const attempted = ref(false)
const validation = computed(() => validateDraftItems(items.value))
const errors = computed(() => (attempted.value ? validation.value.errors : {}))
const checks = computed(() => (attempted.value ? validation.value.checks : {}))
const problemCount = computed(() => Object.keys(errors.value).length + Object.keys(checks.value).length)

const steps = computed(() => (props.method === 'photo'
    ? [{ key: 'photos', label: 'Photos' }, { key: 'items', label: 'Foods & portions' }, { key: 'review', label: 'Nutrition review' }]
    : [{ key: 'items', label: 'Foods & portions' }, { key: 'review', label: 'Nutrition review' }]))
const step = computed(() => (steps.value.some((s) => s.key === route.query.step) ? route.query.step : 'items'))
const stepIndex = computed(() => steps.value.findIndex((s) => s.key === step.value))

const title = computed(() => (props.method === 'photo' ? 'Food photo' : 'Manual log'))
const dateLabel = computed(() => formatLongDate(props.date))

const summary = ref(null)

async function continueToReview() {
    attempted.value = true
    const { errors: e, checks: c } = validation.value
    if (Object.keys(e).length || Object.keys(c).length) {
        await nextTick()
        // move focus to the first field that needs attention; the summary is announced
        const first = document.querySelector('.items-editor [aria-invalid="true"], .items-editor .prompt button, .items-editor .check-banner button')
        if (first) first.focus()
        else summary.value?.focus()
        return
    }
    // the values are now confirmed for these portions (D-064)
    items.value.forEach(markBasis)
    attempted.value = false
    router.push({ query: { ...route.query, step: 'review' } })
}

function backToItems() {
    router.push({ query: { ...route.query, step: 'items' } })
}

// a reload loses the in-memory draft, so a deep link to the review step starts at the list
onMounted(() => {
    if (step.value === 'review') router.replace({ query: { ...route.query, step: 'items' } })
    window.addEventListener('beforeunload', onBeforeUnload)
})
onBeforeUnmount(() => window.removeEventListener('beforeunload', onBeforeUnload))

function onBeforeUnload(event) {
    if (isDirty.value) {
        event.preventDefault()
        event.returnValue = ''
    }
}

// ---- leaving the flow with unsaved changes (D-070) ----
const confirmDiscard = ref(null)
let allowLeave = false

async function guard(to) {
    const leavingFlow = to.name !== route.name || to.query.mode !== route.query.mode || to.query.method !== route.query.method
    if (!leavingFlow || allowLeave || !isDirty.value) return true
    return (await confirmDiscard.value?.ask()) === true
}
onBeforeRouteUpdate(guard)
onBeforeRouteLeave(guard)

/** Called after a successful save (F4) so the guard does not ask. */
function leaveWithoutAsking() {
    allowLeave = true
}
defineExpose({ leaveWithoutAsking })
</script>

<template>
    <div class="entry-flow">
        <GlassCard icon="pi-pencil" :title="title" :subtitle="`For ${dateLabel}`">
            <ol class="stepper" aria-label="Steps">
                <li v-for="(s, i) in steps" :key="s.key" :class="['stepper__step', { 'is-current': i === stepIndex, 'is-done': i < stepIndex }]"
                    :aria-current="i === stepIndex ? 'step' : undefined">
                    <span class="stepper__num" aria-hidden="true">{{ i + 1 }}</span>
                    <span>{{ s.label }}</span>
                </li>
            </ol>

            <template v-if="step === 'items'">
                <h2 class="step-title">Review foods &amp; portions</h2>

                <p v-if="problemCount" ref="summary" class="error-summary" role="alert" tabindex="-1">
                    <i class="pi pi-exclamation-circle" aria-hidden="true"></i>
                    Check the highlighted {{ problemCount === 1 ? 'field' : 'fields' }} before continuing.
                </p>

                <FoodItemsEditor v-model:items="items" :errors="errors" :checks="checks" />
            </template>

            <!-- F4 replaces this with the Nutrition Review -->
            <template v-else-if="step === 'review'">
                <h2 class="step-title">Nutrition review</h2>
                <p class="info-bar">
                    <i class="pi pi-info-circle" aria-hidden="true"></i>
                    <span>This step is still being built.</span>
                </p>
            </template>
        </GlassCard>

        <div class="action-bar">
            <button class="secondary" type="button" @click="emit('cancel')">Cancel</button>
            <button v-if="step === 'items'" class="primary" type="button" @click="continueToReview">
                Continue to nutrition review
                <i class="pi pi-arrow-right" aria-hidden="true"></i>
            </button>
            <button v-else class="secondary" type="button" @click="backToItems">
                <i class="pi pi-arrow-left" aria-hidden="true"></i>
                Back to foods
            </button>
        </div>

        <ConfirmDialog ref="confirmDiscard" title="Discard this entry?"
            message="The foods you added are not saved yet. If you leave now, they will be lost."
            confirm-label="Discard" cancel-label="Keep editing" />
    </div>
</template>

<style scoped>
.entry-flow {
    display: grid;
    gap: 1rem;
    width: 100%;
    max-width: 52rem; /* reading and input width (v0.1 §6) */
    margin: 0 auto;
}

.stepper {
    display: flex;
    flex-wrap: wrap;
    gap: 0.5rem 1.25rem;
    margin: 0 0 1.25rem;
    padding: 0;
    list-style: none;
    color: var(--rp-muted);
    font-size: 0.875rem;
}

.stepper__step {
    display: inline-flex;
    align-items: center;
    gap: 0.5rem;
}

.stepper__num {
    display: grid;
    width: 24px;
    height: 24px;
    place-items: center;
    border: 1px solid var(--rp-field-border);
    border-radius: 999px;
    font-size: 0.75rem;
    font-weight: 650;
}

.stepper__step.is-current {
    color: var(--rp-ink);
    font-weight: 650;
}

.stepper__step.is-current .stepper__num {
    border-color: var(--rp-lavender-strong);
    color: var(--rp-white);
    background: var(--rp-lavender-strong);
}

.stepper__step.is-done .stepper__num {
    border-color: var(--rp-lavender-strong);
    color: var(--rp-lavender-strong);
}

.step-title {
    margin: 0 0 0.75rem;
    font-size: 1.125rem;
}

.error-summary {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    margin: 0 0 1rem;
    padding: 0.75rem 1rem;
    border-radius: 14px;
    color: var(--avoid-ink);
    background: var(--avoid-bg);
}

.info-bar {
    display: flex;
    align-items: flex-start;
    gap: 0.625rem;
    margin: 0;
    padding: 0.75rem 1rem;
    border-radius: 14px;
    color: var(--rp-text);
    background: rgb(233 225 250 / 70%);
}

.info-bar .pi {
    margin-top: 0.2rem;
    color: var(--rp-lavender-strong);
}

.action-bar {
    display: flex;
    flex-wrap: wrap;
    justify-content: space-between;
    gap: 0.75rem;
}

/* narrow screens: the main action stays reachable at the bottom without covering content */
@media (max-width: 520px) {
    .action-bar {
        position: sticky;
        bottom: 0;
        z-index: 5;
        margin: 0 -1rem;
        padding: 0.75rem 1rem max(0.75rem, env(safe-area-inset-bottom));
        border-top: 1px solid var(--glass-border);
        background: var(--glass-nav-bg);
        -webkit-backdrop-filter: blur(var(--glass-blur));
        backdrop-filter: blur(var(--glass-blur));
    }

    .action-bar button {
        flex: 1 1 100%;
    }

    .action-bar .primary {
        order: -1;
    }
}
</style>
