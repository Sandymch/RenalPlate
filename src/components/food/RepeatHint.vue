<script setup>
import { nextTick, ref, useId } from 'vue'

/**
 * Possible repeat across photos (DH-SPEC-002 §3; D-133). One compact hint per group above the
 * food cards. Keep both, or remove one that the user picks. Never combines, sums or chooses.
 * Emits 'keep' (signature) and 'remove' (item key); the parent owns the list and the undo.
 */
defineProps({
    group: { type: Object, required: true }, // { signature, items: [{ key, name, photoNumber }] }
})
const emit = defineEmits(['keep', 'remove'])
const uid = useId()
const choosing = ref(false)

async function startRemove() {
    choosing.value = true
    await nextTick()
    document.getElementById(`${uid}-choose`)?.focus()
}

async function cancel() {
    choosing.value = false
    await nextTick()
    document.getElementById(`${uid}-remove`)?.focus()
}
</script>

<template>
    <section class="repeat" :aria-labelledby="`${uid}-heading`">
        <h3 :id="`${uid}-heading`" class="repeat__heading">Possible repeat across photos</h3>
        <p>These suggestions have similar names. Are they the same food, or separate portions?</p>
        <ul class="repeat__list">
            <li v-for="it in group.items" :key="it.key">Photo {{ it.photoNumber }} · {{ it.name }}</li>
        </ul>

        <div v-if="!choosing" class="repeat__actions">
            <div class="repeat__action">
                <button class="secondary" type="button" @click="emit('keep', group.signature)">Keep both</button>
                <span class="repeat__why">These are separate foods or portions.</span>
            </div>
            <div class="repeat__action">
                <button :id="`${uid}-remove`" class="secondary" type="button" @click="startRemove">Remove one</button>
                <span class="repeat__why">These suggestions refer to the same food.</span>
            </div>
        </div>

        <div v-else class="repeat__choose" role="group" :aria-labelledby="`${uid}-choose`">
            <p :id="`${uid}-choose`" class="repeat__question" tabindex="-1">Which suggestion would you like to remove?</p>
            <p>Choose the suggestion you don’t want to keep. The other suggestion will remain available for review.</p>
            <div class="repeat__actions">
                <button v-for="it in group.items" :key="it.key" class="secondary" type="button" @click="emit('remove', it.key)">
                    Remove Photo {{ it.photoNumber }} suggestion
                </button>
                <button class="link-button" type="button" @click="cancel">Cancel</button>
            </div>
        </div>
    </section>
</template>

<style scoped>
.repeat {
    display: grid;
    gap: 0.5rem;
    margin-bottom: 1rem;
    padding: 0.875rem 1rem;
    border: 1px solid rgb(90 90 100 / 28%);
    border-radius: 14px;
    background: rgb(240 240 243 / 85%);
    color: var(--rp-text);
}

.repeat p {
    margin: 0;
}

.repeat__heading,
.repeat__question {
    margin: 0;
    color: var(--rp-ink);
    font-size: 1rem;
    font-weight: 700;
}

.repeat__question:focus-visible {
    outline: 2px solid var(--rp-lavender-strong);
    outline-offset: 3px;
}

.repeat__list {
    margin: 0;
    padding-left: 1.25rem;
}

.repeat__actions {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.75rem;
}

.repeat__action {
    display: grid;
    gap: 0.25rem;
}

.repeat__actions button {
    min-height: 44px;
}

.repeat__why {
    color: var(--rp-muted);
    font-size: 0.8125rem;
}
</style>
