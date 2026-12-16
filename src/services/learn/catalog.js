/**
 * Learn article rules (DH-SPEC-002 §5; D-144). Pure module.
 *
 * An article file is Markdown with front matter (see src/content/learn/README.md). It reaches
 * people only when it is published: status "published", at least one verified source with a real
 * link, a recorded editorial review and a recorded clinical review (each with a date), and a body
 * that starts with "## Quick answer". Everything else (draft, pending-review, approved but not
 * designated) stays out. Nothing here makes a clinical judgement; it only checks that the records
 * the team keeps are complete.
 */
import { splitFrontmatter, FrontmatterError } from './frontmatter.js'
import { parseMarkdown, plainText } from './markdown.js'

export const STATUSES = Object.freeze(['draft', 'pending-review', 'approved', 'published'])

/** The six knowledge modules of the Learning Hub, in display order (LEARN-HUB-001, D-145; module 6 wording D-147). */
export const TOPICS = Object.freeze([
    Object.freeze({ key: 'getting-to-know-ckd', label: 'Getting to Know CKD', summary: 'Understand common kidney tests and why food advice can vary.' }),
    Object.freeze({ key: 'understanding-nutrients', label: 'Understanding Nutrients', summary: 'Learn what protein, energy and other nutrients mean.' }),
    Object.freeze({ key: 'food-portions-exchanges', label: 'Food Portions & Exchanges', summary: 'Compare reference servings, food weights and nutrient estimates.' }),
    Object.freeze({ key: 'everyday-food-decisions', label: 'Everyday Food Decisions', summary: 'Explore food labels and familiar Taiwanese meals.' }),
    Object.freeze({ key: 'records-and-goals', label: 'Understanding My Records & Goals', summary: 'Make sense of recorded totals and where goals come from.' }),
    Object.freeze({ key: 'living-with-care-plan', label: 'Living With Your Care Plan', summary: 'Prepare questions for your care team and plan your next steps.' }),
])

/** Food illustrations a serving card may use (components/learn/FoodIllustration.vue). */
export const ILLUSTRATIONS = Object.freeze(['egg', 'traditional-tofu', 'soft-tofu', 'fish-fillet', 'chicken-breast'])

/** Languages a source may be in besides English (shown next to the source, D-164). */
export const SOURCE_LANGUAGES = Object.freeze(['zh-Hant'])

/** Small drawings an article may show after its quick answer, two at a time (components/learn/ArticleSketch.vue, D-158). */
export const SKETCHES = Object.freeze(['kidney', 'report', 'plan', 'question', 'bento', 'bowl', 'egg', 'cup', 'tofu', 'scale', 'fish', 'pan', 'pack', 'sauce', 'note', 'bars', 'sun'])
const TOPIC_KEYS = TOPICS.map((t) => t.key)

// wording that would read as a promise about someone's health; articles explain, they don't approve foods
const CLAIMS = /kidney[- ]?(friendly|safe)|ckd[- ]?(approved|friendly|safe)|\bsafe for\b|allergy[- ]?safe|\bcures?\b|guarantee/i

const isText = (s) => typeof s === 'string' && s.trim() !== ''
const isDate = (d) => typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d)
// a real, checkable address: http(s), and not a placeholder from the template
const isRealUrl = (u) => typeof u === 'string' && /^https?:\/\/\S+$/.test(u) && !/\/\/(www\.)?example\.(org|com|net)\b/i.test(u)
const reviewDone = (r) => r?.status === 'done' && isDate(r?.date)
// the article pack's own id (RP01, EDU-CKD-001): the stable key the content team uses (D-158)
const isRef = (r) => typeof r === 'string' && /^[A-Z0-9]+(-[A-Z0-9]+)*$/.test(r)
// position within its topic: 1, 2, 3 …
const orderOf = (a) => (/^[1-9]\d*$/.test(String(a?.order ?? '')) ? Number(a.order) : Infinity)

