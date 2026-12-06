<script setup>
/**
 * Small persistent demo indicator (DH-ACC-002 Q5). Shown only in demo mode, on every app screen.
 * Exit demo returns to Welcome with a full reload, so no demo data stays on screen.
 */
import { storage } from '../../api/index.js'
import { exitDemo, DEMO_LABEL } from '../../prototype/demoPersona.js'

function leave() {
    exitDemo(storage)
    window.location.assign('/welcome')
}
</script>

<template>
    <div class="demo-strip" role="status">
        <p class="demo-strip__pill">
            <i class="pi pi-eye" aria-hidden="true"></i>
            <span>{{ DEMO_LABEL }}</span>
            <button type="button" class="demo-strip__exit" @click="leave">Exit demo</button>
        </p>
    </div>
</template>

<style scoped>
.demo-strip {
    display: flex;
    justify-content: center;
    padding: 0.5rem 1rem 0;
}

.demo-strip__pill {
    display: inline-flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: center;
    gap: 0.25rem 0.625rem;
    margin: 0;
    padding: 0.25rem 0.375rem 0.25rem 0.875rem;
    border: 1px solid rgb(106 82 158 / 22%);
    border-radius: 999px;
    color: var(--rp-ink);
    background: rgb(233 225 250 / 80%);
    font-size: 0.8125rem;
    font-weight: 600;
}

.demo-strip__pill .pi {
    color: var(--rp-lavender-strong);
}

.demo-strip__exit {
    min-height: 32px;
    padding: 0.25rem 0.75rem;
    border: 1px solid var(--rp-lavender-strong);
    border-radius: 999px;
    color: var(--rp-lavender-strong);
    background: var(--rp-white);
    font-size: 0.8125rem;
    font-weight: 650;
}

.demo-strip__exit:hover {
    background: var(--rp-lavender-soft);
}
</style>
