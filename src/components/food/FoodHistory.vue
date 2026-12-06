<script setup>
import { PHOTOS_NOT_AVAILABLE } from '../../config/storageCopy.js'
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import GlassCard from '../ui/GlassCard.vue'
import WeeklyRecap from './WeeklyRecap.vue'
import { foodRecords, foodRecordApi, ApiError } from '../../api/index.js'
import {
    HISTORY_RANGES, DEFAULT_HISTORY_RANGE, isHistoryRange, historyRange, normalizeSearch,
    selectHistory, paginate, groupByDate, countDays, countByDate, weeklyRecap,
} from '../../services/foodHistory.js'
import { formatKcal, formatGrams, formatDateRange, plural } from '../../utils/format.js'

/**
 * Food History (DH-FH-001 P0, D-087 to D-092). A simple table of what was logged: one row per
 * food, the rows of one entry grouped with one Edit action, the date once per day. Values are
 * shown per food only (a number, including 0, or "Not provided"); History never adds up a
 * day or a range, so nothing here reads as a full day's intake. Range, search, the missing
 * values filter and page live in the URL (?view=history&range=…&q=…&missing=1&page=…) so Back
 * works and editing can return here. DH-FH-003: segmented range control, Weekly Recap for
 * This week and Last week, missing values filter.
 */
const props = defineProps({
    today: { type: String, required: true },
    highlightId: { type: String, default: null },
})
const emit = defineEmits(['edit', 'open-day'])

const route = useRoute()
const router = useRouter()

const rangeKey = computed(() => (isHistoryRange(route.query.range) ? route.query.range : DEFAULT_HISTORY_RANGE))
const query = computed(() => String(route.query.q ?? ''))
const searching = computed(() => normalizeSearch(query.value) !== '')
const missingOnly = computed(() => route.query.missing === '1')
const range = computed(() => historyRange(rangeKey.value, props.today))
const currentYear = computed(() => Number(props.today.slice(0, 4)))

/** The selected period under the range control: "16–22 Nov 2026", "November 2026". */
const periodLabel = computed(() => {
    const r = range.value
    if (rangeKey.value === 'all') return 'All saved records'
    if (rangeKey.value === 'this-month') {
        const [y, m] = r.from.split('-').map(Number)
        return new Date(Date.UTC(y, m - 1, 1)).toLocaleDateString(undefined, { timeZone: 'UTC', month: 'long', year: 'numeric' })
    }
    return formatDateRange(r.from, r.to, null)
})
const rangePhrase = computed(() => ({
    'this-week': 'this week', 'last-week': 'last week', 'this-month': 'this month', all: 'your records',
})[rangeKey.value])

// data: all saved records through the existing API, filtered here (D-090)
const loading = ref(true)
const loadError = ref('')
const records = ref([])
let readController
function cancelRead() {
    readController?.abort()
    loading.value = false
    loadError.value = 'Loading was cancelled. Try again to load the complete range.'
}

async function load() {
    readController?.abort()
    const controller = new AbortController()
    readController = controller
    const binding = foodRecordApi?.capture()
    const isCurrent = () => !controller.signal.aborted && (!binding || binding.session.isCurrent())
    loading.value = true
    loadError.value = ''
    records.value = []
    try {
        const options = foodRecordApi ? { ...range.value, signal: controller.signal } : undefined
        const result = await foodRecords.listFoodRecords(options)
        if (isCurrent()) records.value = result.data.items
    } catch (error) {
        if (isCurrent()) loadError.value = error instanceof ApiError ? error.message : 'Your food history could not be loaded.'
    } finally {
        if (isCurrent()) loading.value = false
    }
}
onMounted(load)
onBeforeUnmount(() => readController?.abort())
if (foodRecordApi) watch(range, load)

const entries = computed(() => selectHistory(records.value, { range: range.value, query: query.value, missingOnly: missingOnly.value }))
// the recap describes the whole week, never the searched or filtered rows (DH-FH-003 §6)
const recap = computed(() => weeklyRecap(records.value, rangeKey.value, props.today))
const pageInfo = computed(() => paginate(entries.value, route.query.page))
const groups = computed(() => groupByDate(pageInfo.value.items))
const dayCounts = computed(() => countByDate(entries.value))

