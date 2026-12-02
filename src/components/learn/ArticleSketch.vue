<script setup>
import { computed } from 'vue'

/**
 * Two small drawings with a sentence beside them, shown after an article's quick answer (D-158).
 * Drawings and layout follow the Learning prototype (RenalPlate Learning Prototype/index.html);
 * drawn as SVG so they stay sharp when zoomed. Decorative: the sentence carries the meaning.
 */
const props = defineProps({
    names: { type: Array, required: true }, // two keys of SHAPES
    caption: { type: String, required: true },
    tone: { type: String, default: 'sand' }, // sand | lavender
})

// [path, fill or null for an outline only]
const SHAPES = {
    kidney: [
        ['M29 18C11 12 7 40 15 57S33 68 35 52C34 43 44 37 39 27Q36 20 29 18Z', '#e8a296'],
        ['M58 18C76 13 84 39 75 57S56 68 55 52C56 44 46 37 51 27Q54 20 58 18Z', '#e8a296'],
        ['M35 43Q42 44 43 66M55 43Q48 45 47 66', null],
    ],
    report: [
        ['M20 10L65 9L75 22L74 70L19 71Z', '#fff9ec'],
        ['M65 10V23L74 22M29 34H63M29 45H58M29 56H61', null],
    ],
    plan: [
        ['M20 16Q45 13 70 16L69 71L20 72Z', '#cae0d4'],
        ['M33 12Q44 7 55 12L55 23H33Z', '#f4e6ae'],
        ['M30 40L35 45L43 34M49 41H60M30 57L35 62L43 51M49 58H60', null],
    ],
    question: [
        ['M9 18Q11 12 23 12L70 13Q84 14 82 29L81 46Q80 56 69 56H39L24 69L24 56Q10 56 9 47Z', '#dfd5eb'],
        ['M36 29Q37 20 47 22Q58 24 52 34L46 39V42M46 48L46 49', null],
    ],
    bento: [
        ['M10 22Q44 17 81 21L79 66Q45 72 12 67Z', '#f0cbb1'],
        ['M16 27H51V61H16ZM56 27H75V41H56ZM56 46H75V61H56Z', '#fff6de'],
        ['M22 42L27 39M32 49L37 45M61 35L69 33M60 52L70 55', null],
    ],
    bowl: [
        ['M12 39Q44 29 77 38Q72 67 45 69Q20 69 12 39Z', '#cdded4'],
        ['M12 39Q45 26 77 38Q46 51 12 39Z', '#f3d8a6'],
        ['M39 35L62 15M48 36L72 17', null],
    ],
    egg: [
        ['M27 58C18 47 28 21 42 17Q56 12 65 40Q73 63 54 68Q37 73 27 58Z', '#fff1d0'],
        ['M37 50Q42 39 54 43Q62 49 55 57Q42 63 37 50Z', '#eab05b'],
    ],
    cup: [
        ['M24 17Q44 12 67 17L60 66Q44 73 31 66Z', '#d0e3dd'],
        ['M27 36Q44 31 63 37M29 24Q45 28 63 24', null],
    ],
    tofu: [
        ['M15 35L47 19L77 29L75 57L47 70L16 59Z', '#e3caa1'],
        ['M15 35L47 19L77 29L47 46Z', '#fff4da'],
        ['M47 46V70M24 48L37 53M55 42L68 36', null],
    ],
    scale: [
        ['M18 29H73L80 66Q46 71 10 66Z', '#d0ddd4'],
        ['M24 18H67L73 29H18Z', '#f0e5ca'],
        ['M33 42H57V56H33Z', '#fff9ed'],
        ['M39 49H51', null],
    ],
    fish: [
        ['M11 42Q41 17 68 39L82 29L79 44L83 56L68 49Q39 69 11 42Z', '#a8c0ac'],
        ['M30 34Q37 44 30 51M23 42L24 42M44 35L51 39', null],
    ],
    pan: [
        ['M11 43Q32 33 60 39L81 28L86 33L62 46Q56 65 35 66Q17 65 11 43Z', '#d4c8dc'],
        ['M22 43Q40 49 57 43M29 32Q21 27 29 19M43 32Q37 26 44 18', null],
    ],
    pack: [
        ['M24 16L63 14L72 25L69 69L23 70L19 24Z', '#f0d4b0'],
        ['M19 24L72 25M30 34H59V59H30ZM36 42H53M36 50H52', null],
    ],
    sauce: [
        ['M34 12H52V24L62 33L61 67H25V35L34 24Z', '#e4ad9d'],
        ['M34 12H52V22H34ZM26 41H61V57H26Z', '#fff3d6'],
    ],
    note: [
        ['M17 18L66 14L71 66L20 70Z', '#fff5d9'],
        ['M26 30L55 28M27 40L53 38M28 51L44 49', null],
        ['M58 57L75 27L81 31L65 61L55 65Z', '#e5aa92'],
    ],
    bars: [
        ['M17 20L17 66L75 66', null],
        ['M26 49H37V65H26ZM43 36H54V65H43ZM60 28H71V65H60Z', '#b7d4c1'],
    ],
    sun: [
        ['M45 26A17 17 0 1 1 44.9 26Z', '#f2cb74'],
        ['M45 10V20M45 65V75M13 43H23M67 43H77M23 21L29 27M61 60L68 67M23 66L29 60M62 26L68 20', null],
    ],
}

const drawings = computed(() => props.names.map((n) => SHAPES[n] ?? []))
</script>

<template>
    <figure class="sketch" :class="`sketch--${tone}`">
        <svg class="sketch__art" viewBox="0 0 360 130" aria-hidden="true" focusable="false">
            <g v-for="(shapes, i) in drawings" :key="i" :transform="`translate(${i ? 206 : 62} 23)`">
                <ellipse cx="45" cy="43" rx="59" ry="44" transform="rotate(-4.6 45 43)" fill="#fff9ed" stroke="none" />
                <path v-for="([d, fill], j) in shapes" :key="j" :d="d" :fill="fill ?? 'none'" />
            </g>
        </svg>
        <figcaption class="sketch__caption">{{ caption }}</figcaption>
    </figure>
</template>

<style scoped>
.sketch {
    display: grid;
    grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
    align-items: center;
    max-width: 52rem;
    margin: 0;
    overflow: hidden;
    border: 1px solid rgb(255 255 255 / 80%);
    border-radius: 20px;
    background: #faf8f1;
}

.sketch__art {
    display: block;
    width: 100%;
    height: auto;
    background: #efe9da;
    stroke: #34372e;
    stroke-width: 2;
    stroke-linecap: round;
    stroke-linejoin: round;
}

.sketch--lavender .sketch__art {
    background: #eae4f0;
}

.sketch__caption {
    max-width: 42ch;
    padding: 1rem 1.5rem;
    color: var(--rp-text);
}

@media (max-width: 590px) {
    .sketch {
        grid-template-columns: 1fr;
    }

    .sketch__caption {
        padding: 0.75rem 1rem;
    }
}
</style>
