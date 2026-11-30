import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { parseFrontmatter, splitFrontmatter, FrontmatterError } from '../src/services/learn/frontmatter.js'
import { parseMarkdown, parseInline } from '../src/services/learn/markdown.js'
import { readArticle, publicationProblems, contentProblems, isPublished, isPreviewable, publishedArticles, visibleArticles, topicGroups, articleForReminder, reviewLines, TOPICS } from '../src/services/learn/catalog.js'

const read = (rel) => readFileSync(new URL(rel, import.meta.url), 'utf8')
const fixture = (name) => readArticle(read(`./fixtures/learn/${name}.md`), name)
const ARTICLES = new URL('../src/content/learn/articles/', import.meta.url)
const swap = (src, from, to) => {
    assert.ok(src.includes(from), from)
    return src.replace(from, to)
}

test('front matter subset: maps, lists of maps, string lists, null, booleans, quotes, comments', () => {
    const d = parseFrontmatter(`id: a\nnote: "x: y"\n# comment\nflag: true\nempty: []\nnothing: null\nsources:\n  - organisation: O\n    verified: false\n  - organisation: P\nreview:\n  editorial:\n    status: done\nids:\n  - r1\n  - r2`)
    assert.deepEqual(d, { id: 'a', note: 'x: y', flag: true, empty: [], nothing: null, sources: [{ organisation: 'O', verified: false }, { organisation: 'P' }], review: { editorial: { status: 'done' } }, ids: ['r1', 'r2'] })
    assert.throws(() => parseFrontmatter('a: 1\na: 2'), FrontmatterError)
    assert.throws(() => parseFrontmatter('a: {x: 1}'), FrontmatterError)
    assert.throws(() => parseFrontmatter('a:\n\t- x'), FrontmatterError)
    assert.throws(() => splitFrontmatter('no front matter'), FrontmatterError)
})

test('Markdown subset keeps HTML as text and only links http(s)', () => {
    const { blocks, unsupported } = parseMarkdown('## Quick answer\n\nOne\ntwo **bold** [x](https://a.b) [y](javascript:z)\n\n- a\n- b\n\n1. c\n\n<b>raw</b>\n# Title')
    assert.deepEqual(blocks.map((b) => b.type), ['h2', 'p', 'ul', 'ol', 'p', 'p'])
    assert.deepEqual(blocks[1].inlines, [{ type: 'text', value: 'One two ' }, { type: 'strong', value: 'bold' }, { type: 'text', value: ' ' }, { type: 'link', text: 'x', href: 'https://a.b' }, { type: 'text', value: ' ' }, { type: 'text', value: 'y' }])
    assert.equal(unsupported.length, 2)
    assert.deepEqual(parseInline('<script>'), [{ type: 'text', value: '<script>' }])
})

test('the fixtures publish; all six modules are listed with their own articles (LEARN-HUB-001)', () => {
    const a = fixture('fixture-protein')
    const b = fixture('fixture-labels')
    assert.deepEqual(publicationProblems(a), [])
    assert.deepEqual(publicationProblems(b), [])
    const groups = topicGroups(publishedArticles([a, b]))
    assert.deepEqual(groups.map((g) => g.label), ['Getting to Know CKD', 'Understanding Nutrients', 'Food Portions & Exchanges', 'Everyday Food Decisions', 'Understanding My Records & Goals', 'Living With Your Care Plan'])
    assert.deepEqual(groups.map((g) => g.articles.map((x) => x.id)), [[], ['fixture-protein'], [], ['fixture-labels'], [], []])
    assert.ok(TOPICS.every((t) => t.summary.endsWith('.')))
    assert.equal(TOPICS[5].summary, 'Prepare questions for your care team and plan your next steps.')
    assert.equal(a.readingMinutes, 1)
})

test('only published, sourced, reviewed articles are offered (DH-SPEC-002 §5.6, §5.11)', () => {
    const src = read('./fixtures/learn/fixture-protein.md')
    const problems = (s) => publicationProblems(readArticle(s, 'fixture-protein'))
    for (const status of ['draft', 'pending-review', 'approved']) assert.ok(problems(swap(src, 'status: published', `status: ${status}`)).includes(`status is ${status}`))
    assert.ok(problems(swap(src, 'verified: true', 'verified: false')).some((p) => p.includes('verified must be true')))
    assert.ok(problems(swap(src, 'url: https://www.niddk.nih.gov/health-information/kidney-disease/chronic-kidney-disease-ckd/eating-nutrition', 'url: https://example.org/resource')).some((p) => p.includes('placeholder')))
    assert.ok(problems(swap(src, '  clinical:\n    status: done', '  clinical:\n    status: pending')).includes('review.clinical: status done with a date'))
    assert.ok(problems(swap(src, '    date: 2026-11-29\n  clinical', '    date: null\n  clinical')).includes('review.editorial: status done with a date'))
    assert.ok(problems(swap(src, '## Quick answer', '## Overview')).includes('body: start with "## Quick answer"'))
    assert.ok(problems(swap(src, 'Fixture text', 'A kidney-friendly fixture')).some((p) => p.startsWith('wording')))
    assert.ok(publicationProblems(readArticle(src, 'other-name')).some((p) => p.includes('must match the file name')))
    assert.ok(publicationProblems(readArticle('not an article', 'x')).some((p) => p.startsWith('front matter')))
    const twice = publishedArticles([fixture('fixture-protein'), fixture('fixture-protein')])
    assert.equal(twice.length, 0)
})

