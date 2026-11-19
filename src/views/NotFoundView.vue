<script setup>
import ScreenLayout from '../components/ScreenLayout/ScreenLayout.vue'

/** Shown for any address the app doesn't know (D-098). Nothing is lost; it only points back. */
</script>

<template>
    <ScreenLayout>
        <section class="not-found glass" aria-labelledby="not-found-title">
            <span class="icon-tile" aria-hidden="true"><i class="pi pi-compass"></i></span>
            <h1 id="not-found-title">Page not found</h1>
            <p>This address doesn't match a page in RenalPlate. Check the link, or go to one of these pages.</p>
            <div class="not-found__actions">
                <RouterLink class="primary" to="/home">Go to Home</RouterLink>
                <RouterLink class="secondary" to="/meal-records">Open Food Log</RouterLink>
            </div>
        </section>
    </ScreenLayout>
</template>

<style scoped>
.not-found {
    display: grid;
    justify-items: center;
    gap: 0.75rem;
    max-width: 34rem;
    margin: 2rem auto;
    padding: 2rem 1.5rem;
    text-align: center;
}

h1 {
    margin: 0;
}

p {
    margin: 0;
    color: var(--rp-text);
}

.not-found__actions {
    display: flex;
    flex-wrap: wrap;
    justify-content: center;
    gap: 0.75rem;
    margin-top: 0.5rem;
}
</style>
