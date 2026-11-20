<script setup>
import { computed, useId } from 'vue'
import ChoiceQuestion from './ChoiceQuestion.vue'
import { HEALTH_FIELDS } from '../../config/healthQuestions.js'
import { sectionCounts, isVisible, answerText } from '../../utils/healthDetails.js'
import { formatDate, plural } from '../../utils/format.js'

/**
 * One Health Details section (DH-NG-004 §4, NG-D1, NG-D2, NG-D4). Shows saved answers, or an
 * edit form with its own Save and Cancel. Fields are rendered from config/healthQuestions.js.
 * Follow-ups appear right after their parent only when relevant. Answer counts are plain
 * counts, never a score.
 */
const props = defineProps({
    section: { type: Object, required: true }, // a HEALTH_SECTIONS entry
    answers: { type: Object, required: true }, // saved answers (answersFrom)
    editing: { type: Boolean, default: false },
    saving: { type: Boolean, default: false },
    errors: { type: Object, default: () => ({}) },
    feedback: { type: String, default: '' },
})
const draft = defineModel('draft', { type: Object, default: () => ({}) })
const emit = defineEmits(['edit', 'save', 'cancel'])
const uid = useId()

const counts = computed(() => sectionCounts(props.section.key, props.answers))

/** Main fields with their follow-ups placed right after the parent; extras go last. */
function ordered(source, includeHidden) {
    const list = []
    const followUps = props.section.followUps ?? []
    for (const key of [...props.section.core, ...(props.section.optional ?? [])]) {
        if (HEALTH_FIELDS[key].extra) continue
        list.push(key)
        for (const f of followUps) {
            if (HEALTH_FIELDS[f].parent === key && (includeHidden || isVisible(f, source))) list.push(f)
        }
    }
    return list
}
const viewFields = computed(() => ordered(props.answers, false))
const formFields = computed(() => ordered(draft.value, false))
const extraFields = computed(() => (props.section.optional ?? []).filter((k) => HEALTH_FIELDS[k].extra))
const extrasAnswered = computed(() => extraFields.value.some((k) => props.answers[k]))

const fieldId = (key) => `health-${key}`
const viewText = (key) => {
    const v = props.answers[key]
    if (HEALTH_FIELDS[key].kind === 'date') return v ? formatDate(v) : null
    if (HEALTH_FIELDS[key].kind === 'flag') return v === true ? 'Not known' : null
    return answerText(key, v)
}
const isFollowUp = (key) => Boolean(HEALTH_FIELDS[key].parent)
const describedBy = (key) => [HEALTH_FIELDS[key].hint ? `${fieldId(key)}-hint` : null, props.errors[key] ? `${fieldId(key)}-error` : null]
    .filter(Boolean).join(' ') || undefined
const weightDetailsLocked = computed(() => draft.value.previousWeightUnknown === true)
</script>

