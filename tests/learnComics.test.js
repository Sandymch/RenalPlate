import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { isComicShown } from '../src/content/learn/comicGate.js'

const comics = new URL('../src/assets/learning/comics/', import.meta.url)
const manifest = (folder) => JSON.parse(readFileSync(new URL(`${folder}/manifest.json`, comics), 'utf8'))

test('a comic shows in a normal build only when approved; preview builds show drafts (D-159)', () => {
    assert.equal(isComicShown({ reviewStatus: 'approved' }, { preview: false }), true)
    for (const s of ['pending', 'pending_clinical_review', 'draft', undefined]) {
        assert.equal(isComicShown({ reviewStatus: s }, { preview: false }), false, String(s))
        assert.equal(isComicShown({ reviewStatus: s }, { preview: true }), true, String(s))
    }
    assert.equal(isComicShown(null, { preview: false }), false)
})

test('no comic is approved yet, so a normal build shows none of them, Hub included (D-159)', () => {
    const folders = readdirSync(comics, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name)
    assert.ok(folders.includes('intro'))
    for (const f of folders) assert.equal(isComicShown(manifest(f), { preview: false }), false, f)
    // the Hub comic's own record still says rights and approval are open
    const hub = manifest('intro')
    assert.equal(hub.reviewStatus, 'pending')
    assert.ok(hub.panels.every((p) => /to confirm/.test(p.rights)))
})