test('review lines show only recorded reviews; clinical only when disclosed', () => {
    assert.deepEqual(reviewLines(fixture('fixture-protein')).map((r) => r.text), ['Reviewed by the RenalPlate team', 'Reviewed by the fixture reviewer'])
    assert.deepEqual(reviewLines(fixture('fixture-labels')).map((r) => r.kind), ['editorial'])
})

test('reminders link only to published articles (§5.8)', () => {
    const published = publishedArticles([fixture('fixture-protein')])
    assert.equal(articleForReminder(published, { id: 'sample-layout-1' })?.id, 'fixture-protein')
    assert.equal(articleForReminder(published, { id: 'x', learnArticleId: 'fixture-protein' })?.id, 'fixture-protein')
    assert.equal(articleForReminder(published, { id: 'x', learnArticleId: 'understanding-protein' }), null)
    assert.equal(articleForReminder([], { id: 'sample-layout-1' }), null)
})

const bundled = () => readdirSync(ARTICLES).filter((f) => f.endsWith('.md')).map((f) => readArticle(readFileSync(new URL(f, ARTICLES), 'utf8'), f.replace(/\.md$/, '')))

test('bundled article files are readable, and none is published before review', () => {
    const all = bundled()
    assert.ok(all.length >= 3)
    for (const a of all) {
        assert.deepEqual(a._readProblems, [], a.fileId)
        assert.equal(a.id, a.fileId)
        assert.ok(['draft', 'pending-review'].includes(a.status), `${a.fileId} is ${a.status}`)
        assert.equal(isPublished(a), false, a.fileId)
        assert.ok(a.sources.every((s) => s.verified === false), `${a.fileId}: sources are verified by a person, not by the draft`)
    }
    assert.deepEqual(visibleArticles(all), [], 'nothing is visible without preview')
})

test('internal preview: only the protein serving article, and only in a preview build (D-145)', () => {
    const all = bundled()
    assert.deepEqual(visibleArticles(all, { preview: true }).map((a) => a.id), ['protein-food-serving'])
    const p = all.find((a) => a.id === 'protein-food-serving')
    assert.deepEqual(contentProblems(p), [])
    assert.equal(p.topic, 'food-portions-exchanges')
    assert.ok(p.blocks[1].inlines[0].value.startsWith('Taiwan’s food exchange table uses about 7 g of protein'))
    // the five cards exactly as specified (LEARN-HUB-001 table)
    assert.deepEqual(p.cards.map((c) => [c.name, c.weight, c.protein, c.energy]), [
        ['Egg', '55 g', 'About 7 g', 'About 75 kcal'],
        ['Traditional tofu', '80 g', 'About 7 g', 'About 75 kcal'],
        ['Soft tofu', '140 g', 'About 7 g', 'About 75 kcal'],
        ['Milkfish', '35 g', 'About 7 g', 'About 75 kcal'],
        ['Skinless chicken breast', '30 g', 'About 7 g', 'About 55 kcal'],
    ])
    assert.deepEqual(p.cards.map((c) => c.sourceUrl.split('#')[1]), ['page=5', 'page=5', 'page=5', 'page=5', 'page=3'])
    // a preview article never feeds a reminder link, and is not previewable when incomplete or not marked
    assert.equal(articleForReminder([p], { id: 'x', learnArticleId: 'protein-food-serving' }), null)
    assert.equal(isPreviewable({ ...p, preview: false }), false)
    assert.equal(isPreviewable({ ...p, status: 'draft' }), false)
    assert.equal(isPreviewable({ ...p, cards: [{ ...p.cards[0], weight: '' }] }), false)
    assert.equal(isPreviewable({ ...p, cards: [{ ...p.cards[0], illustration: 'cake' }] }), false)
})

test('a link whose address has brackets is read whole', () => {
    assert.deepEqual(parseInline('[a](javascript:alert(1)) b'), [{ type: 'text', value: 'a' }, { type: 'text', value: ' b' }])
    assert.deepEqual(parseInline('[w](https://en.wikipedia.org/wiki/X_(y))'), [{ type: 'link', text: 'w', href: 'https://en.wikipedia.org/wiki/X_(y)' }])
})

