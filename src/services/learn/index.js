/**
 * Learn articles: every Markdown file in src/content/learn/articles is read, and only the ones that
 * pass the publication rules are offered (DH-SPEC-002 §5.6). Drafts and articles waiting for review
 * are never shown, except articles marked for the internal preview in a preview build (D-145), which
 * carry a "Draft — Pending Clinical Review" label. A normal build doesn't ship their text at all:
 * vite-plugins/learnContentGate.js replaces each unpublished file with a stub (D-160).
 */
import { readArticle, visibleArticles } from './catalog.js'

const files = import.meta.glob('../../content/learn/articles/*.md', { query: '?raw', import: 'default', eager: true })

export const allArticles = Object.entries(files).map(([path, source]) => readArticle(source, path.split('/').pop().replace(/\.md$/, '')))

// internal preview (D-145): the local dev server, or a build made with VITE_LEARN_PREVIEW=true
export const learnPreview = import.meta.env.DEV || import.meta.env.VITE_LEARN_PREVIEW === 'true'

export const learnArticles = Object.freeze(visibleArticles(allArticles, { preview: learnPreview }))

export const findArticle = (id) => learnArticles.find((a) => a.id === id) ?? null

export { topicGroups, articleForReminder, reviewLines, isDraftPreview, findTopic, TOPICS } from './catalog.js'