<template>
    <section class="health-section" :aria-labelledby="`${uid}-title`">
        <header class="health-section__head">
            <span class="health-section__icon" aria-hidden="true"><i :class="['pi', section.icon]"></i></span>
            <div class="health-section__heading">
                <h3 :id="`${uid}-title`" class="health-section__title">{{ section.title }}</h3>
                <p class="health-section__count">
                    {{ counts.answered }} of {{ plural(counts.total, 'question') }} answered<template v-if="counts.followUps">
                        · follow-up {{ counts.followUps.answered }} of {{ counts.followUps.total }}</template>
                </p>
            </div>
            <button v-if="!editing" class="secondary health-section__edit" type="button" :aria-label="`Edit ${section.title.toLowerCase()}`"
                @click="emit('edit')">
                <i class="pi pi-pencil" aria-hidden="true"></i>
                Edit
            </button>
        </header>

        <form v-if="editing" class="health-section__form" novalidate @submit.prevent="emit('save')">
            <p v-if="section.intro" class="field-hint">{{ section.intro }}</p>
            <div class="health-section__fields">
                <template v-for="key in formFields" :key="key">
                    <ChoiceQuestion v-if="HEALTH_FIELDS[key].kind === 'choice'" v-model="draft[key]" :name="fieldId(key)"
                        :class="{ 'is-follow-up': isFollowUp(key) }" :label="HEALTH_FIELDS[key].label" :hint="HEALTH_FIELDS[key].hint"
                        :options="HEALTH_FIELDS[key].options" :error="errors[key]" />

                    <label v-else-if="HEALTH_FIELDS[key].kind === 'flag'" class="check-row is-follow-up">
                        <input v-model="draft[key]" type="checkbox">
                        <span>{{ HEALTH_FIELDS[key].label }}</span>
                    </label>

                    <div v-else :class="['field', { 'is-follow-up': isFollowUp(key) }]">
                        <label class="field-label" :for="fieldId(key)">
                            {{ HEALTH_FIELDS[key].label }}
                            <small v-if="(section.optional ?? []).includes(key)">Optional</small>
                        </label>
                        <select v-if="HEALTH_FIELDS[key].kind === 'select'" :id="fieldId(key)" v-model="draft[key]"
                            :aria-invalid="Boolean(errors[key])" :aria-describedby="describedBy(key)">
                            <option value="">Not specified</option>
                            <option v-for="o in HEALTH_FIELDS[key].options" :key="o.value" :value="o.value">{{ o.label }}</option>
                        </select>
                        <input v-else :id="fieldId(key)" v-model="draft[key]"
                            :type="HEALTH_FIELDS[key].kind === 'date' ? 'date' : 'text'"
                            :inputmode="HEALTH_FIELDS[key].kind === 'integer' ? 'numeric' : HEALTH_FIELDS[key].kind === 'number' ? 'decimal' : undefined"
                            :placeholder="HEALTH_FIELDS[key].placeholder"
                            :disabled="(key === 'previousWeightKg' || key === 'previousWeightOn') && weightDetailsLocked"
                            :aria-invalid="Boolean(errors[key])" :aria-describedby="describedBy(key)">
                        <span v-if="HEALTH_FIELDS[key].hint" :id="`${fieldId(key)}-hint`" class="field-hint">{{ HEALTH_FIELDS[key].hint }}</span>
                        <span v-if="errors[key]" :id="`${fieldId(key)}-error`" class="field-error" role="alert">{{ errors[key] }}</span>
                    </div>
                </template>
            </div>

            <details v-if="extraFields.length" class="health-section__extra" :open="extrasAnswered">
                <summary>Additional information <small>Optional</small></summary>
                <p class="field-hint">These notes don't change any calculation.</p>
                <div class="health-section__fields">
                    <div v-for="key in extraFields" :key="key" class="field">
                        <label class="field-label" :for="fieldId(key)">{{ HEALTH_FIELDS[key].label }} <small>Optional</small></label>
                        <input :id="fieldId(key)" v-model="draft[key]" type="text" :placeholder="HEALTH_FIELDS[key].placeholder"
                            :aria-invalid="Boolean(errors[key])" :aria-describedby="errors[key] ? `${fieldId(key)}-error` : undefined">
                        <span v-if="errors[key]" :id="`${fieldId(key)}-error`" class="field-error" role="alert">{{ errors[key] }}</span>
                    </div>
                </div>
            </details>

            <div class="form-actions">
                <button class="primary" :disabled="saving">{{ saving ? 'Saving…' : `Save ${section.title.toLowerCase()}` }}</button>
                <button class="secondary" type="button" @click="emit('cancel')">Cancel</button>
            </div>
        </form>

        <dl v-else class="health-section__answers">
            <div v-for="key in viewFields" :key="key" :class="['answer', { 'answer--follow-up': isFollowUp(key) }]">
                <dt>{{ HEALTH_FIELDS[key].viewLabel ?? HEALTH_FIELDS[key].label }}</dt>
                <dd :class="{ 'is-empty': viewText(key) === null }">{{ viewText(key) ?? 'Not answered' }}</dd>
            </div>
            <div v-for="key in extraFields.filter((k) => answers[k])" :key="key" class="answer">
                <dt>{{ HEALTH_FIELDS[key].label }}</dt>
                <dd>{{ answers[key] }}</dd>
            </div>
        </dl>

        <p class="section-feedback" role="status">{{ feedback }}</p>
    </section>
