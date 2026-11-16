<script setup>
import AppHeader from './AppHeader.vue'
import AppFooter from './AppFooter.vue'
</script>

<template>
    <div class="screen-layout">
        <AppHeader />

        <main id="main-content" class="screen-content">
            <slot></slot>
        </main>

        <AppFooter />
    </div>
</template>

<style scoped>
.screen-layout {
    display: flex;
    flex-direction: column;
    min-height: 100dvh;
    width: 100%;
    background: var(--canvas, #f8fafc);
    color: var(--ink, #24304a);
}

.screen-content {
    flex: 1;
    width: 100%;
    padding: 1.25rem clamp(1rem, 3vw, 2rem) 2rem;
}
</style>