const summary = computed(() => {
    const n = plural(entries.value.length, 'entry', 'entries')
    const missing = missingOnly.value ? ' with missing values' : ''
    if (searching.value) return `${n}${missing} matching “${query.value.trim()}” in ${rangePhrase.value}`
    if (missingOnly.value) return `${n}${missing} in ${rangePhrase.value}`
    return `${n} on ${plural(countDays(entries.value), 'day')}`
})

// URL updates: search replaces (no history entry per key press), range and page push
function setQuery(patch, { replace = false } = {}) {
    const next = { ...route.query, view: 'history', ...patch }
    for (const k of Object.keys(next)) if (next[k] === undefined || next[k] === '') delete next[k]
    return replace ? router.replace({ query: next }) : router.push({ query: next })
}

const searchInput = ref(query.value)
watch(query, (q) => { if (normalizeSearch(q) !== normalizeSearch(searchInput.value)) searchInput.value = q })
let searchTimer = null
function onSearchInput() {
    clearTimeout(searchTimer)
    searchTimer = setTimeout(() => setQuery({ q: searchInput.value.trim(), page: undefined }, { replace: true }), 250)
}
onBeforeUnmount(() => clearTimeout(searchTimer))
function clearSearch() {
    clearTimeout(searchTimer)
    searchInput.value = ''
    setQuery({ q: undefined, page: undefined })
}
const onRange = (key) => setQuery({ range: key, page: undefined })
const searchAll = () => setQuery({ range: 'all', page: undefined })
const onMissing = (event) => setQuery({ missing: event.target.checked ? '1' : undefined, page: undefined })
const clearMissing = () => setQuery({ missing: undefined, page: undefined })

const listTop = ref(null)
// Review records: turn on the missing values filter, keep range and search, open nothing
async function reviewMissing() {
    await setQuery({ missing: '1', page: undefined })
    await nextTick()
    listTop.value?.focus()
}
async function goToPage(n) {
    await setQuery({ page: n > 1 ? String(n) : undefined })
    await nextTick()
    listTop.value?.focus()
}
const pageButtons = computed(() => {
    const { page, pageCount } = pageInfo.value
    if (pageCount <= 7) return Array.from({ length: pageCount }, (_, i) => i + 1)
    const set = new Set([1, pageCount, page - 1, page, page + 1].filter((n) => n >= 1 && n <= pageCount))
    const sorted = [...set].sort((a, b) => a - b)
    const out = []
    sorted.forEach((n, i) => {
        if (i && n - sorted[i - 1] > 1) out.push(`gap-${n}`)
        out.push(n)
    })
    return out
})

// display helpers
function dayLabel(date) {
    const [y, m, d] = date.split('-').map(Number)
    return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString(undefined, {
        timeZone: 'UTC', weekday: 'short', day: 'numeric', month: 'short',
        ...(y !== currentYear.value ? { year: 'numeric' } : {}),
    })
}
const value = (n, format, unit) => (typeof n === 'number' ? `${format(n)} ${unit}` : null)

/** Name split into parts so the searched text can be marked. */
function nameParts(name, matched) {
    if (!matched) return [{ text: name, mark: false }]
    const q = query.value.trim().toLocaleLowerCase()
    const at = name.toLocaleLowerCase().indexOf(q)
    if (!q || at < 0) return [{ text: name, mark: true }]
    return [
        { text: name.slice(0, at), mark: false },
        { text: name.slice(at, at + q.length), mark: true },
        { text: name.slice(at + q.length), mark: false },
    ].filter((p) => p.text)
}

const methodInfo = (record) => (record.method === 'photo'
    ? { icon: 'pi-camera', label: 'Food photo' }
    : { icon: 'pi-pencil', label: 'Manual log' })
const photosOf = (record) => record.photos ?? []
const storedPhotos = (record) => photosOf(record).filter((p) => p.url)
const editLabel = (record) => `Edit entry from ${dayLabel(record.date)}: ${record.items.map((i) => i.name).join(', ')}`
</script>