/** Reads one article file. Never throws: a file that can't be read comes back with problems. */
export function readArticle(source, fileId = null) {
    let data = {}
    let body = ''
    const problems = []
    try {
        ;({ data, body } = splitFrontmatter(source))
    } catch (e) {
        if (!(e instanceof FrontmatterError)) throw e
        problems.push(`front matter: ${e.message}`)
    }
    const { blocks, unsupported } = parseMarkdown(body)
    problems.push(...unsupported)
    const text = plainText(blocks)
    const words = text.split(/\s+/).filter(Boolean).length
    return {
        ...data,
        id: data.id ?? fileId,
        fileId,
        sources: Array.isArray(data.sources) ? data.sources : [],
        relatedReminderIds: Array.isArray(data.relatedReminderIds) ? data.relatedReminderIds : [],
        blocks,
        readingMinutes: Math.max(1, Math.round(words / 200)),
        _text: [data.title, data.summary, text].filter(Boolean).join('\n'),
        _readProblems: problems,
    }
}

/** Problems with the content itself, whatever its review state (preview articles must pass these too). */
export function contentProblems(article) {
    const a = article ?? {}
    const problems = [...(a._readProblems ?? [])]
    if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(a.id ?? '')) problems.push('id: lower-case words joined by "-"')
    if (a.fileId && a.id !== a.fileId) problems.push(`id "${a.id}" must match the file name "${a.fileId}"`)
    if (!isText(a.title)) problems.push('title')
    if (!isText(a.summary)) problems.push('summary')
    if (!TOPIC_KEYS.includes(a.topic)) problems.push(`topic: one of ${TOPIC_KEYS.join(', ')}`)
    if (!STATUSES.includes(a.status)) problems.push(`status: one of ${STATUSES.join(', ')}`)
    if (!isDate(a.updated)) problems.push('updated: YYYY-MM-DD')
    if (a.ref != null && !isRef(a.ref)) problems.push('ref: the pack id in capitals, e.g. RP01 or EDU-CKD-001')
    if (a.order != null && orderOf(a) === Infinity) problems.push('order: 1, 2, 3 …')
    if (a.sketch != null) {
        if (!Array.isArray(a.sketch) || a.sketch.length !== 2 || !a.sketch.every((k) => SKETCHES.includes(k)))
            problems.push(`sketch: two of ${SKETCHES.join(', ')}`)
        if (!isText(a.sketchCaption)) problems.push('sketchCaption: one sentence under the drawing')
    }
    if (!a.sources?.length) problems.push('sources: at least one')
    a.sources?.forEach((s, n) => {
        if (!isText(s?.organisation) || !isText(s?.title)) problems.push(`source ${n + 1}: organisation and title`)
        // an internal brief (internal: true) has no public address; every other source needs a real link
        if (s?.internal === true ? s?.url != null && !isRealUrl(s.url) : !isRealUrl(s?.url)) problems.push(`source ${n + 1}: a real http(s) link (no placeholder)`)
        if (s?.published != null && !isDate(s.published)) problems.push(`source ${n + 1}: published must be YYYY-MM-DD or blank`)
        if (s?.updated != null && !isDate(s.updated)) problems.push(`source ${n + 1}: updated must be YYYY-MM-DD or blank`)
        // a source in Chinese says so, and one with a Chinese title carries an English title too (D-164)
        if (s?.language != null && !SOURCE_LANGUAGES.includes(s.language)) problems.push(`source ${n + 1}: language must be ${SOURCE_LANGUAGES.join(' or ')}`)
        if (/^[\u3400-\u9fff0-9]/.test(String(s?.title ?? '').trim()) && (s?.language !== 'zh-Hant' || !isText(s?.titleEn)))
            problems.push(`source ${n + 1}: a Chinese title needs language: zh-Hant and titleEn (its English title)`)
        if (s?.kind != null && !isText(s.kind)) problems.push(`source ${n + 1}: kind is a short description, e.g. Patient handbook (PDF)`)
    })
    if (a.review?.clinical?.disclose === true && !isText(a.review?.clinical?.designation)) problems.push('review.clinical: designation is needed to disclose it')
    if (a.blocks?.[0]?.type !== 'h2' || a.blocks[0].text.toLowerCase() !== 'quick answer') problems.push('body: start with "## Quick answer"')
    if (a.cards != null) {
        if (!Array.isArray(a.cards) || !a.cards.length) problems.push('cards: a list, or leave it out')
        else
            a.cards.forEach((c, n) => {
                for (const f of ['name', 'weight', 'protein', 'energy', 'basis', 'source'])
                    if (!isText(c?.[f])) problems.push(`card ${n + 1}: ${f}`)
                if (!ILLUSTRATIONS.includes(c?.illustration)) problems.push(`card ${n + 1}: illustration one of ${ILLUSTRATIONS.join(', ')}`)
                if (c?.sourceUrl != null && !isRealUrl(c.sourceUrl)) problems.push(`card ${n + 1}: sourceUrl must be a real http(s) link`)
            })
    }
    const claim = (a._text ?? '').match(CLAIMS)
    if (claim) problems.push(`wording: remove "${claim[0]}"`)
    return problems
}

