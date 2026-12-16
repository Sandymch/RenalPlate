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

test('the approved Hub and six topic comics have published artwork (D-159)', () => {
    const folders = readdirSync(comics, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name)
    assert.deepEqual(folders.sort(), ['intro', 'topic-01', 'topic-02', 'topic-03', 'topic-04', 'topic-05', 'topic-06'])
    for (const folder of folders) {
        const comic = manifest(folder)
        assert.equal(isComicShown(comic, { preview: false }), true, folder)
        const images = folder === 'intro' ? comic.panels : [comic.image]
        assert.equal(images.length, folder === 'intro' ? 3 : 1)
        for (const image of images) {
            assert.ok(readFileSync(new URL(`${folder}/${image.file}`, comics)).length > 0)
            if (folder === 'intro') assert.equal(image.reviewStatus, 'approved')
        }
    }
})
