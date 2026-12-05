import assert from 'node:assert/strict'
import { Buffer } from 'node:buffer'
import { setImmediate } from 'node:timers'
import { readFile } from 'node:fs/promises'
import { createRenderer, nextTick } from 'vue'
import { compileScript, parse } from 'vue/compiler-sfc'

const moduleUrl = (source) => 'data:text/javascript;base64,' + Buffer.from(source).toString('base64')
const stub = moduleUrl('export default { render() { return this.$slots.default?.() } }')

async function componentUrl(relativePath, overrides = {}) {
    const file = new URL(relativePath, import.meta.url)
    const { descriptor } = parse(await readFile(file, 'utf8'))
    const { content } = compileScript(descriptor, { id: file.pathname, inlineTemplate: true })
    return moduleUrl(content.replace(/^import\s+[^'"]+?\s+from\s+(['"])([^'"]+)\1/gm, (line, quote, specifier) => {
        const replacement = overrides[specifier] ?? (specifier.endsWith('.vue') ? stub
            : specifier.startsWith('.') ? new URL(specifier, file).href
                : import.meta.resolve(specifier))
        return line.replace(quote + specifier + quote, JSON.stringify(replacement))
    }))
}

function mount(Component, props) {
    const node = (type, text = '') => ({
        type, text, props: {}, children: [], parent: null,
        addEventListener() {}, removeEventListener() {}, setAttribute() {}, removeAttribute() {}, focus() {},
    })
    const renderer = createRenderer({
        createElement: (type) => node(type), createText: (text) => node('#text', text), createComment: () => node('#comment'),
        setText(target, text) { target.text = text },
        setElementText(target, text) { target.text = text; target.children = [] },
        parentNode: (target) => target.parent,
        nextSibling: (target) => target.parent?.children[target.parent.children.indexOf(target) + 1],
        patchProp(target, key, oldValue, value) { target.props[key] = value },
        insert(child, parent, anchor) {
            if (child.parent) child.parent.children.splice(child.parent.children.indexOf(child), 1)
            child.parent = parent
            const index = anchor ? parent.children.indexOf(anchor) : parent.children.length
            parent.children.splice(index, 0, child)
        },
        remove(target) {
            target.parent.children.splice(target.parent.children.indexOf(target), 1)
            target.parent = null
        },
    })
    const root = node('root')
    const app = renderer.createApp(Component, props)
    // The renderer has no native controls. v-model events are driven through child emissions.
    app.config.warnHandler = (message) => { throw new Error(message) }
    app.mount(root)
    return { root, unmount: () => app.unmount() }
}
const textOf = ({ text, children }) => text + children.map(textOf).join(' ')
function find(node, predicate) {
    if (predicate(node)) return node
    for (const child of node.children) {
        const found = find(child, predicate)
        if (found) return found
    }
}
const button = (root, label) => {
    const match = find(root, (node) => node.type === 'button' && textOf(node).trim() === label)
    assert.ok(match, 'Expected button ' + label)
    return match
}
const click = (root, label) => button(root, label).props.onClick()
const settle = async () => { await new Promise(setImmediate); await nextTick() }
const bindings = (key, names) => moduleUrl('export const { ' + names.join(', ') + ' } = globalThis[' + JSON.stringify(key) + ']')
const glass = moduleUrl(`import { h } from ${JSON.stringify(import.meta.resolve('vue'))};
export default { render() { return h('section', [...(this.$slots.actions?.() ?? []), ...(this.$slots.default?.() ?? [])]); } }`)

export { moduleUrl, componentUrl, mount, textOf, find, button, click, settle, bindings, glass }
