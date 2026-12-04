/**
 * Front matter for Learn articles (DH-SPEC-002 §5.7). Reads the small YAML subset the article
 * template uses, and nothing more, so no YAML library is needed and nothing in a file can run:
 *
 *   key: value                 strings (optionally quoted), null, true, false, []
 *   key:                       followed by an indented block, either
 *     child: value             a map, or
 *     - key: value             a list of maps (further keys of the same item indented under it)
 *     - value                  a list of strings
 *
 * Anything else (tabs, flow maps, multi-line strings, anchors) is an error, so a malformed file is
 * reported rather than half-read. Pure module.
 */

export class FrontmatterError extends Error {}

function scalar(raw, line) {
    const v = raw.trim()
    if (v === '' || v === 'null' || v === '~') return null
    if (v === 'true') return true
    if (v === 'false') return false
    if (v === '[]') return []
    if (/^".*"$/.test(v)) return v.slice(1, -1).replace(/\\"/g, '"')
    if (/^'.*'$/.test(v)) return v.slice(1, -1).replace(/''/g, "'")
    if (/^[[{&*|>]/.test(v)) throw new FrontmatterError(`line ${line}: unsupported value "${v}"`)
    return v
}

const indentOf = (s) => s.length - s.trimStart().length

/** Splits "---\nfront matter\n---\nbody". Returns { data, body }. */
export function splitFrontmatter(source) {
    const text = String(source ?? '').replace(/\r\n?/g, '\n').replace(/^﻿/, '')
    const m = text.match(/^---\n([\s\S]*?)\n---\n?([\s\S]*)$/)
    if (!m) throw new FrontmatterError('the file must start with front matter between two "---" lines')
    return { data: parseFrontmatter(m[1]), body: m[2] }
}

export function parseFrontmatter(text) {
    const lines = String(text)
        .split('\n')
        .map((raw, i) => ({ raw, no: i + 1 }))
        .filter(({ raw }) => raw.trim() !== '' && !raw.trim().startsWith('#'))
    for (const { raw, no } of lines) if (/^\s*\t/.test(raw)) throw new FrontmatterError(`line ${no}: use spaces, not tabs`)
    let i = 0

    function block(indent) {
        // decides map or list from the first line at this indent
        if (i >= lines.length || indentOf(lines[i].raw) < indent) return null
        return lines[i].raw.trimStart().startsWith('- ') || lines[i].raw.trim() === '-' ? list(indent) : map(indent)
    }

    function map(indent, into = {}) {
        while (i < lines.length) {
            const { raw, no } = lines[i]
            const ind = indentOf(raw)
            if (ind < indent) break
            if (ind > indent) throw new FrontmatterError(`line ${no}: unexpected indentation`)
            const m = raw.trim().match(/^([A-Za-z][\w-]*):(?:\s+(.*))?$/)
            if (!m) throw new FrontmatterError(`line ${no}: expected "key: value"`)
            if (Object.hasOwn(into, m[1])) throw new FrontmatterError(`line ${no}: "${m[1]}" is repeated`)
            i++
            if (m[2] === undefined || m[2].trim() === '') {
                const next = i < lines.length ? indentOf(lines[i].raw) : -1
                into[m[1]] = next > indent ? block(next) : null
            } else {
                into[m[1]] = scalar(m[2], no)
            }
        }
        return into
    }

    function list(indent) {
        const out = []
        while (i < lines.length) {
            const { raw, no } = lines[i]
            const ind = indentOf(raw)
            if (ind < indent) break
            if (ind > indent || !raw.trimStart().startsWith('-')) throw new FrontmatterError(`line ${no}: expected a "- " list item`)
            const rest = raw.trimStart().replace(/^-\s?/, '')
            if (/^[A-Za-z][\w-]*:(\s|$)/.test(rest)) {
                // "- key: value" starts a map item; its other keys sit two spaces further in
                const itemIndent = ind + 2
                lines[i] = { raw: ' '.repeat(itemIndent) + rest, no }
                out.push(map(itemIndent))
            } else {
                out.push(scalar(rest, no))
                i++
            }
        }
        return out
    }

    const data = map(0)
    if (i < lines.length) throw new FrontmatterError(`line ${lines[i].no}: could not be read`)
    return data
}
