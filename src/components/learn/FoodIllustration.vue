<script setup>
import { computed } from 'vue'

/**
 * Small hand-drawn food illustrations for serving cards (LEARN-HUB-001). Every drawing sits in the
 * same frame at a similar size on purpose, so picture size never hints at weight. Decorative only:
 * the card text carries the name and numbers. Egg, tofu and chicken shapes come from Lenina's
 * serving prototype; milkfish is drawn as a fillet slice (to be checked by the clinical team).
 */
const props = defineProps({ food: { type: String, required: true } })

const INK = '#34352c'
const DRAWINGS = {
    egg: {
        tile: '#f6eacb',
        paths: [
            ['M59 83C49 70 54 51 67 34C78 20 94 25 104 42C116 64 112 81 100 90C87 99 68 94 59 83Z', '#efbc83'],
            ['M103 91C90 80 101 61 119 48C132 37 149 41 157 53C165 65 161 82 147 92C132 102 113 102 103 91Z', '#fff8e2'],
            ['M117 81C110 75 117 64 126 60C138 54 149 58 149 68C149 80 130 88 117 81Z', '#edab46'],
            ['M63 68Q63 53 75 43M120 71q6-6 13-6', null],
        ],
    },
    'traditional-tofu': {
        tile: '#e7ebd9',
        paths: [
            ['M51 61l49-29 62 20-5 35-51 22-54-20z', '#ddbc86'],
            ['M51 61l49-29 62 20-53 25z', '#fff3cf'],
            ['M109 77l-3 32M60 73l29 10m-29-3 26 11m29 9 24-12', null],
            ['M76 54l6-2m10 8 5-2m19-10 7 2m9 11 4-2m-26 6 5-2', null],
        ],
    },
    'soft-tofu': {
        tile: '#eee6f5',
        paths: [
            ['M48 63Q50 55 65 52l47-17q8-2 17 2l30 14q9 3 9 12l-3 21q0 8-10 12l-48 15q-8 2-15-1L55 96q-8-2-8-10z', '#ddd2bb'],
            ['M48 63q3-6 15-9l47-18q8-3 19 1l30 14q13 6 6 14l-55 18q-8 3-16-1L54 68z', '#fffaf0'],
            ['M103 86v16M66 59q16-7 29-10M123 98l25-8M71 86l10 4', null],
        ],
    },
    'fish-fillet': {
        tile: '#e1eee9',
        paths: [
            ['M42 84Q38 66 62 59L148 45Q170 42 174 58Q177 75 158 84L78 101Q50 106 42 84Z', '#f0dccd'],
            ['M44 72Q50 61 66 58L148 45Q168 42 173 53L150 56L72 68Q55 70 44 72Z', '#a9bdaf'],
            ['M92 70q7 13 1 27M114 66q7 13 1 26M136 62q7 12 1 24', null],
            ['M60 82q8 3 18 1', null],
        ],
    },
    'chicken-breast': {
        tile: '#f4e5df',
        paths: [
            ['M50 85q-8-13 5-25 12-12 28-12 12-1 28-12 22-15 41-4 18 10 13 30-6 22-28 32-15 6-37 4-16-1-32 2-12 2-18-15Z', '#e6a99c'],
            ['M56 83q5-14 27-15 18-2 33-15 16-13 33-6M106 88q26 3 43-15m-75 15q9-4 18-2', null],
            ['M53 74q9-16 30-17 12 0 27-10', null],
        ],
    },
}

const drawing = computed(() => DRAWINGS[props.food])
</script>

<template>
    <svg v-if="drawing" class="food-art" viewBox="0 0 210 155" aria-hidden="true" focusable="false" :style="{ background: drawing.tile }">
        <ellipse cx="104" cy="76" rx="79" ry="48" transform="rotate(-4.6 104 76)" fill="#ffffff" fill-opacity="0.4" />
        <ellipse cx="105" cy="105" rx="58" ry="6" fill="#403c2d" fill-opacity="0.08" />
        <path v-for="([d, fill], i) in drawing.paths" :key="i" :d="d" :fill="fill ?? 'none'" :stroke="INK" stroke-width="1.65"
            stroke-linecap="round" stroke-linejoin="round" />
    </svg>
</template>

<style scoped>
.food-art {
    display: block;
    width: 100%;
    height: auto;
    aspect-ratio: 210 / 155;
}
</style>