<template>
    <GlassCard class="history" icon="pi-history" title="Food history"
        subtitle="Find, check and correct what you logged. Day totals stay on Daily Log.">
        <fieldset class="range-switch">
            <legend class="sr-only">Date range</legend>
            <div class="range-switch__options">
                <label v-for="r in HISTORY_RANGES" :key="r.key" :class="['range-switch__option', { 'is-selected': rangeKey === r.key }]">
                    <input type="radio" name="history-range" :value="r.key" :checked="rangeKey === r.key"
                        class="range-switch__input" @change="onRange(r.key)">
                    <span>{{ r.label }}</span>
                </label>
            </div>
            <p class="range-switch__period" aria-live="polite">{{ periodLabel }}</p>
        </fieldset>

        <WeeklyRecap v-if="!loading && !loadError && recap" :recap="recap" class="history__recap" @review="reviewMissing" />

        <div class="history__tools">
            <div class="history__search">
                <label class="sr-only" for="history-search">Search foods by name</label>
                <i class="pi pi-search" aria-hidden="true"></i>
                <input id="history-search" v-model="searchInput" type="search" placeholder="Search foods"
                    autocomplete="off" enterkeyhint="search" @input="onSearchInput" @search="onSearchInput">
            </div>
            <label :class="['missing-filter', { 'is-on': missingOnly }]">
                <input type="checkbox" class="missing-filter__input" :checked="missingOnly" @change="onMissing">
                <span class="missing-filter__box" aria-hidden="true"><i class="pi pi-check"></i></span>
                <span>Missing nutrition values</span>
            </label>
        </div>

        <p v-if="loading" class="info-bar" role="status">
            <i class="pi pi-spin pi-spinner" aria-hidden="true"></i>
            <span>Loading your food history…</span>
            <button v-if="foodRecordApi" type="button" class="secondary" @click="cancelRead">Cancel loading</button>
        </p>

        <div v-else-if="loadError" class="info-bar info-bar--error" role="alert">
            <i class="pi pi-exclamation-circle" aria-hidden="true"></i>
            <span>{{ loadError }}</span>
            <button class="secondary" type="button" @click="load">Try again</button>
        </div>

        <template v-else>
            <p ref="listTop" :class="['history__summary', { 'sr-only': !entries.length }]" role="status" tabindex="-1">
                {{ summary }}
            </p>

            <!-- empty states -->
            <div v-if="!entries.length" class="history-empty">
                <template v-if="missingOnly">
                    <h3 class="history-empty__title">No records match these filters</h3>
                    <p class="history-empty__text">
                        {{ searching ? `No record in ${rangePhrase} has both “${query.trim()}” and a missing value.` : `Every record in ${rangePhrase} has Energy and Protein values.` }}
                    </p>
                    <div class="form-actions">
                        <button v-if="searching" class="secondary" type="button" @click="clearSearch">Clear search</button>
                        <button class="secondary" type="button" @click="clearMissing">Show all records in this period</button>
                    </div>
                </template>
                <template v-else-if="searching">
                    <h3 class="history-empty__title">No foods match “{{ query.trim() }}”</h3>
                    <p class="history-empty__text">Nothing with that name was logged in {{ rangePhrase }}. Check the spelling or search a wider range.</p>
                    <div class="form-actions">
                        <button class="secondary" type="button" @click="clearSearch">Clear search</button>
                        <button v-if="rangeKey !== 'all'" class="secondary" type="button" @click="searchAll">Search all records</button>
                    </div>
                </template>
                <template v-else-if="!records.length">
                    <h3 class="history-empty__title">No food logged yet</h3>
                    <p class="history-empty__text">Entries you save on Daily Log appear here, grouped by date.</p>
                    <div class="form-actions">
                        <button class="primary" type="button" @click="emit('open-day', today)">Go to Daily Log</button>
                    </div>
                </template>
                <template v-else>
                    <h3 class="history-empty__title">No entries {{ rangePhrase }}</h3>
                    <p class="history-empty__text">A day without entries only means nothing was logged for it.</p>
                    <div class="form-actions">
                        <button class="secondary" type="button" @click="searchAll">Show all records</button>
                        <button class="secondary" type="button" @click="emit('open-day', today)">Go to Daily Log</button>
                    </div>
                </template>
            </div>

            <template v-else>
                <div class="history-head" aria-hidden="true">
                    <span>Date</span><span>Food</span><span>Amount</span><span>Energy</span><span>Protein</span><span></span>
                </div>

                <section v-for="group in groups" :key="group.date" class="history-day" :aria-labelledby="`day-${group.date}`">
                    <div class="history-day__head">
                        <h3 :id="`day-${group.date}`" class="history-day__date">{{ dayLabel(group.date) }}</h3>
                        <p class="history-day__count">{{ plural(dayCounts.get(group.date), 'entry', 'entries') }}{{ searching ? ' found' : '' }}</p>
                        <button class="link-button history-day__open" type="button"
                            :aria-label="`Open ${dayLabel(group.date)} in Daily Log`" @click="emit('open-day', group.date)">
                            Open day
                        </button>
                    </div>

                    <ul class="history-entries">
                        <li v-for="{ record, matchIds } in group.entries" :key="record.id"
                            :class="['history-entry', { 'is-new': record.id === highlightId }]">
                            <ul class="history-foods" :aria-label="`${methodInfo(record).label}, ${plural(record.items.length, 'food')}`">
                                <li v-for="(item, i) in record.items" :key="item.id"
                                    :class="['history-food', { 'is-match': matchIds.includes(item.id) }]">
                                    <span class="history-food__name">
                                        <i v-if="i === 0" :class="['pi', methodInfo(record).icon, 'history-food__method']"
                                            :title="methodInfo(record).label" aria-hidden="true"></i>
                                        <span>
                                            <template v-for="(p, k) in nameParts(item.name, matchIds.includes(item.id))" :key="k">
                                                <mark v-if="p.mark">{{ p.text }}</mark><template v-else>{{ p.text }}</template>
                                            </template>
                                        </span>
                                        <span v-if="item.valueSource === 'demo_estimate'" class="tag tag--demo">Demo estimate</span>
                                    </span>
                                    <span class="history-food__cell tabular">
                                        <span class="history-food__label">Amount</span>{{ item.quantity }} {{ item.unit }}
                                    </span>
                                    <span class="history-food__cell tabular">
                                        <span class="history-food__label">Energy</span>
                                        <span v-if="value(item.energyKcal, formatKcal, 'kcal')">{{ value(item.energyKcal, formatKcal, 'kcal') }}</span>
                                        <span v-else class="is-missing">Not provided</span>
                                    </span>
                                    <span class="history-food__cell tabular">
                                        <span class="history-food__label">Protein</span>
                                        <span v-if="value(item.proteinG, formatGrams, 'g')">{{ value(item.proteinG, formatGrams, 'g') }}</span>
                                        <span v-else class="is-missing">Not provided</span>
                                    </span>
                                </li>
                            </ul>

                            <div class="history-entry__side">
                                <p v-if="foodRecordApi && record.method === 'photo'" class="history-entry__note">Photos were not kept with this record.</p>
                                <div v-else-if="photosOf(record).length" class="history-entry__photos">
                                    <img v-for="(p, k) in storedPhotos(record).slice(0, 2)" :key="p.id" :src="p.url"
                                        :alt="`Food photo ${k + 1}`" width="36" height="36" loading="lazy">
                                    <span v-if="!storedPhotos(record).length" class="history-entry__note">{{ PHOTOS_NOT_AVAILABLE }}</span>
                                    <span v-else-if="photosOf(record).length > 2" class="history-entry__note">+{{ photosOf(record).length - 2 }}</span>
                                </div>
                                <button class="secondary history-entry__edit" type="button" :aria-label="editLabel(record)"
                                    @click="emit('edit', record)">
                                    <i class="pi pi-pencil" aria-hidden="true"></i>
                                    <span>Edit</span>
                                </button>
                            </div>
                        </li>
                    </ul>
                </section>

                <nav class="history-pages" aria-label="History pages">
                    <p class="history-pages__text">
                        Showing {{ pageInfo.start }} – {{ pageInfo.end }} of {{ plural(pageInfo.total, 'entry', 'entries') }}
                    </p>
                    <div v-if="pageInfo.pageCount > 1" class="history-pages__buttons">
                        <button class="secondary page-button" type="button" aria-label="Previous page"
                            :disabled="pageInfo.page === 1" @click="goToPage(pageInfo.page - 1)">
                            <i class="pi pi-chevron-left" aria-hidden="true"></i>
                        </button>
                        <template v-for="b in pageButtons" :key="b">
                            <span v-if="typeof b === 'string'" class="page-gap" aria-hidden="true">…</span>
                            <button v-else :class="['page-button', b === pageInfo.page ? 'primary' : 'secondary']" type="button"
                                :aria-label="`Page ${b}`" :aria-current="b === pageInfo.page ? 'page' : undefined"
                                @click="b !== pageInfo.page && goToPage(b)">
                                {{ b }}
                            </button>
                        </template>
                        <button class="secondary page-button" type="button" aria-label="Next page"
                            :disabled="pageInfo.page === pageInfo.pageCount" @click="goToPage(pageInfo.page + 1)">
                            <i class="pi pi-chevron-right" aria-hidden="true"></i>
                        </button>
                    </div>
                </nav>
            </template>
        </template>
    </GlassCard>
