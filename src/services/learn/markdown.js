/**
 * The Markdown subset Learn articles are written in (DH-SPEC-002 §5.7: no arbitrary HTML).
 * The result is plain data that MarkdownBody.vue turns into elements, so HTML in a file is shown as
 * text, never run. Pure module.
 *
 * Blocks: "## " and "### " headings, paragraphs (lines joined), "- " lists, "1. " lists.
 * Inline: **bold** and [text](https://…) links. Links to anything but http(s) stay plain text.
 * Anything else ("# " title, tables, images, code fences, quotes) is reported as unsupported.
 */

const LINK = /\[([^\]]+)\]\(((?:[^()\s]|\([^()\s]*\))+)\)/
const BOLD = /\*\*([^*]+)\*\*/

export function parseInline(text) {
    const out = []
    let rest = String(text)
    while (rest) {
        const l = rest.match(LINK)
        const b = rest.match(BOLD)
        const next = [l, b].filter(Boolean).sort((x, y) => x.index - y.index)[0]
        if (!next) {
            out.push({ type: 'text', value: rest })
            break
        }
        if (next.index > 0) out.push({ type: 'text', value: rest.slice(0, next.index) })
        if (next === l) {
            out.push(/^https?:\/\/\S+$/.test(l[2]) ? { type: 'link', text: l[1], href: l[2] } : { type: 'text', value: l[1] })
        } else {
            out.push({ type: 'strong', value: b[1] })
        }
        rest = rest.slice(next.index + next[0].length)
    }
    return out
}

export function parseMarkdown(source) {
    const blocks = []
    const unsupported = []
    let para = []
    let list = null
    const flushPara = () => {
        if (para.length) blocks.push({ type: 'p', inlines: parseInline(para.join(' ')) })
        para = []
    }
    const flushList = () => {
        if (list) blocks.push(list)
        list = null
    }
    String(source ?? '')
        .replace(/\r\n?/g, '\n')
        .split('\n')
        .forEach((raw, idx) => {
            const line = raw.trim()
            const no = idx + 1
            if (!line) {
                flushPara()
                flushList()
                return
            }
            let m
            if ((m = line.match(/^(#{2,3})\s+(.+)$/))) {
                flushPara()
                flushList()
                blocks.push({ type: m[1].length === 2 ? 'h2' : 'h3', text: m[2].trim() })
            } else if ((m = line.match(/^[-*]\s+(.+)$/)) || (m = line.match(/^\d+[.)]\s+(.+)$/))) {
                flushPara()
                const type = /^\d/.test(line) ? 'ol' : 'ul'
                if (list && list.type !== type) flushList()
                list ??= { type, items: [] }
                list.items.push(parseInline(m[1]))
            } else if (/^(#\s|#{4,}|```|>|\||!\[|<)/.test(line)) {
                unsupported.push(`line ${no}: "${line.slice(0, 30)}" is not supported`)
                flushPara()
                flushList()
                blocks.push({ type: 'p', inlines: [{ type: 'text', value: line }] })
            } else {
                flushList()
                para.push(line)
            }
        })
    flushPara()
    flushList()
    return { blocks, unsupported }
}

/** Plain text of the body, for reading time and wording checks. */
export function plainText(blocks) {
    const inl = (xs) => xs.map((x) => x.value ?? x.text).join('')
    return blocks
        .map((b) => (b.text ? b.text : b.inlines ? inl(b.inlines) : b.items.map(inl).join(' ')))
        .join('\n')
}
