<script setup>
import { ref, watch } from 'vue'
import { useRoute } from 'vue-router'

const route = useRoute()
const drawer = ref(null)

function openMenu() {
    drawer.value?.showModal()
}

function closeMenu() {
    drawer.value?.close()
}

watch(() => route.fullPath, closeMenu)
</script>

<template>
    <header class="app-header">
        <div class="brand-row">
            <button class="menu-toggle" type="button" aria-label="Open navigation" aria-haspopup="dialog"
                aria-controls="mobile-navigation" @click="openMenu">
                <span class="hamburger" aria-hidden="true"></span>
            </button>

            <RouterLink class="brand" to="/home">
                <i class="pi pi-home brand-icon" aria-hidden="true"></i>
                <span>RenalPlate</span>
            </RouterLink>
        </div>

        <nav class="desktop-nav" aria-label="Main navigation">
            <RouterLink class="header-link" to="/nutrition-goals">Nutrition Goals</RouterLink>
            <RouterLink class="header-link" to="/meal-records">Meal Records</RouterLink>
            <RouterLink class="header-link" to="/learning">Learning</RouterLink>
            <RouterLink class="header-link account-link" to="/account">Account</RouterLink>
        </nav>

        <dialog id="mobile-navigation" ref="drawer" class="drawer" aria-label="Navigation menu" @click.self="closeMenu">
            <div class="drawer-panel">
                <div class="drawer-heading">
                    <RouterLink class="brand" to="/home" @click="closeMenu">
                        <i class="pi pi-home brand-icon" aria-hidden="true"></i>
                        <span>RenalPlate</span>
                    </RouterLink>

                    <button class="close-button" type="button" aria-label="Close navigation" autofocus
                        @click="closeMenu">
                        <span aria-hidden="true">×</span>
                    </button>
                </div>

                <nav class="drawer-nav" aria-label="Mobile navigation">
                    <RouterLink class="header-link" to="/nutrition-goals" @click="closeMenu">
                        Nutrition Goals
                    </RouterLink>
                    <RouterLink class="header-link" to="/meal-records" @click="closeMenu">
                        Meal Records
                    </RouterLink>
                    <RouterLink class="header-link" to="/learning" @click="closeMenu">
                        Learning
                    </RouterLink>
                    <RouterLink class="header-link" to="/account" @click="closeMenu">
                        Account
                    </RouterLink>
                </nav>
            </div>
        </dialog>
    </header>
</template>

<style scoped>
.app-header {
    --header-padding: clamp(1rem, 3vw, 2rem);
    width: 100%;
    color: var(--ink, #24304a);
    background: linear-gradient(115deg,
            var(--brand-lavender, #c9beff),
            var(--brand-pink, #ffdbfd));
    border-bottom: 1px solid var(--line, #dce1ea);
}

.brand-row,
.desktop-nav {
    display: flex;
    align-items: center;
    padding-inline: var(--header-padding);
}

.brand-row {
    min-height: 64px;
    gap: 0.75rem;
}

.brand {
    color: inherit;
    font-size: 1.375rem;
    font-weight: 750;
    text-decoration: none;
    display: inline-flex;
    align-items: center;
    gap: 0.5rem;
}

.brand-icon {
    color: var(--brand-action, #494dd8);
    font-size: 1.125rem;
}

.desktop-nav {
    gap: 0.5rem;
}

.header-link {
    display: flex;
    align-items: center;
    min-height: 44px;
    padding-inline: 0.875rem;
    color: inherit;
    font-weight: 600;
    text-decoration: none;
}

.desktop-nav .header-link {
    border-bottom: 3px solid transparent;
}

.desktop-nav .header-link.router-link-active {
    border-bottom-color: var(--brand, #6367ff);
}

.account-link {
    margin-inline-start: auto;
}

.header-link:hover {
    background: rgb(255 255 255 / 40%);
}

.menu-toggle,
.close-button {
    display: inline-grid;
    min-width: 44px;
    min-height: 44px;
    place-items: center;
    padding: 0;
    border: 1px solid var(--line, #dce1ea);
    border-radius: 10px;
    color: inherit;
    background: var(--surface, #fff);
    font: inherit;
    cursor: pointer;
}

.menu-toggle {
    display: none;
}

.close-button {
    font-size: 1.5rem;
}

.hamburger {
    box-sizing: border-box;
    width: 20px;
    height: 14px;
    border-block: 2px solid currentColor;
    background: linear-gradient(currentColor, currentColor) center / 100% 2px no-repeat;
}

.drawer {
    position: fixed;
    inset: 0 auto 0 0;
    box-sizing: border-box;
    width: min(20rem, 85vw);
    max-height: none;
    height: 100dvh;
    margin: 0;
    padding: 0;
    border: 0;
    color: var(--ink, #24304a);
    background: var(--surface, #fff);
}

.drawer::backdrop {
    background: rgb(36 48 74 / 45%);
}

.drawer[open] {
    animation: slide-in 180ms ease-out;
}

.drawer-panel {
    min-height: 100%;
}

.drawer-heading {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.75rem;
    padding: 0.75rem 1rem;
    background: linear-gradient(115deg,
            var(--brand-lavender, #c9beff),
            var(--brand-pink, #ffdbfd));
}

.drawer-nav {
    display: grid;
    gap: 0.25rem;
    padding-block: 0.75rem;
}

.drawer-nav .header-link {
    padding-inline: 1.5rem;
    border-radius: 0;
}

.drawer-nav .header-link:hover {
    background: var(--canvas, #f8fafc);
}

.drawer-nav .header-link.router-link-active {
    background-color: #f0edff;
}

.app-header :focus-visible {
    outline: 2px solid var(--brand-action, #494dd8);
    outline-offset: 2px;
}

@keyframes slide-in {
    from {
        transform: translateX(-100%);
    }

    to {
        transform: translateX(0);
    }
}

@media (max-width: 700px) {
    .desktop-nav {
        display: none;
    }

    .menu-toggle {
        display: inline-grid;
    }
}

@media (prefers-reduced-motion: reduce) {
    .drawer[open] {
        animation: none;
    }
}
</style>