</template>

<style scoped>
.history {
    --history-cols: minmax(0, 1fr) 6.5rem 6.5rem 6.5rem;
}

/* segmented range control (DH-FH-003 §3): native radios, so arrow keys and the selected state work */
.range-switch {
    margin: 0 0 1rem;
    padding: 0;
    border: 0;
    min-width: 0;
}

.range-switch__options {
    display: inline-flex;
    flex-wrap: wrap;
    gap: 0.25rem;
    padding: 0.25rem;
    border: 1px solid rgb(255 255 255 / 85%);
    border-radius: 16px;
    background: rgb(255 255 255 / 55%);
    box-shadow: 0 2px 10px rgb(52 45 92 / 6%);
}

.range-switch__option {
    position: relative;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    min-height: 44px;
    padding: 0.5rem 1rem;
    border-radius: 12px;
    color: var(--rp-text);
    font-weight: 650;
    cursor: pointer;
    white-space: nowrap;
}

.range-switch__option:hover {
    color: var(--rp-ink);
    background: rgb(255 255 255 / 75%);
}

.range-switch__option.is-selected {
    color: #ffffff;
    background: var(--brand-action);
    box-shadow: 0 4px 12px rgb(106 82 158 / 22%);
}

.range-switch__input {
    position: absolute;
    inset: 0;
    margin: 0;
    opacity: 0;
    cursor: pointer;
}

