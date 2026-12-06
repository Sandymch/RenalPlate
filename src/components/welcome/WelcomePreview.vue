<script setup>
/**
 * Decorative product preview for Welcome (ACC-UX-01). Built from the app's own look, not images.
 * Every value is labelled sample data and matches the fictional demo persona; it is hidden from
 * screen readers because the panel beside it carries all the real content.
 */
const rows = [
    { key: 'protein', icon: 'pi-box', label: 'Protein', value: 32, goal: 48, unit: 'g' },
    { key: 'energy', icon: 'pi-bolt', label: 'Energy', value: 1130, goal: 1800, unit: 'kcal' },
]
const pct = (r) => `${Math.round((r.value / r.goal) * 100)}%`
</script>

<template>
    <div class="preview" aria-hidden="true">
        <div class="preview__card preview__card--today glass">
            <p class="preview__head">
                <span>Today</span>
                <span class="preview__sample">Sample data</span>
            </p>
            <div v-for="r in rows" :key="r.key" class="preview__row">
                <p class="preview__label"><i :class="['pi', r.icon]"></i>{{ r.label }}</p>
                <p class="preview__value tabular">{{ r.value.toLocaleString('en-AU') }} <small>/ {{ r.goal.toLocaleString('en-AU') }} {{ r.unit }}</small></p>
                <span class="preview__bar"><span :style="{ width: pct(r) }"></span></span>
            </div>
        </div>
        <div class="preview__card preview__card--food glass">
            <span class="preview__icon"><i class="pi pi-list"></i></span>
            <div>
                <p class="preview__food">Oat porridge</p>
                <p class="preview__meta tabular">1 bowl · 10 g protein · 300 kcal</p>
            </div>
        </div>
        <div class="preview__card preview__card--goal glass">
            <i class="pi pi-bullseye"></i>
            <span>Goal from your care team</span>
        </div>
    </div>
</template>

<style scoped>
.preview {
    position: relative;
    display: grid;
    grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
    gap: 1rem;
    max-width: 40rem;
}

.preview__card {
    border-radius: 20px;
    padding: 1rem 1.125rem;
}

.preview__card--today {
    grid-row: span 2;
    display: grid;
    gap: 0.875rem;
}

.preview__head {
    display: flex;
    justify-content: space-between;
    gap: 0.5rem;
    margin: 0;
    color: var(--rp-ink);
    font-family: var(--font-display);
    font-weight: 700;
}

.preview__sample {
    padding: 0.0625rem 0.5rem;
    border-radius: 999px;
    color: var(--rp-lavender-strong);
    background: var(--rp-lavender-soft);
    font-family: var(--font-body);
    font-size: 0.75rem;
    font-weight: 650;
}

.preview__row {
    display: grid;
    gap: 0.25rem;
}

.preview__label {
    display: flex;
    align-items: center;
    gap: 0.375rem;
    margin: 0;
    color: var(--rp-muted);
    font-size: 0.8125rem;
    font-weight: 600;
}

.preview__label .pi {
    color: var(--rp-lavender);
    font-size: 0.8125rem;
}

.preview__value {
    margin: 0;
    color: var(--rp-ink);
    font-family: var(--font-display);
    font-size: 1.375rem;
    font-weight: 750;
}

.preview__value small {
    color: var(--rp-muted);
    font-family: var(--font-body);
    font-size: 0.8125rem;
    font-weight: 500;
}

.preview__bar {
    display: block;
    height: 6px;
    border-radius: 999px;
    background: rgb(128 103 178 / 14%);
    overflow: hidden;
}

.preview__bar span {
    display: block;
    height: 100%;
    border-radius: inherit;
    background: linear-gradient(90deg, #a998d6, var(--rp-lavender));
}

.preview__card--food {
    display: flex;
    gap: 0.75rem;
    align-items: center;
}

.preview__icon {
    display: grid;
    flex: none;
    place-items: center;
    width: 2.25rem;
    height: 2.25rem;
    border-radius: 12px;
    color: var(--rp-lavender-strong);
    background: var(--rp-lavender-soft);
}

.preview__food,
.preview__meta {
    margin: 0;
}

.preview__food {
    color: var(--rp-ink);
    font-weight: 650;
}

.preview__meta {
    color: var(--rp-muted);
    font-size: 0.8125rem;
}

.preview__card--goal {
    display: flex;
    gap: 0.5rem;
    align-items: center;
    align-self: start;
    color: var(--rp-ink);
    font-size: 0.875rem;
    font-weight: 600;
}

.preview__card--goal .pi {
    color: #3f7d6e;
}

/* phones: one compact card so the entry actions stay near the top */
@media (max-width: 860px) {
    .preview {
        grid-template-columns: minmax(0, 1fr);
        max-width: none;
    }

    .preview__card--today {
        grid-row: auto;
        grid-template-columns: repeat(2, minmax(0, 1fr));
        gap: 0.5rem 1rem;
        padding: 0.875rem 1rem;
    }

    .preview__head {
        grid-column: 1 / -1;
    }

    .preview__value {
        font-size: 1.125rem;
    }

    .preview__card--food,
    .preview__card--goal {
        display: none;
    }
}
</style>
