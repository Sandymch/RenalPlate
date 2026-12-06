/**
 * General CKD educational reminders in Food Review (DH-SPEC-001 §11; DH-SPEC-002 §4.8; D-133).
 *
 * The rules are the teammate's (team scope v0.2 §5, Firestore `alertRules`); this file only
 * matches them, it never invents one. A rule matches whole words in a confirmed food name.
 * Nothing is inferred from a dish name beyond its words, and a reminder never changes, removes
 * or rejects a food. Pure: no Vue.
 *
 * Rule shape (proposal for the teammate, pending contract):
 * { id, version, status: 'approved' | 'sample', title, statement, terms: [word or phrase],
 *   source: { organisation, title, url, section, verified: boolean } | null, learnArticleId? }
 */

const words = (text) => String(text ?? '').toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9\s]/g, ' ').split(/\s+/).filter(Boolean)

// a term matches when its words appear in the name in order, as whole words ("noodle" matches
// "noodles" through a plural s, but "rice" does not match "licorice")
const stem = (w) => (w.length > 3 && w.endsWith('s') && !w.endsWith('ss') ? w.slice(0, -1) : w)
// Chinese (and other CJK) names have no spaces between words, so a CJK term matches as a
// substring of the name with spaces removed ("火腿" in "火腿蛋餅"). Latin terms stay whole-word.
const CJK = /[\u3400-\u9fff\uf900-\ufaff]/
const compact = (text) => String(text ?? '').normalize('NFKC').toLowerCase().replace(/\s+/g, '')
const containsCjkTerm = (name, term) => compact(name).includes(compact(term))

function containsTerm(nameWords, term) {
    const t = words(term).map(stem)
    const n = nameWords.map(stem)
    if (!t.length) return false
    for (let i = 0; i + t.length <= n.length; i++) {
        if (t.every((w, j) => n[i + j] === w)) return true
    }
    return false
}

/** Only usable rules: approved (or sample in a test build) with a title and a statement. */
const usable = (rule, { allowSamples }) => rule && rule.title && rule.statement && Array.isArray(rule.terms) &&
    (rule.status === 'approved' || (allowSamples && rule.status === 'sample'))

/**
 * @param {Array} items  confirmed food items ({ name }); unconfirmed AI names must not be passed
 * @param {Array} rules
 * @returns {Array} [{ rule, foods: [name], terms: [term] }] in rule order, one per rule
 */
export function matchReminders(items, rules, { allowSamples = false } = {}) {
    const names = items.map((it) => String(it.name ?? '').trim()).filter(Boolean)
    return rules.filter((r) => usable(r, { allowSamples })).map((rule) => {
        const foods = []
        const terms = new Set()
        for (const name of names) {
            const nameWords = words(name)
            const hit = rule.terms.filter((term) => (CJK.test(term) ? containsCjkTerm(name, term) : containsTerm(nameWords, term)))
            if (hit.length) {
                if (!foods.includes(name)) foods.push(name)
                hit.forEach((t) => terms.add(t))
            }
        }
        return foods.length ? { rule, foods, terms: [...terms] } : null
    }).filter(Boolean)
}

/** A link only for a verified source with an http(s) URL (DH-SPEC-001 §11.2). */
export const sourceLink = (source) => (source?.verified && /^https?:\/\//.test(source.url ?? '') ? source.url : null)
