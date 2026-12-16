import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, readdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import learnContentGate, { articleStatus, articleStub } from '../vite-plugins/learnContentGate.js'
import { readArticle } from '../src/services/learn/catalog.js'

const root = fileURLToPath(new URL('..', import.meta.url)).replace(/\/$/, '')
const normal = learnContentGate({ preview: false })
const preview = learnContentGate({ preview: true })
const article = (name) => `${root}/src/content/learn/articles/${name}.md?raw`

test('normal build: an unpublished article ships as an empty draft stub, none of its text (D-160)', () => {
    for (const f of readdirSync(`${root}/src/content/learn/articles`)) {
        const name = f.replace(/\.md$/, '')
        const source = readFileSync(`${root}/src/content/learn/articles/${f}`, 'utf8')
        const out = normal.load(article(name))
        if (articleStatus(source) === 'published') {
            assert.equal(out, null, name)
            continue
        }
        assert.equal(out, `export default ${JSON.stringify(articleStub(name))}`)
        // the stub is a hidden draft with the same id, and nothing else
        const a = readArticle(articleStub(name), name)
        assert.equal(a.id, name)
        assert.equal(a.status, 'draft')
        assert.equal(a.blocks.length, 0)
    }
})

test('a published article and every preview build ship the file as it is (D-160)', () => {
    const dir = mkdtempSync(join(tmpdir(), 'gate-'))
    mkdirSync(join(dir, 'src/content/learn/articles'), { recursive: true })
    writeFileSync(join(dir, 'src/content/learn/articles/done.md'), '---\nid: done\nstatus: published\n---\n## Quick answer\n\nText.\n')
    assert.equal(normal.load(`${dir}/src/content/learn/articles/done.md?raw`), null)
    assert.equal(preview.load(article('protein-food-serving')), null)
    // a file that can't be read as an article is not shipped either
    assert.equal(articleStatus('no front matter'), null)
})

test('normal build: an unapproved comic ships only its id and status, and no pictures (D-160)', () => {
    const hub = JSON.parse(normal.load(`${root}/src/assets/learning/comics/intro/manifest.json`))
    assert.deepEqual(hub, { comicId: 'COMIC-HUB-001', reviewStatus: 'pending' })
    for (const folder of readdirSync(`${root}/src/assets/learning/comics`, { withFileTypes: true }).filter((d) => d.isDirectory())) {
        for (const f of readdirSync(join(`${root}/src/assets/learning/comics`, folder.name))) {
            const out = normal.load(`${root}/src/assets/learning/comics/${folder.name}/${f}`)
            if (f === 'manifest.json') assert.deepEqual(Object.keys(JSON.parse(out)).sort().filter((k) => !['comicId', 'topicId', 'reviewStatus'].includes(k)), [])
            else if (/\.(png|jpe?g|webp|svg)$/.test(f)) assert.equal(out, 'export default ""', `${folder.name}/${f}`)
        }
        assert.equal(preview.load(`${root}/src/assets/learning/comics/${folder.name}/manifest.json`), null)
    }
    // once approved, the comic ships whole
    const dir = mkdtempSync(join(tmpdir(), 'gate-'))
    const c = join(dir, 'src/assets/learning/comics/topic-09')
    mkdirSync(c, { recursive: true })
    writeFileSync(join(c, 'manifest.json'), JSON.stringify({ comicId: 'X', reviewStatus: 'approved' }))
    assert.equal(normal.load(`${c}/manifest.json`), null)
    assert.equal(normal.load(`${c}/panel.png`), null)
    // anything else is not this plugin's business
    assert.equal(normal.load(`${root}/src/views/LearningView.vue`), null)
})