/** What stops this article being published. Empty array = it may be shown to everyone. */
export function publicationProblems(article) {
    const a = article ?? {}
    const problems = contentProblems(a)
    if (STATUSES.includes(a.status) && a.status !== 'published') problems.push(`status is ${a.status}`)
    a.sources?.forEach((s, n) => {
        if (s?.verified !== true) problems.push(`source ${n + 1}: verified must be true (someone opened and checked it)`)
    })
    if (!reviewDone(a.review?.editorial)) problems.push('review.editorial: status done with a date')
    if (!reviewDone(a.review?.clinical)) problems.push('review.clinical: status done with a date')
    return problems
}

export const isPublished = (article) => publicationProblems(article).length === 0

/**
 * Internal preview (D-145): an article marked `preview: true` and waiting for review may be shown,
 * clearly labelled "Draft — Pending Clinical Review", only in builds that turn preview on (the
 * local dev server, or VITE_LEARN_PREVIEW=true). Its content must still be complete and sourced.
 */
export const isPreviewable = (article) =>
    article?.preview === true && article?.status === 'pending-review' && contentProblems(article).length === 0

export const isDraftPreview = (article) => !isPublished(article)

/** Articles people can open: published ones, plus preview articles when preview is on, in topic order then `order`. Duplicated ids or refs are all left out. */
export function visibleArticles(articles, { preview = false } = {}) {
    const ok = articles.filter((a) => isPublished(a) || (preview && isPreviewable(a)))
    const ids = ok.map((a) => a.id)
    const refs = ok.map((a) => a.ref).filter(Boolean)
    return ok
        .filter((a) => ids.indexOf(a.id) === ids.lastIndexOf(a.id) && (!a.ref || refs.indexOf(a.ref) === refs.lastIndexOf(a.ref)))
        .sort((x, y) => TOPIC_KEYS.indexOf(x.topic) - TOPIC_KEYS.indexOf(y.topic) || orderOf(x) - orderOf(y) || x.title.localeCompare(y.title))
}

export const publishedArticles = (articles) => visibleArticles(articles)

export const findTopic = (key) => TOPICS.find((t) => t.key === key) ?? null

/** All six modules, each with the articles people can open in it (LEARN-HUB-001). */
export function topicGroups(visible) {
    return TOPICS.map((t) => ({ ...t, articles: visible.filter((a) => a.topic === t.key) }))
}

/** The published article for a reminder, or null (never a broken link, §5.8). Preview articles are never linked. */
export function articleForReminder(visible, rule) {
    const published = visible.filter(isPublished)
    if (!rule) return null
    const byId = rule.learnArticleId ? published.find((a) => a.id === rule.learnArticleId) : null
    return byId ?? published.find((a) => a.relatedReminderIds.includes(rule.id)) ?? null
}

/** Review lines exactly as recorded; nothing is shown for a review that hasn't happened. */
export function reviewLines(article) {
    const lines = []
    const ed = article?.review?.editorial
    if (reviewDone(ed)) lines.push({ kind: 'editorial', label: 'Content reviewed', date: ed.date, text: 'Reviewed by the RenalPlate team' })
    const cl = article?.review?.clinical
    if (reviewDone(cl) && cl.disclose === true && isText(cl.designation)) lines.push({ kind: 'clinical', label: 'Clinical review', date: cl.date, text: `Reviewed by ${cl.designation}` })
    return lines
}
