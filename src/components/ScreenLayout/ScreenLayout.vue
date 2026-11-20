<script setup>
import AppHeader from './AppHeader.vue'
import AppFooter from './AppFooter.vue'
import DemoStrip from './DemoStrip.vue'
import { dataMode } from '../../api/index.js'
</script>

<template>
    <div class="screen-layout">
        <AppHeader />
        <DemoStrip v-if="dataMode === 'demo'" />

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
    background: transparent;
    color: var(--ink, #24304a);
}

.screen-content {
    flex: 1;
    width: 100%;
    max-width: 1280px;
    margin-inline: auto;
    padding: clamp(1.5rem, 3vw, 2.25rem) clamp(1rem, 3vw, 2rem) 3rem;
}
</style>