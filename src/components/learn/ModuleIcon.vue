<script setup>
/**
 * Small coloured icons for the six Learning modules (D-147). Simple original drawings in the app's
 * soft style; decorative only, the module title says what it is.
 */
defineProps({ topic: { type: String, required: true } })
</script>

<template>
    <svg class="module-icon" viewBox="0 0 32 32" aria-hidden="true" focusable="false">
        <template v-if="topic === 'getting-to-know-ckd'">
            <path d="M14 6.5c-4.6-1.6-9 2.3-9 8.4 0 6.3 3.6 11.2 7.6 10.6 2.6-.4 3-3.1 1.6-5-1.2-1.7-1.2-4 0-5.7 1.7-2.4 2.6-7.3-.2-8.3Z" fill="#f0a197" stroke="#c4574b" stroke-width="1.6" stroke-linejoin="round" />
            <path d="M18 6.5c4.6-1.6 9 2.3 9 8.4 0 6.3-3.6 11.2-7.6 10.6-2.6-.4-3-3.1-1.6-5 1.2-1.7 1.2-4 0-5.7-1.7-2.4-2.6-7.3.2-8.3Z" fill="#f0a197" stroke="#c4574b" stroke-width="1.6" stroke-linejoin="round" />
            <path d="M9.5 12q1.2-2 3-2.4M22.5 12q-1.2-2-3-2.4" fill="none" stroke="#fff" stroke-width="1.4" stroke-linecap="round" />
        </template>
        <template v-else-if="topic === 'understanding-nutrients'">
            <path d="M14.5 18h3l1 9h-5Z" fill="#8cc79a" stroke="#3f8a55" stroke-width="1.6" stroke-linejoin="round" />
            <circle cx="10" cy="14" r="5" fill="#6bb57e" stroke="#3f8a55" stroke-width="1.6" />
            <circle cx="22" cy="14" r="5" fill="#6bb57e" stroke="#3f8a55" stroke-width="1.6" />
            <circle cx="16" cy="10" r="5.5" fill="#7cc28d" stroke="#3f8a55" stroke-width="1.6" />
        </template>
        <template v-else-if="topic === 'food-portions-exchanges'">
            <path d="M5 17c0-5.5 4.8-9 11-9 6.7 0 11 3.8 11 8.6 0 5-5 8.4-11.4 8.4C9.3 25 5 21.7 5 17Z" fill="#fff" stroke="#b9a47a" stroke-width="1.6" />
            <circle cx="14.5" cy="16.5" r="4.6" fill="#f5bd45" stroke="#d1921b" stroke-width="1.4" />
            <path d="M12.6 14.8q.9-1 2.2-1" fill="none" stroke="#fff" stroke-width="1.2" stroke-linecap="round" />
        </template>
        <template v-else-if="topic === 'everyday-food-decisions'">
            <path d="M10 13 13.5 6M22 13 18.5 6" fill="none" stroke="#6a529e" stroke-width="1.8" stroke-linecap="round" />
            <path d="M4.5 13h23l-2.6 12.2a1.6 1.6 0 0 1-1.6 1.3H8.7a1.6 1.6 0 0 1-1.6-1.3Z" fill="#c9b8ef" stroke="#6a529e" stroke-width="1.8" stroke-linejoin="round" />
            <path d="M12 16.5v7M16 16.5v7M20 16.5v7M6.6 20h18.8" fill="none" stroke="#6a529e" stroke-width="1.4" stroke-linecap="round" />
        </template>
        <template v-else-if="topic === 'records-and-goals'">
            <rect x="6" y="16" width="5" height="10" rx="1.2" fill="#7cc6a0" stroke="#2f8a5f" stroke-width="1.6" />
            <rect x="13.5" y="11" width="5" height="15" rx="1.2" fill="#55b386" stroke="#2f8a5f" stroke-width="1.6" />
            <rect x="21" y="6" width="5" height="20" rx="1.2" fill="#3f9a70" stroke="#2f8a5f" stroke-width="1.6" />
        </template>
        <template v-else>
            <rect x="7" y="6.5" width="18" height="21" rx="2.5" fill="#efe9fb" stroke="#6a529e" stroke-width="1.8" />
            <rect x="12" y="4.5" width="8" height="4.5" rx="1.5" fill="#c9b8ef" stroke="#6a529e" stroke-width="1.6" />
            <path d="m11.5 18 3.2 3.2 6-6.4" fill="none" stroke="#6a529e" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" />
        </template>
    </svg>
</template>

<style scoped>
.module-icon {
    display: block;
    width: 100%;
    height: 100%;
}
</style>