.range-switch__option:has(.range-switch__input:focus-visible) {
    outline: 2px solid var(--brand-action);
    outline-offset: 2px;
}

.range-switch__period {
    margin: 0.5rem 0 0;
    color: var(--rp-ink);
    font-weight: 600;
}

.history__recap {
    margin-bottom: 1rem;
}

.history__tools {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.75rem;
    margin-bottom: 0.75rem;
}

/* missing values filter: a checkbox shown as a chip */
.missing-filter {
    position: relative;
    display: inline-flex;
    align-items: center;
    gap: 0.5rem;
    min-height: 46px;
    padding: 0.5rem 0.875rem;
    border: 1px solid var(--rp-field-border);
    border-radius: 12px;
    color: var(--rp-ink);
    background-color: var(--glass-field-bg);
    font-weight: 600;
    cursor: pointer;
}

.missing-filter.is-on {
    border-color: var(--brand-action);
    color: var(--brand-action);
    background: rgb(233 225 250 / 80%);
}

.missing-filter__input {
    position: absolute;
    inset: 0;
    margin: 0;
    opacity: 0;
    cursor: pointer;
}

.missing-filter:has(.missing-filter__input:focus-visible) {
    outline: 2px solid var(--brand-action);
    outline-offset: 2px;
}

.missing-filter__box {
    display: inline-grid;
    width: 1.125rem;
    height: 1.125rem;
    place-items: center;
    border: 1.5px solid var(--rp-field-border);
    border-radius: 5px;
    background: #ffffff;
}

.missing-filter__box .pi {
    visibility: hidden;
    font-size: 0.6875rem;
}

.missing-filter.is-on .missing-filter__box {
    border-color: var(--brand-action);
    color: #ffffff;
    background: var(--brand-action);
}

