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

/** Topic labels in display order (DH-SPEC-002 §5.1). Only topics with a published article are shown. */
export const TOPICS = Object.freeze([
    Object.freeze({ key: 'getting-started', label: 'Getting started' }),
    Object.freeze({ key: 'understanding-nutrition', label: 'Understanding nutrition' }),
    Object.freeze({ key: 'everyday-food-choices', label: 'Everyday food choices' }),
])
const TOPIC_KEYS = TOPICS.map((t) => t.key)

// wording that would read as a promise about someone's health; articles explain, they don't approve foods
const CLAIMS = /kidney[- ]?(friendly|safe)|ckd[- ]?(approved|friendly|safe)|\bsafe for\b|allergy[- ]?safe|\bcures?\b|guarantee/i

const isText = (s) => typeof s === 'string' && s.trim() !== ''
const isDate = (d) => typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d)
// a real, checkable address: http(s), and not a placeholder from the template
const isRealUrl = (u) => typeof u === 'string' && /^https?:\/\/\S+$/.test(u) && !/\/\/(www\.)?example\.(org|com|net)\b/i.test(u)
const reviewDone = (r) => r?.status === 'done' && isDate(r?.date)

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

/** What stops this article being published. Empty array = it may be shown. */
export function publicationProblems(article) {
    const a = article ?? {}
    const problems = [...(a._readProblems ?? [])]
    if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(a.id ?? '')) problems.push('id: lower-case words joined by "-"')
    if (a.fileId && a.id !== a.fileId) problems.push(`id "${a.id}" must match the file name "${a.fileId}"`)
    if (!isText(a.title)) problems.push('title')
    if (!isText(a.summary)) problems.push('summary')
    if (!TOPIC_KEYS.includes(a.topic)) problems.push(`topic: one of ${TOPIC_KEYS.join(', ')}`)
    if (!STATUSES.includes(a.status)) problems.push(`status: one of ${STATUSES.join(', ')}`)
    else if (a.status !== 'published') problems.push(`status is ${a.status}`)
    if (!isDate(a.updated)) problems.push('updated: YYYY-MM-DD')
    if (!a.sources?.length) problems.push('sources: at least one')
    a.sources?.forEach((s, n) => {
        if (!isText(s?.organisation) || !isText(s?.title)) problems.push(`source ${n + 1}: organisation and title`)
        if (!isRealUrl(s?.url)) problems.push(`source ${n + 1}: a real http(s) link (no placeholder)`)
        if (s?.verified !== true) problems.push(`source ${n + 1}: verified must be true (someone opened and checked it)`)
        if (s?.published != null && !isDate(s.published)) problems.push(`source ${n + 1}: published must be YYYY-MM-DD or blank`)
    })
    if (!reviewDone(a.review?.editorial)) problems.push('review.editorial: status done with a date')
    if (!reviewDone(a.review?.clinical)) problems.push('review.clinical: status done with a date')
    if (a.review?.clinical?.disclose === true && !isText(a.review?.clinical?.designation)) problems.push('review.clinical: designation is needed to disclose it')
    if (a.blocks?.[0]?.type !== 'h2' || a.blocks[0].text.toLowerCase() !== 'quick answer') problems.push('body: start with "## Quick answer"')
    const claim = (a._text ?? '').match(CLAIMS)
    if (claim) problems.push(`wording: remove "${claim[0]}"`)
    return problems
}

export const isPublished = (article) => publicationProblems(article).length === 0

/** Published articles, newest topic order then title. Duplicated ids are all left out. */
export function publishedArticles(articles) {
    const ok = articles.filter(isPublished)
    const ids = ok.map((a) => a.id)
    return ok
        .filter((a) => ids.indexOf(a.id) === ids.lastIndexOf(a.id))
        .sort((x, y) => TOPIC_KEYS.indexOf(x.topic) - TOPIC_KEYS.indexOf(y.topic) || x.title.localeCompare(y.title))
}

/** Topic sections that actually have articles (no empty sections, DH-SPEC-002 §5.1). */
export function topicGroups(published) {
    return TOPICS.map((t) => ({ ...t, articles: published.filter((a) => a.topic === t.key) })).filter((g) => g.articles.length)
}

/** The published article for a reminder, or null (never a broken link, §5.8). */
export function articleForReminder(published, rule) {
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
