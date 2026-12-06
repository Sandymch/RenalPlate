<script setup>
import { reactive, useId } from 'vue'
import FoodIllustration from './FoodIllustration.vue'

/**
 * Serving comparison cards (LEARN-HUB-001). Closed, each card shows its picture, food name,
 * edible food weight and estimated protein, so the two numbers can be compared without opening
 * anything. Opening a card adds estimated energy, how the weight is measured and the source page.
 * Every card opens and closes on its own; several can be open at once. The whole card head is one
 * button (aria-expanded), so it works with a keyboard and a screen reader.
 */
defineProps({
    cards: { type: Array, required: true },
    note: { type: String, default: '' },
    headingLevel: { type: Number, default: 2 },
})

const uid = useId()
const open = reactive({})
const toggle = (i) => (open[i] = !open[i])
</script>

<template>
    <section class="servings" :aria-labelledby="`${uid}-title`">
        <component :is="`h${headingLevel}`" :id="`${uid}-title`" class="servings__title">Compare five food servings</component>
        <p v-if="note" class="servings__note">
            <i class="pi pi-info-circle" aria-hidden="true"></i>
            <span>{{ note }}</span>
        </p>
        <ul class="servings__grid">
            <li v-for="(c, i) in cards" :key="c.name" class="serving" :class="{ 'serving--open': open[i] }">
                <button class="serving__head" type="button" :aria-expanded="open[i] ? 'true' : 'false'" :aria-controls="`${uid}-panel-${i}`" @click="toggle(i)">
                    <span class="serving__art"><FoodIllustration :food="c.illustration" /></span>
                    <span class="serving__text">
                        <span class="serving__name">{{ c.name }}</span>
                        <span class="serving__value"><span class="serving__label">Edible food weight</span> <strong>{{ c.weight }}</strong></span>
                        <span class="serving__value"><span class="serving__label">Estimated protein</span> <strong>{{ c.protein }}</strong></span>
                    </span>
                    <span class="serving__toggle" aria-hidden="true"><i :class="['pi', open[i] ? 'pi-minus' : 'pi-plus']"></i></span>
                </button>
                <div v-show="open[i]" :id="`${uid}-panel-${i}`" class="serving__panel">
                    <dl>
                        <div>
                            <dt>Estimated energy</dt>
                            <dd>{{ c.energy }}</dd>
                        </div>
                        <div>
                            <dt>Weight measured as</dt>
                            <dd>{{ c.basis }}</dd>
                        </div>
                        <div>
                            <dt>Source</dt>
                            <dd>
                                <a v-if="c.sourceUrl" :href="c.sourceUrl" target="_blank" rel="noopener noreferrer">{{ c.source }}<span class="sr-only"> (opens in a new tab)</span></a>
                                <template v-else>{{ c.source }}</template>
                            </dd>
                        </div>
                    </dl>
                </div>
            </li>
        </ul>
    </section>
</template>

<style scoped>
.servings {
    display: grid;
    gap: 0.75rem;
    min-width: 0;
}

.servings__title {
    margin: 0;
    font-size: clamp(1.125rem, 1.05rem + 0.3vw, 1.3rem);
}

.servings__note {
    display: flex;
    gap: 0.5rem;
    margin: 0;
    color: var(--rp-muted);
    font-size: 0.9375rem;
}

.servings__note .pi {
    margin-top: 0.2rem;
}

.servings__grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(min(100%, 10.5rem), 1fr));
    align-items: start;
    gap: 0.875rem;
    margin: 0;
    padding: 0;
    list-style: none;
}

.serving {
    min-width: 0;
    overflow: hidden;
    border: 1px solid rgb(52 45 92 / 14%);
    border-radius: 16px;
    background: rgb(255 255 255 / 82%);
}

.serving--open {
    border-color: rgb(106 82 158 / 40%);
}

.serving__head {
    position: relative;
    display: grid;
    width: 100%;
    padding: 0;
    border: 0;
    border-radius: 0;
    color: inherit;
    background: transparent;
    font: inherit;
    text-align: left;
    cursor: pointer;
}

.serving__head:focus-visible {
    outline: 3px solid var(--rp-lavender-strong);
    outline-offset: -3px;
    border-radius: 16px;
}

.serving__art {
    display: block;
    min-width: 0;
}

.serving__text {
    display: grid;
    gap: 0.25rem;
    padding: 0.75rem 0.875rem 0.875rem;
    min-width: 0;
}

.serving__name {
    font-weight: 700;
    line-height: 1.25;
    overflow-wrap: anywhere;
}

.serving__value {
    display: flex;
    flex-wrap: wrap;
    justify-content: space-between;
    align-items: baseline;
    gap: 0 0.5rem;
    font-size: 0.875rem;
}

.serving__label {
    color: var(--rp-muted);
    font-size: 0.8125rem;
}

.serving__toggle {
    position: absolute;
    top: 0.625rem;
    right: 0.625rem;
    display: grid;
    width: 1.75rem;
    height: 1.75rem;
    place-items: center;
    border: 1px solid rgb(52 45 92 / 22%);
    border-radius: 50%;
    color: var(--rp-lavender-strong);
    background: var(--rp-white);
    font-size: 0.75rem;
}

.serving--open .serving__toggle {
    background: var(--rp-lavender-soft);
}

.serving__panel {
    padding: 0 0.875rem 0.875rem;
}

.serving__panel dl {
    display: grid;
    gap: 0.5rem;
    margin: 0;
    padding-top: 0.625rem;
    border-top: 1px solid rgb(52 45 92 / 12%);
    font-size: 0.875rem;
}

.serving__panel dt {
    color: var(--rp-muted);
}

.serving__panel dd {
    margin: 0;
    font-weight: 600;
}

.serving__panel a {
    color: var(--rp-lavender-strong);
    overflow-wrap: anywhere;
}

/* phones: one column of horizontal cards, small picture on the left */
@media (max-width: 600px) {
    .servings__grid {
        grid-template-columns: 1fr;
    }

    .serving__head {
        grid-template-columns: 6.5rem minmax(0, 1fr);
        align-items: center;
    }

    .serving__art {
        align-self: stretch;
        display: grid;
        align-items: center;
    }

    .serving__text {
        padding: 0.75rem 2.75rem 0.75rem 0.75rem;
    }

    .serving__toggle {
        top: 50%;
        transform: translateY(-50%);
    }
}
</style>
