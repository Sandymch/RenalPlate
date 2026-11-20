<script setup>
import ScreenLayout from '../components/ScreenLayout/ScreenLayout.vue'

/**
 * Learning, interim page (D-102). No education content is published until it has been checked
 * against trusted sources and reviewed (DH-HOME-001 §7). This page says so plainly and points
 * back to the working parts of the app; it makes no health claims.
 */
</script>

<template>
    <ScreenLayout>
        <div class="learning">
            <h1 class="learning__title">Learning</h1>

            <section class="learning__card glass" aria-labelledby="learning-status">
                <span class="icon-tile" aria-hidden="true"><i class="pi pi-book"></i></span>
                <h2 id="learning-status">Kidney nutrition guides are on the way</h2>
                <p>
                    We're preparing short, plain-language guides about food and CKD. Each guide is checked
                    against trusted sources before it's published, so nothing is shown here yet.
                </p>
                <p class="learning__note">For advice about your own diet, your care team is the best place to ask.</p>
                <div class="learning__actions">
                    <RouterLink class="primary" to="/home">Go to Home</RouterLink>
                    <RouterLink class="secondary" to="/meal-records">Open Food Log</RouterLink>
                </div>
            </section>
        </div>
    </ScreenLayout>
</template>

<style scoped>
.learning {
    display: grid;
    gap: 1.25rem;
}

.learning__title {
    margin: 0;
}

.learning__card {
    display: grid;
    justify-items: start;
    gap: 0.75rem;
    max-width: 44rem;
    padding: clamp(1.25rem, 3vw, 2rem);
}

.learning__card h2 {
    margin: 0;
    font-size: clamp(1.25rem, 1.1rem + 0.5vw, 1.5rem);
}

.learning__card p {
    max-width: 38rem;
    margin: 0;
    color: var(--rp-text);
}

.learning__note {
    color: var(--rp-muted);
    font-size: 0.9375rem;
}

.learning__actions {
    display: flex;
    flex-wrap: wrap;
    gap: 0.75rem;
    margin-top: 0.5rem;
}

@media (max-width: 480px) {
    .learning__actions > * {
        flex: 1 1 100%;
        justify-content: center;
    }
}
</style>
