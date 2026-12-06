<script setup>
import logoUrl from '../../assets/brand/renalplate-logo.png'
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
        <div class="nav-shell glass glass--nav">
            <button class="menu-toggle" type="button" aria-label="Open navigation" aria-haspopup="dialog"
                aria-controls="mobile-navigation" @click="openMenu">
                <span class="hamburger" aria-hidden="true"></span>
            </button>

            <RouterLink class="brand" to="/home">
                <img class="brand-logo" :src="logoUrl" alt="RenalPlate" width="157" height="42">
            </RouterLink>

            <nav class="desktop-nav" aria-label="Main navigation">
                <RouterLink class="nav-link" to="/nutrition-goals">
                    <i class="pi pi-bullseye" aria-hidden="true"></i>
                    My Nutrition
                </RouterLink>
                <RouterLink class="nav-link" to="/meal-records">
                    <i class="pi pi-list" aria-hidden="true"></i>
                    Food Log
                </RouterLink>
                <RouterLink class="nav-link" to="/explore">
                    <i class="pi pi-compass" aria-hidden="true"></i>
                    Explore
                </RouterLink>
                <RouterLink class="nav-link" to="/learning">
                    <i class="pi pi-book" aria-hidden="true"></i>
                    Learning
                </RouterLink>
            </nav>

            <RouterLink class="account-link" to="/account" aria-label="Account">
                <i class="pi pi-user" aria-hidden="true"></i>
            </RouterLink>
        </div>

        <dialog id="mobile-navigation" ref="drawer" class="drawer" aria-label="Navigation menu" @click.self="closeMenu">
            <div class="drawer-panel">
                <div class="drawer-heading">
                    <RouterLink class="brand" to="/home" @click="closeMenu">
                        <img class="brand-logo" :src="logoUrl" alt="RenalPlate" width="157" height="42">
                    </RouterLink>

                    <button class="close-button" type="button" aria-label="Close navigation" autofocus
                        @click="closeMenu">
                        <span aria-hidden="true">×</span>
                    </button>
                </div>

                <nav class="drawer-nav" aria-label="Mobile navigation">
                    <RouterLink class="nav-link" to="/nutrition-goals" @click="closeMenu">
                        <i class="pi pi-bullseye" aria-hidden="true"></i>
                        My Nutrition
                    </RouterLink>
                    <RouterLink class="nav-link" to="/meal-records" @click="closeMenu">
                        <i class="pi pi-list" aria-hidden="true"></i>
                        Food Log
                    </RouterLink>
                    <RouterLink class="nav-link" to="/explore" @click="closeMenu">
                    <i class="pi pi-compass" aria-hidden="true"></i>
                    Explore
                </RouterLink>
                <RouterLink class="nav-link" to="/learning" @click="closeMenu">
                        <i class="pi pi-book" aria-hidden="true"></i>
                        Learning
                    </RouterLink>
                    <RouterLink class="nav-link" to="/account" @click="closeMenu">
                        <i class="pi pi-user" aria-hidden="true"></i>
                        Account
                    </RouterLink>
                </nav>
            </div>
        </dialog>
    </header>
</template>

<style scoped>
.app-header {
    position: sticky;
    top: 0;
    z-index: 20;
    padding: 0.875rem clamp(0.75rem, 2.5vw, 1.5rem) 0;
}

.nav-shell {
    display: flex;
    align-items: center;
    gap: 1rem;
    max-width: 1344px;
    min-height: 64px;
    margin-inline: auto;
    padding: 0.5rem 0.75rem 0.5rem 1.5rem;
    border-radius: 999px;
    color: var(--rp-ink);
}

.brand {
    display: inline-flex;
    align-items: center;
    gap: 0.5rem;
    color: var(--rp-ink);
    font-family: var(--font-display);
    font-size: 1.3125rem;
    font-weight: 750;
    text-decoration: none;
}

.brand-logo {
    display: block;
    width: auto;
    height: 42px;
}

.desktop-nav {
    display: flex;
    flex: 1;
    justify-content: center;
    gap: 0.375rem;
}

.nav-link {
    display: inline-flex;
    align-items: center;
    gap: 0.5rem;
    min-height: 44px;
    padding-inline: 1.125rem;
    border-radius: 999px;
    color: var(--rp-ink);
    font-size: 0.9375rem;
    font-weight: 600;
    text-decoration: none;
    transition: background-color 180ms ease, color 180ms ease;
}

.nav-link .pi {
    font-size: 1rem;
}

.nav-link:hover {
    background: rgb(255 255 255 / 70%);
}

.nav-link.router-link-active {
    color: var(--rp-lavender-strong);
    background: var(--rp-lavender-soft);
    box-shadow: inset 0 0 0 1px rgb(255 255 255 / 80%), 0 2px 8px rgb(106 82 158 / 12%);
}

.account-link {
    display: inline-grid;
    width: 46px;
    height: 46px;
    place-items: center;
    border: 1px solid rgb(255 255 255 / 90%);
    border-radius: 50%;
    color: var(--rp-ink);
    background: rgb(255 255 255 / 75%);
    box-shadow: 0 2px 8px rgb(52 45 92 / 8%);
    text-decoration: none;
    transition: background-color 180ms ease, box-shadow 180ms ease;
}

.account-link:hover {
    background: var(--rp-white);
}

.account-link.router-link-active {
    color: var(--rp-lavender-strong);
    background: var(--rp-lavender-soft);
}

.menu-toggle,
.close-button {
    display: inline-grid;
    min-width: 44px;
    min-height: 44px;
    place-items: center;
    padding: 0;
    border: 1px solid rgb(255 255 255 / 90%);
    border-radius: 14px;
    color: inherit;
    background: rgb(255 255 255 / 75%);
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
    border-radius: 0 24px 24px 0;
    color: var(--rp-ink);
    background: rgb(255 255 255 / 94%);
    box-shadow: 0 12px 36px rgb(52 45 92 / 16%);
}

.drawer::backdrop {
    background: rgb(32 58 57 / 35%);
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
    padding: 1rem 1rem 0.75rem 1.25rem;
    border-bottom: 1px solid var(--rp-border);
}

.drawer-nav {
    display: grid;
    gap: 0.25rem;
    padding: 0.75rem;
}

.drawer-nav .nav-link {
    border-radius: 14px;
}

.app-header :focus-visible {
    outline: 2px solid var(--rp-lavender-strong);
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

@media (max-width: 1100px) {
    .nav-link {
        padding-inline: 0.875rem;
    }
}

@media (max-width: 768px) {
    .nav-shell {
        gap: 0.75rem;
        padding: 0.5rem 0.75rem;
        border-radius: 22px;
    }

    .desktop-nav,
    .account-link {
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
