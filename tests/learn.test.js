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

const released = [
    'what-ckd-means', 'ckd-diet-differs', 'why-protein-matters', 'serving-vs-portion',
    'noticing-a-lunchbox', 'recorded-totals', 'does-advice-apply',
]

test('only the reviewed articles are visible in the release', () => {
    const all = bundled()
    assert.ok(all.length >= 3)
    for (const a of all) {
        assert.deepEqual(a._readProblems, [], a.fileId)
        assert.equal(a.id, a.fileId)
        if (released.includes(a.id)) {
            assert.deepEqual(publicationProblems(a), [], a.id)
            continue
        }
        assert.ok(['draft', 'pending-review'].includes(a.status), `${a.fileId} is ${a.status}`)
        assert.equal(isPublished(a), false, a.fileId)
        assert.ok(a.sources.every((s) => s.verified === false), `${a.fileId}: sources are verified by a person, not by the draft`)
    }
    assert.deepEqual(visibleArticles(all).map((a) => a.id), released)
    const starFruit = all.find((article) => article.id === 'star-fruit-and-kidney-disease')
    assert.deepEqual(starFruit.relatedReminderIds, ['ckd-star-fruit'])
    assert.equal(articleForReminder(all, { id: 'ckd-star-fruit', learnArticleId: starFruit.id }), null)
})

// the six-topic article pack (D-158): three articles per topic, in the pack's order
const PACK = {
    'getting-to-know-ckd': ['RP01', 'RP02', 'EDU-CKD-001'],
    'understanding-nutrients': ['RP03', 'RP04', 'RP09'],
    'food-portions-exchanges': ['EDU-PORTION-001', 'EDU-PORTION-002', 'EDU-PORTION-003'],
    'everyday-food-decisions': ['RP07', 'EDU-FOOD-001', 'RP08'],
    'records-and-goals': ['RP05', 'RP06', 'EDU-LOG-001'],
    'living-with-care-plan': ['RP10', 'EDU-CARE-001', 'EDU-CARE-002'],
}

