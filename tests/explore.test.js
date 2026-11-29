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

import { loadSavedFoods, saveFood, removeSavedFood } from '../src/prototype/savedFoods.js'
import { PERSONAL_DATA_KEYS, DEMO_DATA_KEYS, SAVED_FOODS_KEY, DEMO_SAVED_FOODS_KEY, scopeKeys, deletePersonalData, clearDemoData, findPersonalData } from '../src/prototype/dataScope.js'

const memory = () => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k), m } }

test('saved foods: ids only, newest first, no duplicates, remove', () => {
    const s = memory(); const key = SAVED_FOODS_KEY
    let t = 0; const now = () => `2026-11-26T00:00:0${t++}.000Z`
    saveFood(s, 'a', { key, now }); saveFood(s, 'b', { key, now }); saveFood(s, 'a', { key, now })
    assert.deepEqual(loadSavedFoods(s, { key }).map((i) => i.itemId), ['a', 'b'])
    assert.deepEqual(Object.keys(loadSavedFoods(s, { key })[0]).sort(), ['itemId', 'savedAt'])
    removeSavedFood(s, 'a', { key })
    assert.deepEqual(loadSavedFoods(s, { key }).map((i) => i.itemId), ['b'])
    s.setItem(key, '{bad json'); assert.deepEqual(loadSavedFoods(s, { key }), [])
})

test('saved foods: separate keys per mode, covered by Delete my local data and demo reset', () => {
    assert.equal(scopeKeys('personal').savedFoods, SAVED_FOODS_KEY)
    assert.equal(scopeKeys('demo').savedFoods, DEMO_SAVED_FOODS_KEY)
    assert.ok(PERSONAL_DATA_KEYS.includes(SAVED_FOODS_KEY) && DEMO_DATA_KEYS.includes(DEMO_SAVED_FOODS_KEY))
    const s = memory()
    saveFood(s, 'a', { key: SAVED_FOODS_KEY }); saveFood(s, 'b', { key: DEMO_SAVED_FOODS_KEY })
    assert.deepEqual(findPersonalData(s), ['saved foods'])
    clearDemoData(s)
    assert.equal(s.getItem(DEMO_SAVED_FOODS_KEY), null); assert.notEqual(s.getItem(SAVED_FOODS_KEY), null)
    deletePersonalData(s)
    assert.equal(s.getItem(SAVED_FOODS_KEY), null)
})

test('saving fails loudly when the browser refuses', () => {
    const s = { getItem: () => null, setItem: () => { throw new Error('quota') } }
    assert.throws(() => saveFood(s, 'a', { key: SAVED_FOODS_KEY }))
})

import { exploreDraftItem, applyServings, setExploreChanges, onFieldEdited, toRecordItem } from '../src/utils/foodDraft.js'
import { validateFoodItem } from '../src/utils/foodValidation.js'
const egg = SAMPLE_ITEMS.find((i) => i.id === 'sample-recipe-tomato-egg') // 14 g, 420 kcal

test('Explore draft: one serving prefilled, explore data never saved (§12.2, §12.6)', () => {
    const d = exploreDraftItem(egg)
    assert.equal(d.name, 'Tomato and egg stir-fry with rice')
    assert.deepEqual([d.quantity, d.unit, d.energyKcal, d.proteinG], ['1', 'serving', '420', '14'])
    assert.equal(d.explore.changes, null)
    assert.ok(!('explore' in toRecordItem(d)))
    assert.equal(validateFoodItem(d, 0).errors['items-0-exploreChanges'], 'Choose an answer.')
})

test('servings: verified per-serving values times servings, one decimal; only for "serving"', () => {
    const d = exploreDraftItem(egg)
    d.quantity = '0.5'; onFieldEdited(d, 'quantity')
    assert.deepEqual([d.energyKcal, d.proteinG, d.needsCheck], ['210', '7', null])
    d.quantity = '1.333'; onFieldEdited(d, 'quantity')
    assert.deepEqual([d.energyKcal, d.proteinG], ['559.9', '18.7'])
    d.quantity = 'abc'; onFieldEdited(d, 'quantity')
    assert.equal(d.energyKcal, '559.9') // nothing calculated from an unclear amount
    d.quantity = '200'; d.unit = 'g'; onFieldEdited(d, 'unit')
    assert.equal(d.needsCheck, 'values') // serving basis unclear: the user checks the values
})

test('ingredient changes: Yes stops the maths and asks for a check; No restores the verified values', () => {
    const d = exploreDraftItem(egg)
    setExploreChanges(d, 'yes')
    assert.equal(d.needsCheck, 'modified')
    assert.match(validateFoodItem(d, 0).errors['items-0-needsCheck'], /changed the ingredients/)
    d.quantity = '2'; onFieldEdited(d, 'quantity')
    assert.deepEqual([d.energyKcal, d.proteinG, d.needsCheck], ['420', '14', 'modified'])
    d.proteinG = ''; onFieldEdited(d, 'proteinG')
    assert.equal(d.needsCheck, null)
    assert.equal(validateFoodItem(d, 0).value.proteinG, null) // unknown stays missing, never 0
    setExploreChanges(d, 'no')
    assert.deepEqual([d.energyKcal, d.proteinG, d.explore.valuesEdited], ['840', '28', false])
})

