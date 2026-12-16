import { test } from 'node:test'
import assert from 'node:assert/strict'
import { STORAGE_COPY, storageMode, withExploreStorage, PHOTOS_NOT_AVAILABLE } from '../src/config/storageCopy.js'

const all = (mode) => JSON.stringify(STORAGE_COPY[mode]).toLowerCase()
const BANNED = ['secure', 'encrypted', 'fully synced', 'all your data is synced', 'hipaa', 'compliant', 'delete your account',
    'deletes your account', 'calculated from your photo', 'calculates nutrition', 'medically reviewed', 'test server']

test('mode: demo, browser, cloud only when verified', () => {
    assert.equal(storageMode({ inDemo: true, dataInBrowser: false, cloudVerified: true }), 'demo')
    assert.equal(storageMode({ inDemo: false, dataInBrowser: true, cloudVerified: true }), 'browser')
    assert.equal(storageMode({ inDemo: false, dataInBrowser: false, cloudVerified: false }), 'cloud-pending')
    assert.equal(storageMode({ inDemo: false, dataInBrowser: false, cloudVerified: true }), 'cloud')
})

test('approved wording (DH-SPEC-001 §12) and no overclaims in any mode', () => {
    assert.equal(storageMode({ dataInBrowser: true, cloudExplore: true }), 'cloud-pending')
    assert.equal(storageMode({ inDemo: true, cloudExplore: true }), 'demo')
    assert.equal(STORAGE_COPY.browser.summary, 'Your information is stored in this browser. It is not synchronised to an online account.')
    assert.equal(STORAGE_COPY.browser.deleteLabel, 'Delete my local data')
    assert.equal(STORAGE_COPY.cloud.deleteLabel, 'Clear local data')
    assert.match(STORAGE_COPY.cloud.deleteText, /does not delete your online account or cloud-stored records/)
    assert.equal(STORAGE_COPY.demo.label, 'Demo mode · Fictional sample data')
    assert.equal(STORAGE_COPY.demo.resetText, 'This restores the fictional sample data to its starting state.')
    for (const mode of Object.keys(STORAGE_COPY)) {
        for (const word of BANNED) assert.ok(!all(mode).includes(word), `${mode}: ${word}`)
    }
    // cloud modes still say which health details stay in this browser (§12.2)
    assert.ok(STORAGE_COPY.cloud.facts.some((f) => /only in this browser/.test(f.text)))
    assert.ok(STORAGE_COPY['cloud-pending'].facts.some((f) => /only in this browser/.test(f.text)))
    // nothing in pending mode claims cloud saving works
    assert.ok(!/is saved to|are saved to|saved with your account/i.test(all('cloud-pending')))
    assert.ok(!/demo/i.test(PHOTOS_NOT_AVAILABLE))
})

test('Welcome and Account describe the active Explore store independently of other cloud features', () => {
    for (const [mode, base] of Object.entries(STORAGE_COPY)) {
        for (const cloud of mode === 'demo' ? [false] : [false, true]) {
            const copy = withExploreStorage(base, cloud)
            const expected = cloud
                ? 'Foods you save in Explore are stored with your account and available across devices.'
                : 'Foods you save in Explore are stored only in this browser.'
            const lines = copy.facts.map((fact) => fact.text)
            assert.deepEqual(lines.filter((line) => line.includes('Explore')), [expected])
            if (mode !== 'demo') {
                assert.deepEqual(copy.beforeYouBegin.filter((line) => line.includes('Explore')), [expected])
            }
        }
    }
})

test('cloud profile copy distinguishes cloud answers from local mock data and clearance', () => {
    const mode = storageMode({ cloudProfile: true, dataInBrowser: true })
    assert.equal(mode, 'cloud-profile')
    assert.match(STORAGE_COPY[mode].summary, /Health Details are saved with your signed-in account/)
    assert.match(STORAGE_COPY[mode].summary, /food records and nutrition goals, stays in this browser/)
    assert.match(STORAGE_COPY[mode].deleteScope, /cloud Health Details and online account remain/)
    assert.equal(storageMode({ inDemo: true, cloudProfile: true, dataInBrowser: true }), 'demo')
    assert.equal(storageMode({ cloudProfile: true, dataInBrowser: false }), 'cloud-profile-http')
})