test('internal preview: the 18 pack articles, three per topic in order, including published articles (D-145, D-158)', () => {
    const all = bundled()
    const visible = visibleArticles(all, { preview: true })
    assert.deepEqual(topicGroups(visible).map((g) => g.articles.map((a) => a.ref)), Object.values(PACK))
    for (const a of visible) {
        assert.deepEqual(contentProblems(a), [], a.id)
        const published = released.includes(a.id)
        assert.equal(a.status, published ? 'published' : 'pending-review', a.id)
        assert.equal(isPreviewable(a), !published, a.id)
        assert.deepEqual(a.blocks.filter((b) => b.type === 'h2').map((b) => b.text), ['Quick Answer', 'Understand More'], `${a.id}: the pack's two sections`)
        // the card preview is the start of the quick answer
        assert.ok(a.blocks[1].inlines[0].value.startsWith(a.summary), `${a.id}: summary is the quick answer's first sentence`)
        // every article shows either the serving cards or two small drawings with a sentence
        assert.ok(a.cards?.length || (a.sketch?.length === 2 && a.sketchCaption), `${a.id}: illustration`)
        assert.ok(a.sources.length >= 1 && a.sources.every((s) => s.verified === published))
    }
    // the older outlines stay unpublished drafts
    assert.deepEqual(all.filter((a) => !a.ref).map((a) => a.status).filter((s) => s !== 'draft'), [])

    const p = all.find((a) => a.id === 'protein-food-serving')
    assert.equal(p.ref, 'EDU-PORTION-001')
    assert.ok(p.blocks[1].inlines[0].value.startsWith('In Taiwan’s food exchange system, one exchange from the beans, fish, eggs and meat group provides about 7 g of protein.'))
    // the five cards exactly as specified (LEARN-HUB-001 table, unchanged in the pack)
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

test('sources in Chinese say so and carry an English title (D-164)', () => {
    const pack = bundled().filter((a) => a.ref)
    const zh = pack.flatMap((a) => a.sources).filter((s) => s.language === 'zh-Hant')
    assert.ok(zh.length >= 20)
    for (const s of pack.flatMap((a) => a.sources)) {
        if (/^[\u3400-\u9fff0-9]/.test(s.title)) assert.ok(s.language === 'zh-Hant' && s.titleEn && !/[\u3400-\u9fff]/.test(s.titleEn), s.title)
        if (s.language) assert.ok(s.kind, `${s.title}: says what kind of source it is`)
    }
    // the Taiwan government, society and hospital pages are all marked
    assert.ok(pack.flatMap((a) => a.sources).filter((s) => /\.gov\.tw|tsn\.org\.tw|ckd-tsn\.org\.tw/.test(s.url ?? '')).every((s) => s.language === 'zh-Hant'))
    const a = pack.find((x) => x.ref === 'RP01')
    const tw01 = a.sources.findIndex((s) => s.code === 'TW01')
    const without = (k) => ({ ...a, sources: a.sources.map((s, i) => (i === tw01 ? { ...s, [k]: undefined } : s)) })
    assert.ok(contentProblems(without('titleEn')).some((x) => x.includes('a Chinese title needs language: zh-Hant and titleEn')))
    assert.ok(contentProblems(without('language')).some((x) => x.includes('a Chinese title needs')))
    assert.ok(contentProblems({ ...a, sources: [{ ...a.sources[0], language: 'zh-TW' }] }).some((x) => x.includes('language must be zh-Hant')))
})

test('pack fields: ref, order, drawings and internal briefs are checked (D-158)', () => {
    const a = bundled().find((x) => x.id === 'recorded-totals')
    assert.deepEqual(contentProblems(a), [])
    // an internal brief has no public link; every other source still needs one
    assert.ok(a.sources.every((s) => s.internal === true && s.url === undefined))
    assert.ok(contentProblems({ ...a, sources: [{ ...a.sources[0], internal: false }] }).some((x) => x.includes('real http(s) link')))
    assert.ok(contentProblems({ ...a, sources: [{ ...a.sources[0], url: 'https://example.org/x' }] }).some((x) => x.includes('placeholder')))
    assert.ok(contentProblems({ ...a, sources: [{ ...a.sources[0], updated: '2026' }] }).some((x) => x.startsWith('source 1: updated')))
    assert.ok(contentProblems({ ...a, ref: 'rp05' }).some((x) => x.startsWith('ref')))
    assert.ok(contentProblems({ ...a, order: '0' }).some((x) => x.startsWith('order')))
    assert.ok(contentProblems({ ...a, sketch: ['note'] }).some((x) => x.startsWith('sketch:')))
    assert.ok(contentProblems({ ...a, sketch: ['note', 'cake'] }).some((x) => x.startsWith('sketch:')))
    assert.ok(contentProblems({ ...a, sketchCaption: '' }).some((x) => x.startsWith('sketchCaption')))
    // order decides the place within a topic; the same ref twice is left out
    const b = { ...a, id: 'b', fileId: 'b', ref: 'RP99', order: '1', title: 'Z' }
    assert.deepEqual(visibleArticles([{ ...a, order: '2' }, b], { preview: true }).map((x) => x.id), ['b', 'recorded-totals'])
    assert.deepEqual(visibleArticles([a, { ...b, ref: 'RP05' }], { preview: true }), [])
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

const COMIC_IMAGES = {
    'topic-01': ['getting-to-know-ckd', 'topic_01_getting_to_know_ckd.png'],
    'topic-02': ['understanding-nutrients', 'topic_02_understanding_nutrients.png'],
    'topic-03': ['food-portions-exchanges', 'topic_03_food_portions_exchanges.png'],
    'topic-04': ['everyday-food-decisions', 'topic_04_everyday_food_decisions.png'],
    'topic-05': ['records-and-goals', 'topic_05_records_and_goals.png'],
    'topic-06': ['living-with-care-plan', 'topic_06_living_with_care_plan.png'],
}

test('each topic shows its own complete comic picture, with a transcript; none approved (Image Replacement v1.1, D-153)', () => {
    const base = new URL('../src/assets/learning/comics/', import.meta.url)
    const dirs = readdirSync(base).filter((d) => d.startsWith('topic-')).sort()
    assert.deepEqual(dirs, Object.keys(COMIC_IMAGES))
    for (const d of dirs) {
        const m = JSON.parse(read(`../src/assets/learning/comics/${d}/manifest.json`))
        const [topic, file] = COMIC_IMAGES[d]
        assert.equal(m.topicId, topic, d)
        assert.ok(TOPICS.some((t) => t.key === topic))
        assert.equal(m.display, 'image', d)
        assert.equal(m.image.file, file, `${d}: the supplied file name is kept`)
        assert.ok(readdirSync(new URL(`${d}/`, base)).includes(file), `${d}: file present`)
        assert.ok(m.image.alt.length > 40 && m.image.provenance && m.image.rights && m.image.edit, d)
        assert.equal(m.image.size.length, 2)
        assert.notEqual(m.reviewStatus, 'approved', d)
        assert.ok(m.transcript.heading && m.transcript.subtitle && m.transcript.note, `${d}: transcript`)
        assert.ok(!('panels' in m), `${d}: no separate panels or captions on top of the picture`)
        // one story line per panel under the picture (D-154), no numbers
        assert.equal(m.captions.length, 3, `${d}: three captions`)
        assert.ok(m.captions.every((c) => typeof c === 'string' && c.length > 20 && !/\d/.test(c)), d)
        assert.ok(!/safe food|bad food|must eat|must avoid|kidney[- ]friendly/i.test(m.captions.join(' ')), d)
        // filled-in words: inside the picture, listed in the transcript
        for (const l of m.labels ?? []) {
            assert.ok(l.top >= 0 && l.left >= 0 && l.top + l.height <= 100 && l.left + l.width <= 100, `${d}: ${l.title} inside the picture`)
        }
        assert.equal((m.transcript.words ?? []).length, (m.labels ?? []).length || m.transcript.words.length, d)
    }
    const t3 = JSON.parse(read('../src/assets/learning/comics/topic-03/manifest.json'))
    assert.deepEqual(t3.labels.map((l) => `${l.title} ${l.detail}`), ['Serving (reference)', 'Food weight (edible amount)', 'Protein (grams)'])
    assert.deepEqual(t3.transcript.words, ['Serving (reference)', 'Food weight (edible amount)', 'Protein (grams)'])
    assert.equal(t3.transcript.note, 'Reference servings help compare foods. They are not personal dietary targets. Your care team can help you understand what applies to you.')
})