test('typing own values stops recalculation', () => {
    const d = exploreDraftItem(egg)
    setExploreChanges(d, 'no')
    d.energyKcal = '400'; onFieldEdited(d, 'energyKcal')
    d.quantity = '2'; onFieldEdited(d, 'quantity')
    assert.equal(d.energyKcal, '400')
    assert.equal(d.needsCheck, 'values')
    applyServings(d)
    assert.equal(d.energyKcal, '400')
})

import { nutritionTags, nutrientRows, allergenDeclaration, allergenText } from '../src/utils/nutritionInsights.js'
import { visibleHealthConsiderations, ALLERGENS } from '../src/services/explore/catalog.js'

test('nutrition tags: availability order, max 3, zero kept, missing never 0 (UX-REC-TAGS-001)', () => {
    const t = nutritionTags({ nutrients: { sodiumMg: 1380, carbohydratesG: 28.25, saturatedFatG: 0, totalSugarsG: 9, potassiumMg: null } })
    assert.deepEqual(t.tags.map((x) => x.text), ['Carbs · 28.3 g', 'Sodium · 1,380 mg', 'Sat. fat · 0 g'])
    assert.equal(t.moreCount, 1)
    assert.equal(t.tags[0].label, 'Carbohydrates 28.3 g per serving')
    assert.deepEqual(nutritionTags({ nutrients: {} }).tags, [])
    assert.ok(!JSON.stringify(nutritionTags({ nutrients: { potassiumMg: null } })).includes('Potassium'))
})

test('full table: extras only when known; sodium, potassium, phosphorus always', () => {
    const rows = nutrientRows({ nutrients: { totalSugarsG: 3, addedSugarsG: 0, phosphorusMg: 160 } })
    assert.deepEqual(rows.map((r) => [r.label, r.value]), [
        ['Total sugars', '3 g'], ['Added sugars', '0 g'], ['Sodium', null], ['Potassium', null], ['Phosphorus', '160 mg']])
})

test('allergens: listed, declared none, not listed; never inferred', () => {
    assert.equal(allergenText(allergenDeclaration({ allergens: ['soy', 'sesame'] })), 'Contains soy, sesame')
    assert.equal(allergenText(allergenDeclaration({ allergens: [] })), 'No allergens declared')
    assert.equal(allergenText(allergenDeclaration({ allergens: null })), 'Allergens not listed')
    assert.equal(allergenText(allergenDeclaration({ ingredients: [{ name: 'Peanuts' }] })), 'Allergens not listed')
    assert.ok(structuralProblems({ ...SAMPLE_ITEMS[0], allergens: ['nuts-ish'] }).includes('allergens'))
    assert.ok(Object.keys(ALLERGENS).includes('tree-nuts'))
})

test('health considerations: only published, reviewed and sourced entries', () => {
    const ok = { topic: 'blood-pressure', statement: 'x', status: 'published', source: { label: 's', url: 'https://example.org' }, review: { reviewer: 'r', date: '2026-11-29' } }
    assert.equal(visibleHealthConsiderations({ healthConsiderations: [ok] }).length, 1)
    for (const bad of [{ ...ok, status: 'pending-review' }, { ...ok, review: null }, { ...ok, source: null }, { ...ok, topic: 'diabetes-friendly' }]) {
        assert.equal(visibleHealthConsiderations({ healthConsiderations: [bad] }).length, 0)
    }
    assert.ok(SAMPLE_ITEMS.every((i) => visibleHealthConsiderations(i).length === 0))
})

test('sample copy still makes no claims after the new fields', () => {
    const text = JSON.stringify(SAMPLE_ITEMS).toLowerCase()
    for (const w of ['friendly', 'safe', 'high sodium', 'low ', 'suitable', 'risk']) assert.ok(!text.includes(w), w)
})

import { readFileSync } from 'node:fs'
const readJson = (p) => JSON.parse(readFileSync(new URL(p, import.meta.url), 'utf8'))

test('Food Registry: converter output shape passes the publication gate; the app copy holds only authorised items (D-142)', () => {
    const fixture = readJson('./fixtures/registry-item.json').items[0]
    assert.deepEqual(publicationProblems(fixture), [])
    assert.equal(allergenText(allergenDeclaration(fixture)), 'Contains soy')
    const app = readJson('../src/services/explore/registryItems.json').items
    assert.ok(app.every((i) => isPublishable(i)), 'every registry item in the app must be publishable')
})

test('Recipe importer output passes the publication gate; team-authored recipes need no source link (D-143)', () => {
    const fixture = readJson('./fixtures/recipe-item.json').items[0]
    assert.deepEqual(publicationProblems(fixture), [])
    assert.equal(allergenText(allergenDeclaration(fixture)), 'No allergens declared')
    assert.ok(publicationProblems({ ...fixture, recipe: { ...fixture.recipe, origin: 'adapted-from' } }).includes('source'))
    assert.ok(readJson('../src/services/explore/recipeItems.json').items.every((i) => isPublishable(i)))
})
