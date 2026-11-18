<script setup>
defineProps({
    icon: { type: String, default: 'pi-file' },
    message: { type: String, required: true },
})
</script>

<template>
    <div class="empty-state">
        <span class="empty-state__icon" aria-hidden="true">
            <i :class="['pi', icon]"></i>
        </span>
        <p class="empty-state__message">{{ message }}</p>
    </div>
</template>

<style scoped>
.empty-state {
    display: grid;
    justify-items: center;
    gap: 0.75rem;
    padding: 2rem 1rem;
    border: 1px solid rgb(255 255 255 / 80%);
    border-radius: 18px;
    background: rgb(255 255 255 / 45%);
    text-align: center;
}

.empty-state__icon {
    display: grid;
    width: 64px;
    height: 64px;
    place-items: center;
    border-radius: 18px;
    color: var(--rp-lavender);
    background: linear-gradient(145deg, rgb(255 255 255 / 95%), rgb(233 225 250 / 80%));
    box-shadow: 0 6px 16px rgb(52 45 92 / 8%);
}

.empty-state__icon .pi {
    font-size: 1.5rem;
}

.empty-state__message {
    margin: 0;
    color: var(--rp-text);
    font-weight: 500;
}
</style>
