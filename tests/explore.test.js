import { test } from 'node:test'
import assert from 'node:assert/strict'
import { visibleItems, isPublishable, publicationProblems, structuralProblems } from '../src/services/explore/catalog.js'
import { SAMPLE_ITEMS } from '../src/services/explore/sampleCatalog.js'
import { filterItems, matchesSearch, parseRange, availableCategories } from '../src/utils/exploreFilters.js'

const published = {
    ...SAMPLE_ITEMS[0], id: 'pub-1', status: 'published', publishApproved: true, version: '1',
    source: { label: 'Team recipe', url: 'https://example.org/r' }, nutritionSource: { label: 'Label', url: 'https://example.org/n' },
    lastVerified: '2026-11-20', review: { reviewer: 'the RenalPlate team', scope: 'editorial', date: '2026-11-21' },
    recipe: { ...SAMPLE_ITEMS[0].recipe, attribution: 'RenalPlate team' },
}

test('samples are structurally complete and never publishable', () => {
    for (const item of SAMPLE_ITEMS) {
        assert.deepEqual(structuralProblems(item), [], item.id)
        assert.equal(isPublishable(item), false)
    }
})

test('publication gate: published, approved and complete only (REC-D4, §14.2)', () => {
    assert.equal(isPublishable(published), true)
    for (const status of ['draft', 'pending-review', 'approved', 'needs-reverification', 'withdrawn']) {
        assert.equal(isPublishable({ ...published, status }), false, status)
    }
    assert.ok(publicationProblems({ ...published, publishApproved: false }).includes('publishApproved'))
    assert.ok(publicationProblems({ ...published, proteinG: null }).includes('proteinG'))
    assert.ok(publicationProblems({ ...published, energyKcal: undefined }).includes('energyKcal'))
    assert.ok(publicationProblems({ ...published, source: { label: 'x', url: 'javascript:alert(1)' } }).includes('source'))
    assert.ok(publicationProblems({ ...published, review: { ...published.review, date: 'soon' } }).includes('review'))
    assert.ok(publicationProblems({ ...published, ingredients: [] }).includes('ingredients'))
})

test('visibleItems: samples only when allowed; drafts never', () => {
    const all = [published, { ...published, id: 'd', status: 'draft' }, ...SAMPLE_ITEMS]
    assert.deepEqual(visibleItems(all).map((i) => i.id), ['pub-1'])
    assert.equal(visibleItems(all, { allowSamples: true }).length, 1 + SAMPLE_ITEMS.length)
})

test('search: title, original name and ingredient names, all words', () => {
    const egg = SAMPLE_ITEMS.find((i) => i.id === 'sample-snack-tea-egg')
    assert.ok(matchesSearch(egg, 'tea'))
    assert.ok(matchesSearch(egg, 'star anise'))
    assert.ok(matchesSearch(egg, '茶葉蛋'))
    assert.ok(matchesSearch(egg, 'EGG'))
    assert.ok(!matchesSearch(egg, 'rice'))
})

test('filters: type, category and per-serving ranges; order kept; nothing ranked', () => {
    const ids = (r) => r.map((i) => i.id)
    assert.deepEqual(ids(filterItems(SAMPLE_ITEMS, {})), ids(SAMPLE_ITEMS))
    assert.ok(filterItems(SAMPLE_ITEMS, { type: 'recipe' }).every((i) => i.type === 'recipe'))
    assert.ok(filterItems(SAMPLE_ITEMS, { category: 'snack' }).every((i) => i.category === 'snack'))
    const r = filterItems(SAMPLE_ITEMS, { protein: { min: 0, max: 6 }, energy: { min: 100, max: null } })
    assert.ok(r.length && r.every((i) => i.proteinG <= 6 && i.energyKcal >= 100))
    assert.deepEqual(availableCategories(SAMPLE_ITEMS).map((c) => c.key), ['main', 'light', 'snack'])
})

test('parseRange: empty means no limit; bad and crossed values are errors', () => {
    assert.deepEqual(parseRange('', ''), { min: null, max: null, minError: '', maxError: '', valid: true })
    assert.equal(parseRange('abc', '').minError, 'Enter a number.')
    assert.equal(parseRange('-1', '').minError, 'Enter 0 or more.')
    assert.equal(parseRange('20', '10').valid, false)
    assert.equal(parseRange('10', '10').valid, true)
})

test('sample copy makes no suitability or safety claim', () => {
    const text = JSON.stringify(SAMPLE_ITEMS).toLowerCase()
    for (const w of ['safe', 'kidney-friendly', 'ckd-approved', 'recommended', 'low potassium', 'low protein', 'renal']) assert.ok(!text.includes(w), w)
})
