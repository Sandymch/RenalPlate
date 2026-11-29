<script setup>
import { ref, useId, nextTick } from 'vue'
import ArticleContent from './ArticleContent.vue'

/**
 * A Learn article opened from Food Review (DH-SPEC-002 §5.8, §5.9). It opens over the review
 * instead of navigating away, so the unsaved food, names, portions, nutrition and photos all stay
 * exactly as they were. Native <dialog>: focus moves in and returns to the "Learn more" button.
 */
const uid = useId()
const titleId = `learn-dialog-title-${uid}`
const dialog = ref(null)
const closeButton = ref(null)
const article = ref(null)

async function open(a) {
    article.value = a
    await nextTick()
    dialog.value?.showModal()
    closeButton.value?.focus()
}

function close() {
    if (dialog.value?.open) dialog.value.close()
}

function onBackdrop(event) {
    if (event.target === dialog.value) close()
}

defineExpose({ open })
</script>

<template>
    <dialog ref="dialog" class="learn-dialog" :aria-labelledby="titleId" @click="onBackdrop" @close="article = null">
        <div v-if="article" class="learn-dialog__panel">
            <div class="learn-dialog__bar">
                <button ref="closeButton" class="secondary learn-dialog__back" type="button" @click="close">
                    <i class="pi pi-arrow-left" aria-hidden="true"></i>
                    Back to food review
                </button>
            </div>
            <ArticleContent :article="article" :title-id="titleId" :level="2" />
        </div>
    </dialog>
</template>

<style scoped>
.learn-dialog {
    width: min(46rem, calc(100vw - 1.5rem));
    max-height: calc(100dvh - 1.5rem);
    padding: 0;
    border: 0;
    border-radius: 20px;
    color: var(--rp-ink);
    background: var(--rp-white);
    box-shadow: 0 24px 60px rgb(52 45 92 / 22%);
}

.learn-dialog::backdrop {
    background: rgb(32 58 57 / 28%);
}

.learn-dialog__panel {
    display: grid;
    gap: 1rem;
    padding: clamp(1rem, 3vw, 1.75rem);
}

.learn-dialog__bar {
    position: sticky;
    top: calc(-1 * clamp(1rem, 3vw, 1.75rem));
    z-index: 1;
    margin: calc(-1 * clamp(1rem, 3vw, 1.75rem)) calc(-1 * clamp(1rem, 3vw, 1.75rem)) 0;
    padding: 0.75rem clamp(1rem, 3vw, 1.75rem);
    background: var(--rp-white);
    border-bottom: 1px solid rgb(52 45 92 / 10%);
}

.learn-dialog__back {
    display: inline-flex;
    align-items: center;
    gap: 0.375rem;
}
</style>
