<script setup>
import { computed } from 'vue'
import { personalReminders } from '../../services/reminders/personal.js'

const props = defineProps({
    items: { type: Array, required: true },
    needs: { type: Object, required: true },
})
const groups = computed(() => {
    const hits = personalReminders(props.items, props.needs)
    return [
        { title: 'Recorded allergies', hits: hits.allergies },
        { title: 'Foods you avoid', hits: hits.avoid },
    ].filter((group) => group.hits.length)
})
</script>

<template>
    <div v-if="groups.length" aria-live="polite">
        <div v-for="group in groups" :key="group.title" class="review-check">
            <strong>{{ group.title }}</strong>
            <ul>
                <li v-for="hit in group.hits" :key="hit.key">
                    {{ hit.pending ? 'Possible match — confirm the AI suggestion' : 'Match' }} · {{ hit.name }} — {{ hit.label }}
                </li>
            </ul>
        </div>
    </div>
</template>

<style scoped>
.review-check {
    padding: 0.75rem 0.875rem;
    background: rgb(233 225 250 / 45%);
    border-radius: 14px;
    overflow-wrap: anywhere;
}
.review-check + .review-check {
    margin-top: 0.5rem;
}
ul {
    margin: 0.25rem 0 0;
    padding-left: 1.25rem;
}
</style>