test('intro comic manifest: three panels, words as text, artwork recorded (UX-COMIC-001, D-147)', () => {
    const m = JSON.parse(read('../src/assets/learning/comics/intro/manifest.json'))
    assert.equal(m.comicId, 'COMIC-HUB-001')
    assert.deepEqual(m.panels.map((p) => p.id), ['COMIC-HUB-001-P1', 'COMIC-HUB-001-P2', 'COMIC-HUB-001-P3'])
    assert.deepEqual(m.panels.map((p) => p.caption), [
        "I want to take better care of my kidneys… but sometimes it's hard to know what to eat and why.",
        'Learn about kidney health, key nutrients, food portions, everyday food choices, and your records and goals.',
        "Let's explore short, trustworthy articles together, at your own pace!",
    ])
    assert.deepEqual(m.panels.map((p) => p.file), ['COMIC-HUB-001-P1.webp', 'COMIC-HUB-001-P2.webp', 'COMIC-HUB-001-P3.webp'])
    assert.ok(m.panels.every((p) => p.alt.length > 20), 'pictures carry a description')
    const files = readdirSync(new URL('../src/assets/learning/comics/intro/', import.meta.url))
    for (const p of m.panels) {
        for (const k of ['file', 'alt', 'author', 'provenance', 'rights', 'reviewStatus']) assert.ok(k in p, `${p.id}: ${k} is recorded`)
        // a panel with artwork must name a file that exists and say where it came from and who may use it
        if (p.file) assert.ok(files.includes(p.file) && p.provenance && p.rights, `${p.id}: file, provenance and rights`)
    }
    assert.ok(!m.panels.some((p) => /safe|recommend|should eat|target/i.test(p.caption)), 'no medical claims in captions')
})

test('Topic 03 comic manifest (UX-COMIC-002 pilot): dialogue as text, no artwork yet, review pending', () => {
    const m = JSON.parse(read('../src/assets/learning/comics/topic-03/manifest.json'))
    assert.equal(m.id, 'COMIC-TOPIC-03')
    assert.equal(m.topicId, 'food-portions-exchanges')
    assert.ok(TOPICS.some((t) => t.key === m.topicId))
    assert.equal(m.reviewStatus, 'pending_clinical_review')
    assert.deepEqual(m.panels.map((p) => p.dialogue), [
        'These foods look different. What does ‘one serving’ actually mean?',
        "A reference serving, a food's weight, and its protein amount are different things.",
        "Let's see how everyday foods compare, one card at a time!",
    ])
    assert.equal(m.supportingNote, 'Reference exchanges help compare foods. They are not your personal daily nutrition goal.')
    assert.deepEqual(m.sourceIds, ['TW13', 'TW14', 'TW15', 'CR2-01', 'CR2-02', 'CR2-03', 'CR2-04'])
    // template art from Lenina (30 Nov): three files, each recorded with provenance, rights and a description
    const files = readdirSync(new URL('../src/assets/learning/comics/topic-03/', import.meta.url))
    assert.deepEqual(files.filter((f) => f.endsWith('.webp')).sort(), ['panel-01.webp', 'panel-02.webp', 'panel-03.webp'])
    assert.deepEqual(m.panels.map((p) => p.imageSrc), ['panel-01.webp', 'panel-02.webp', 'panel-03.webp'])
    assert.ok(m.panels.every((p) => p.provenance && p.rights && p.alt.length > 20 && p.reviewStatus.includes('approval pending')))
})

test('every topic has a comic manifest; only Topic 03 has (template) artwork; none approved (UX-COMIC-002, D-150, D-151)', () => {
    const dirs = readdirSync(new URL('../src/assets/learning/comics/', import.meta.url)).filter((d) => d.startsWith('topic-')).sort()
    assert.deepEqual(dirs, ['topic-01', 'topic-02', 'topic-03', 'topic-04', 'topic-05', 'topic-06'])
    const ms = dirs.map((d) => JSON.parse(read(`../src/assets/learning/comics/${d}/manifest.json`)))
    assert.deepEqual(ms.map((m) => m.topicId), TOPICS.map((t) => t.key), 'one comic per topic, in module order')
    for (const m of ms) {
        assert.equal(m.panels.length, 3, m.id)
        assert.ok(m.panels.every((p, i) => p.id === `${m.id}-P${i + 1}` && p.dialogue), m.id)
        if (m.id !== 'COMIC-TOPIC-03') assert.ok(m.panels.every((p) => p.imageSrc === null), `${m.id}: no artwork yet`)
        assert.notEqual(m.reviewStatus, 'approved', m.id)
        assert.ok(!/\d/.test(m.panels.map((p) => p.dialogue).join(' ')), `${m.id}: no numbers in dialogue`)
        assert.ok(!/safe food|bad food|must eat|must avoid/i.test(JSON.stringify(m.panels.map((p) => p.dialogue)) + m.supportingNote), m.id)
    }
    assert.ok(ms.filter((m) => m.id !== 'COMIC-TOPIC-03').every((m) => m.copyStatus.startsWith('placeholder dialogue')), 'placeholder copy is marked as such')
})
