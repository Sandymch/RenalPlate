<script setup>
import { ref } from 'vue'

/**
 * "Add food" method menu (v0.1 §1). A modal dialog on wide screens, a bottom sheet on narrow ones.
 * Opening it never starts the camera or asks for permission (A-14). Saved Food is hidden (D-069).
 * Uses the native <dialog>: focus moves into it, Esc closes it, focus returns to the opener.
 */
defineProps({
    dateLabel: { type: String, required: true },
})
const emit = defineEmits(['select'])

const dialog = ref(null)

function open() {
    dialog.value?.showModal()
}

function close() {
    dialog.value?.close()
}

function choose(method) {
    close()
    emit('select', method)
}

// a click on the backdrop (the dialog element itself, outside the panel) closes it
function onDialogClick(event) {
    if (event.target === dialog.value) close()
}

defineExpose({ open, close })
</script>

<template>
    <dialog ref="dialog" class="add-food" aria-labelledby="add-food-title" @click="onDialogClick">
        <div class="add-food__panel glass">
            <header class="add-food__head">
                <h2 id="add-food-title" class="add-food__title">Add food</h2>
                <p class="add-food__date">For {{ dateLabel }}</p>
            </header>

            <div class="add-food__options">
                <button type="button" class="method" @click="choose('photo')">
                    <span class="icon-tile" aria-hidden="true"><i class="pi pi-camera"></i></span>
                    <span class="method__text">
                        <span class="method__title">Food photo</span>
                        <span class="method__desc">Take or choose photos, then check the suggestions.</span>
                    </span>
                </button>
                <button type="button" class="method" @click="choose('manual')">
                    <span class="icon-tile" aria-hidden="true"><i class="pi pi-pencil"></i></span>
                    <span class="method__text">
                        <span class="method__title">Manual log</span>
                        <span class="method__desc">Type each food, its amount and any values you know.</span>
                    </span>
                </button>
            </div>

            <button type="button" class="secondary add-food__cancel" @click="close">Cancel</button>
        </div>
    </dialog>
</template>

<style scoped>
.add-food {
    width: min(30rem, calc(100vw - 2rem));
    max-width: none;
    padding: 0;
    border: 0;
    background: transparent;
    overflow: visible;
}

.add-food::backdrop {
    background: rgb(32 58 57 / 28%);
}

.add-food__panel {
    display: grid;
    gap: 1rem;
    padding: 1.25rem;
    background: var(--glass-field-bg);
}

.add-food__title {
    margin: 0;
    font-size: 1.25rem;
}

.add-food__date {
    margin: 0.25rem 0 0;
    color: var(--rp-muted);
    font-size: 0.875rem;
}

.add-food__options {
    display: grid;
    gap: 0.625rem;
}

.method {
    display: flex;
    align-items: center;
    gap: 0.875rem;
    min-height: 64px;
    padding: 0.75rem 1rem;
    border: 1px solid rgb(106 82 158 / 28%);
    border-radius: 16px;
    background: var(--rp-white);
    text-align: start;
    transition: border-color 160ms ease, box-shadow 160ms ease;
}

.method:hover {
    border-color: rgb(106 82 158 / 55%);
    box-shadow: 0 6px 16px rgb(52 45 92 / 10%);
}

.method__text {
    display: grid;
    gap: 0.125rem;
}

.method__title {
    color: var(--rp-ink);
    font-weight: 650;
}

.method__desc {
    color: var(--rp-muted);
    font-size: 0.875rem;
}

.add-food__cancel {
    justify-self: end;
}

/* narrow screens: bottom sheet */
@media (max-width: 520px) {
    .add-food {
        width: 100vw;
        margin: auto 0 0;
    }

    .add-food__panel {
        padding-bottom: max(1.25rem, env(safe-area-inset-bottom));
        border-radius: 24px 24px 0 0;
    }

    .add-food__cancel {
        justify-self: stretch;
    }
}

@media (prefers-reduced-motion: no-preference) {
    .add-food[open] .add-food__panel {
        animation: rise 180ms ease-out;
    }

    @keyframes rise {
        from {
            opacity: 0;
            transform: translateY(12px);
        }
    }
}
</style>
