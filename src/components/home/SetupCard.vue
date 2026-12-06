<script setup>
/**
 * "Make RenalPlate yours" (DH-ACC-002 §13): what is still open, from saved data only.
 * Links go to the existing My Nutrition tabs. Dismissible; never blocks Log food; no scores.
 */
defineProps({ items: { type: Array, required: true } })
const emit = defineEmits(['dismiss'])
</script>

<template>
    <section class="setup glass" aria-labelledby="setup-title">
        <div class="setup__head">
            <div>
                <h2 id="setup-title" class="setup__title">Make RenalPlate yours</h2>
                <p class="setup__text">Add a few details whenever you’re ready.</p>
            </div>
            <button type="button" class="setup__close" aria-label="Dismiss Make RenalPlate yours" @click="emit('dismiss')">
                <i class="pi pi-times" aria-hidden="true"></i>
            </button>
        </div>
        <ul class="setup__list">
            <li v-for="item in items" :key="item.key">
                <RouterLink class="setup__link" :to="{ path: '/nutrition-goals', query: item.tab === 'plans' ? {} : { tab: item.tab } }">
                    <i :class="['pi', item.icon]" aria-hidden="true"></i>
                    {{ item.label }}
                    <i class="pi pi-arrow-right setup__arrow" aria-hidden="true"></i>
                </RouterLink>
            </li>
        </ul>
    </section>
</template>

<style scoped>
.setup {
    display: grid;
    gap: 0.875rem;
    padding: 1.125rem clamp(1rem, 2.5vw, 1.5rem);
    border-radius: var(--glass-radius);
}

.setup__head {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    gap: 1rem;
    align-items: start;
}

.setup__title {
    margin: 0;
    font-size: 1.125rem;
}

.setup__text {
    margin: 0.125rem 0 0;
    color: var(--rp-muted);
    font-size: 0.9375rem;
}

.setup__close {
    display: grid;
    place-items: center;
    width: 44px;
    height: 44px;
    border: 0;
    border-radius: 12px;
    color: var(--rp-muted);
    background: transparent;
    cursor: pointer;
}

.setup__close:hover {
    color: var(--rp-ink);
    background: rgb(255 255 255 / 70%);
}

.setup__list {
    display: flex;
    flex-wrap: wrap;
    gap: 0.625rem;
    margin: 0;
    padding: 0;
    list-style: none;
}

.setup__link {
    display: inline-flex;
    align-items: center;
    gap: 0.5rem;
    min-height: 44px;
    padding: 0.5rem 1rem;
    border: 1px solid rgb(106 82 158 / 30%);
    border-radius: 999px;
    color: var(--rp-lavender-strong);
    background: rgb(255 255 255 / 75%);
    font-weight: 650;
    text-decoration: none;
}

.setup__link:hover {
    background: var(--rp-lavender-soft);
}

.setup__arrow {
    font-size: 0.75rem;
}

@media (max-width: 560px) {
    .setup__list li,
    .setup__link {
        width: 100%;
    }
}
</style>