.missing-filter.is-on .missing-filter__box .pi {
    visibility: visible;
}

.history__search {
    position: relative;
    flex: 1 1 16rem;
    min-width: 0;
}

.history__search .pi {
    position: absolute;
    top: 50%;
    left: 0.875rem;
    color: var(--rp-muted);
    font-size: 0.875rem;
    transform: translateY(-50%);
    pointer-events: none;
}

input:not([type="radio"], [type="checkbox"]) {
    width: 100%;
    min-width: 0;
    min-height: 46px;
    padding: 0.625rem 0.875rem;
    border: 1px solid var(--rp-field-border);
    border-radius: 12px;
    color: var(--rp-ink);
    background-color: var(--glass-field-bg);
    font-size: 1rem; /* 16px keeps mobile browsers from zooming on focus */
}

input[type="search"] {
    padding-left: 2.375rem;
}

input::placeholder {
    color: var(--rp-muted);
}

input[type="search"]:focus-visible {
    outline: none;
    border-color: var(--rp-lavender-strong);
    box-shadow: 0 0 0 3px rgb(106 82 158 / 25%);
}

.history__summary {
    margin: 0 0 0.75rem;
    color: var(--rp-text);
    font-size: 0.875rem;
}

.history__summary:focus-visible {
    outline: 2px solid var(--brand-action);
    outline-offset: 3px;
}

.history-head {
    display: grid;
    grid-template-columns: 8.5rem var(--history-cols) 7.5rem;
    gap: 0 0.75rem;
    padding: 0.5rem 0.75rem;
    border-bottom: 1px solid var(--rp-border);
    color: var(--rp-muted);
    font-size: 0.75rem;
    font-weight: 650;
    letter-spacing: 0.04em;
    text-transform: uppercase;
}

.history-day {
    display: grid;
    grid-template-columns: 8.5rem minmax(0, 1fr);
    gap: 0 0.75rem;
    padding: 0.75rem;
    border-bottom: 1px solid var(--rp-border);
}

.history-day__head {
    display: grid;
    align-content: start;
    justify-items: start;
    gap: 0.125rem;
}

.history-day__date {
    margin: 0;
    color: var(--rp-ink);
    font-family: var(--font-body, inherit);
    font-size: 0.9375rem;
    font-weight: 650;
}

.history-day__count {
    margin: 0;
    color: var(--rp-muted);
    font-size: 0.8125rem;
}

.history-day__open {
    min-height: 32px;
    padding: 0;
    font-size: 0.8125rem;
}

.history-entries {
    display: grid;
    gap: 0.5rem;
    margin: 0;
    padding: 0;
    list-style: none;
}

.history-entry {
    display: grid;
    grid-template-columns: minmax(0, 1fr) 7.5rem;
    gap: 0 0.75rem;
    padding: 0.375rem 0 0.375rem 0.75rem;
    border-left: 3px solid rgb(106 82 158 / 22%);
}

.history-entry.is-new {
    border-left-color: var(--rp-lavender-strong);
    background: rgb(233 225 250 / 45%);
}

.history-foods {
    display: grid;
    gap: 0.375rem;
    margin: 0;
    padding: 0;
    list-style: none;
}

.history-food {
    display: grid;
    grid-template-columns: var(--history-cols);
    gap: 0 0.75rem;
    align-items: baseline;
    color: var(--rp-text);
    font-size: 0.9375rem;
}

.history-food__name {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    gap: 0.25rem 0.5rem;
    min-width: 0;
    color: var(--rp-ink);
    font-weight: 600;
    overflow-wrap: anywhere;
}

.history-food__method {
    color: var(--rp-muted);
    font-size: 0.8125rem;
}

/* the method icon sits on the first row only; later rows line up with its text */
.history-food:not(:first-child) .history-food__name {
    padding-left: 1.3125rem;
}

.history-food__label {
    display: none;
}

.history-food__cell {
    display: flex;
    flex-wrap: wrap;
    gap: 0 0.375rem;
}

.is-missing {
    color: var(--rp-muted);
    font-style: italic;
}

