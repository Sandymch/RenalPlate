/**
 * Keeps unreviewed Learning content out of normal builds (D-160, PR review).
 *
 * The app already hides articles and comics that are not reviewed (catalog.js publication rules,
 * comicGate.js), but hiding is not enough: every article file and comic picture would still be
 * shipped in the built files and could be opened by address. So in a normal build:
 *   - an article file whose front matter is not `status: published` is replaced by a short stub
 *     (its id and `status: draft`), so none of its text is in the bundle;
 *   - a comic folder whose manifest is not `reviewStatus: approved` ships only the manifest's id
 *     and status, and its pictures are not emitted at all.
 * Preview builds (dev server, or VITE_LEARN_PREVIEW=true) are left untouched, so drafts can be
 * reviewed there. The app's own rules still decide what is shown; this only decides what is shipped.
 */
import { readFileSync, existsSync } from 'node:fs'
import { splitFrontmatter } from '../src/services/learn/frontmatter.js'

const ARTICLE = /\/src\/content\/learn\/articles\/([^/]+)\.md\?raw$/
const COMIC = /^(.*\/src\/assets\/learning\/comics\/[^/]+)\/([^/?]+)$/

/** The front matter status of an article file, or null if it can't be read. */
export function articleStatus(source) {
    try {
        return splitFrontmatter(source).data.status ?? null
    } catch {
        return null
    }
}

/** The manifest of a comic folder, or null. */
function manifestOf(folder) {
    const p = `${folder}/manifest.json`
    if (!existsSync(p)) return null
    try {
        return JSON.parse(readFileSync(p, 'utf8'))
    } catch {
        return null
    }
}

export const articleStub = (fileId) => `---\nid: ${fileId}\nstatus: draft\n---\n`

export default function learnContentGate({ preview }) {
    return {
        name: 'renalplate-learn-content-gate',
        enforce: 'pre',
        load(id) {
            if (preview) return null
            const path = id.replace(/\\/g, '/')
            const a = path.match(ARTICLE)
            if (a) {
                const file = path.slice(0, path.indexOf('?'))
                if (articleStatus(readFileSync(file, 'utf8')) === 'published') return null
                return `export default ${JSON.stringify(articleStub(a[1]))}`
            }
            const c = path.match(COMIC)
            if (c) {
                const manifest = manifestOf(c[1])
                if (manifest?.reviewStatus === 'approved') return null
                // the manifest keeps only what the app needs to know the comic exists and is not approved
                if (c[2] === 'manifest.json') {
                    const keep = Object.fromEntries(['comicId', 'topicId', 'reviewStatus'].filter((k) => k in (manifest ?? {})).map((k) => [k, manifest[k]]))
                    return JSON.stringify(keep)
                }
                return 'export default ""' // a picture of an unapproved comic: no file is emitted
            }
            return null
        },
    }
}
