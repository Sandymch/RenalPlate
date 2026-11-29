/**
 * Learn articles bundled with the app: every Markdown file in src/content/learn/articles is read,
 * and only the ones that pass the publication rules are offered (DH-SPEC-002 §5.6). Drafts and
 * articles waiting for review are bundled as files but never shown, in any mode.
 */
import { readArticle, publishedArticles } from './catalog.js'

const files = import.meta.glob('../../content/learn/articles/*.md', { query: '?raw', import: 'default', eager: true })

export const allArticles = Object.entries(files).map(([path, source]) => readArticle(source, path.split('/').pop().replace(/\.md$/, '')))

export const learnArticles = Object.freeze(publishedArticles(allArticles))

export const findArticle = (id) => learnArticles.find((a) => a.id === id) ?? null

export { topicGroups, articleForReminder, reviewLines, TOPICS } from './catalog.js'