</template>

<style scoped>
.health-section {
    display: grid;
    gap: 0.75rem;
    padding: 1rem 1.125rem;
    border: 1px solid rgb(255 255 255 / 85%);
    border-radius: 18px;
    background: rgb(255 255 255 / 55%);
}

.health-section__head {
    display: grid;
    grid-template-columns: auto minmax(0, 1fr) auto;
    align-items: center;
    gap: 0.75rem;
}

.health-section__icon {
    display: inline-grid;
    width: 2.25rem;
    height: 2.25rem;
    place-items: center;
    border-radius: 12px;
    color: var(--rp-lavender-strong);
    background: rgb(233 225 250 / 70%);
}

.health-section__title {
    margin: 0;
    font-size: 1.0625rem;
}

.health-section__count {
    margin: 0.125rem 0 0;
    color: var(--rp-muted);
    font-size: 0.875rem;
}

.health-section__edit {
    min-height: 44px;
}

.health-section__form {
    display: grid;
    gap: 1rem;
}

.health-section__fields {
    display: grid;
    gap: 1rem;
}

.health-section__fields .field {
    max-width: 24rem;
}

.is-follow-up {
    margin-left: 0.25rem;
    padding-left: 1rem;
    border-left: 3px solid rgb(106 82 158 / 25%);
}

.check-row {
    display: flex;
    align-items: center;
    gap: 0.625rem;
    min-height: 44px;
    color: var(--rp-ink);
    cursor: pointer;
}

.check-row input {
    width: 1.125rem;
    height: 1.125rem;
    margin: 0;
    accent-color: var(--rp-lavender-strong);
}

.health-section__extra {
    padding: 0.75rem 1rem;
    border: 1px dashed rgb(106 82 158 / 30%);
    border-radius: 14px;
}

.health-section__extra summary {
    min-height: 32px;
    color: var(--rp-ink);
    font-weight: 650;
    cursor: pointer;
}

.health-section__extra .field-hint {
    margin: 0.25rem 0 0.75rem;
}

input,
select {
    width: 100%;
    min-width: 0;
    min-height: 46px;
    padding: 0.625rem 0.875rem;
    border: 1px solid var(--rp-field-border);
    border-radius: 12px;
    color: var(--rp-ink);
    background-color: var(--glass-field-bg);
    font-size: 1rem;
}

input[type="checkbox"] {
    width: 1.125rem;
    min-height: 0;
    padding: 0;
}

input:disabled {
    opacity: 0.55;
}

input:focus-visible,
select:focus-visible {
    outline: none;
    border-color: var(--rp-lavender-strong);
    box-shadow: 0 0 0 3px rgb(106 82 158 / 25%);
}

.health-section__answers {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(13rem, 100%), 1fr));
    gap: 0.5rem 1rem;
    margin: 0;
}

.answer {
    display: grid;
    gap: 0.125rem;
    min-width: 0;
}

.answer dt {
    color: var(--rp-muted);
    font-size: 0.8125rem;
}

.answer dd {
    margin: 0;
    color: var(--rp-ink);
    font-weight: 600;
    overflow-wrap: anywhere;
}

.answer dd.is-empty {
    color: var(--rp-muted);
    font-style: italic;
    font-weight: 400;
}

.answer--follow-up dt::before {
    content: "↳ ";
}

@media (max-width: 480px) {
    .health-section__head {
        grid-template-columns: auto minmax(0, 1fr);
    }

    .health-section__edit {
        grid-column: 1 / -1;
        justify-self: start;
    }
}
</style>
