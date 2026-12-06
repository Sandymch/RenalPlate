<script setup>
import { ref, useId } from 'vue'

/**
 * Small confirmation dialog. `ask()` opens it and resolves true (confirm) or false (cancel,
 * Esc or backdrop). Uses the native <dialog>: focus moves in and returns to the opener.
 * Focus starts on the safe choice (cancel).
 */
defineProps({
    title: { type: String, required: true },
    message: { type: String, default: '' },
    confirmLabel: { type: String, default: 'Confirm' },
    cancelLabel: { type: String, default: 'Cancel' },
})

// unique ids: a page can hold more than one confirmation dialog
const uid = useId()
const titleId = `confirm-title-${uid}`
const messageId = `confirm-message-${uid}`

const dialog = ref(null)
const cancelButton = ref(null)
let resolver = null

function settle(answer) {
    if (resolver) resolver(answer)
    resolver = null
    if (dialog.value?.open) dialog.value.close()
}

function ask() {
    return new Promise((resolve) => {
        resolver = resolve
        dialog.value?.showModal()
        cancelButton.value?.focus()
    })
}

function onBackdrop(event) {
    if (event.target === dialog.value) settle(false)
}

defineExpose({ ask })
</script>

<template>
    <dialog ref="dialog" class="confirm" :aria-labelledby="titleId" :aria-describedby="message ? messageId : undefined"
        @cancel.prevent="settle(false)" @click="onBackdrop">
        <div class="confirm__panel glass">
            <h2 :id="titleId" class="confirm__title">{{ title }}</h2>
            <p v-if="message" :id="messageId" class="confirm__message">{{ message }}</p>
            <div class="confirm__actions">
                <button ref="cancelButton" class="secondary" type="button" @click="settle(false)">{{ cancelLabel }}</button>
                <button class="primary" type="button" @click="settle(true)">{{ confirmLabel }}</button>
            </div>
        </div>
    </dialog>
</template>

<style scoped>
.confirm {
    width: min(26rem, calc(100vw - 2rem));
    max-width: none;
    padding: 0;
    border: 0;
    background: transparent;
    overflow: visible;
}

.confirm::backdrop {
    background: rgb(32 58 57 / 28%);
}

.confirm__panel {
    display: grid;
    gap: 0.75rem;
    padding: 1.25rem;
    background: var(--glass-field-bg);
}

.confirm__title {
    margin: 0;
    font-size: 1.125rem;
}

.confirm__message {
    margin: 0;
    color: var(--rp-text);
}

.confirm__actions {
    display: flex;
    flex-wrap: wrap;
    justify-content: flex-end;
    gap: 0.75rem;
    margin-top: 0.25rem;
}

@media (max-width: 420px) {
    .confirm__actions {
        flex-direction: column-reverse;
    }

    .confirm__actions button {
        width: 100%;
    }
}
</style>