mark {
    border-radius: 4px;
    padding: 0 0.125rem;
    color: inherit;
    background: rgb(221 239 234 / 100%);
    box-shadow: inset 0 -2px 0 #2f6b5f;
}

.history-entry__side {
    display: grid;
    align-content: start;
    justify-items: end;
    gap: 0.375rem;
}

.history-entry__photos {
    display: flex;
    flex-wrap: wrap;
    justify-content: flex-end;
    align-items: center;
    gap: 0.25rem;
}

.history-entry__photos img {
    width: 36px;
    height: 36px;
    border-radius: 8px;
    object-fit: cover;
    background: var(--unknown-bg);
}

.history-entry__note {
    color: var(--rp-muted);
    font-size: 0.75rem;
    text-align: right;
}

.history-entry__edit {
    min-height: 40px;
    padding: 0.375rem 0.875rem;
}

.history-empty {
    display: grid;
    justify-items: center;
    gap: 0.5rem;
    padding: 1.75rem 1rem 1.5rem;
    border: 1px dashed rgb(106 82 158 / 28%);
    border-radius: 18px;
    background: rgb(255 255 255 / 55%);
    text-align: center;
}

.history-empty__title {
    margin: 0;
    font-size: 1.125rem;
    overflow-wrap: anywhere;
}

.history-empty__text {
    margin: 0;
    max-width: 34rem;
}

.history-empty .form-actions {
    justify-content: center;
    margin-top: 0.5rem;
}

.history-pages {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 0.75rem;
    margin-top: 1rem;
}

.history-pages__text {
    margin: 0;
    color: var(--rp-muted);
    font-size: 0.875rem;
}

.history-pages__buttons {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.375rem;
}

.page-button {
    min-width: 44px;
    min-height: 44px;
    padding: 0.25rem 0.625rem;
    box-shadow: none;
}

.page-gap {
    color: var(--rp-muted);
}

/* narrow screens: a block per day, an entry card per record, labelled values */
@media (max-width: 760px) {
    .history-head {
        display: none;
    }

    .history-day {
        grid-template-columns: minmax(0, 1fr);
        gap: 0.5rem;
        padding: 0.875rem 0;
    }

    .history-day__head {
        grid-template-columns: minmax(0, 1fr) auto;
        align-items: baseline;
        column-gap: 0.75rem;
    }

    .history-day__count {
        grid-column: 1;
    }

    .history-day__open {
        grid-row: 1 / span 2;
        grid-column: 2;
        align-self: center;
        min-height: 44px;
    }

    .history-entry {
        grid-template-columns: minmax(0, 1fr);
        gap: 0.625rem;
        padding: 0.75rem 0.875rem;
        border: 1px solid rgb(255 255 255 / 85%);
        border-left: 3px solid rgb(106 82 158 / 22%);
        border-radius: 0 14px 14px 0;
        background: rgb(255 255 255 / 62%);
    }

    .history-foods {
        gap: 0.625rem;
    }

    .history-food {
        grid-template-columns: repeat(3, minmax(0, 1fr));
        row-gap: 0.25rem;
        font-size: 0.875rem;
    }

    .history-food__name {
        grid-column: 1 / -1;
        font-size: 0.9375rem;
    }

    .history-food:not(:first-child) .history-food__name {
        padding-left: 0;
    }

    .history-food:not(:first-child) {
        padding-top: 0.625rem;
        border-top: 1px solid var(--rp-border);
    }

    .history-food__cell {
        flex-direction: column;
    }

    .history-food__label {
        display: block;
        color: var(--rp-muted);
        font-size: 0.75rem;
    }

    .history-entry__side {
        grid-template-columns: minmax(0, 1fr) auto;
        align-items: center;
        justify-items: start;
    }

    .history-entry__photos {
        justify-content: flex-start;
    }

    .history-entry__note {
        text-align: left;
    }

    .history-entry__edit {
        grid-column: 2;
        min-height: 44px;
    }

    /* two rows of two on narrow screens */
    .range-switch__options {
        display: grid;
        grid-template-columns: repeat(2, minmax(0, 1fr));
        width: 100%;
    }

    .range-switch__option {
        padding-inline: 0.5rem;
    }

    .missing-filter {
        flex: 1 1 100%;
    }
}
</style>
