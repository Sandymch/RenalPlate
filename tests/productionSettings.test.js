import test from 'node:test'
import process from 'node:process'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { parseSettings, productionSettings } from '../vite-plugins/productionSettings.js'
import config from '../vite.config.js'

const source = readFileSync(new URL('../.env.production', import.meta.url), 'utf8')

test('production requires every public setting and rejects unsafe entries', () => {
  const settings = parseSettings(source)
  for (const key of Object.keys(settings)) {
    assert.throws(() => parseSettings(source.replace(`${key}=${settings[key]}`, '')), new RegExp(key))
  }
  for (const extra of ['PRIVATE_KEY=test', 'VITE_SECRET=test', 'VITE_AUTH_MODE=off']) {
    assert.throws(() => parseSettings(source + '\n' + extra))
  }
  for (const key of ['VITE_AUTH_MODE', 'VITE_FIREBASE_PROJECT_ID', 'VITE_LEARN_PREVIEW', 'VITE_FIREBASE_EMULATORS']) {
    assert.throws(() => parseSettings(source.replace(`${key}=${settings[key]}`, `${key}=invalid`)), new RegExp(key))
  }
})

test('production uses only reviewed settings even with conflicting platform values', () => {
  const settings = productionSettings()
  const previous = process.env
  try {
    process.env = { ...previous, VITE_UNRELATED: 'ignored' }
    for (const key of Object.keys(settings)) process.env[key] = 'invalid'
    const { define, envDir, envPrefix } = config({ command: 'build', mode: 'production' })
    assert.equal(envDir, false)
    assert.deepEqual(envPrefix, [])
    for (const [key, value] of Object.entries(settings)) {
      assert.equal(define[`import.meta.env.${key}`], JSON.stringify(value))
    }
    assert.equal(define['import.meta.env.VITE_UNRELATED'], undefined)
  } finally {
    process.env = previous
  }
})

test('static builders can omit the env file but cannot supply divergent settings', () => {
  const read = (url) => {
    if (url.pathname.endsWith('.txt')) return source
    throw Object.assign(new Error('missing'), { code: 'ENOENT' })
  }
  assert.deepEqual(productionSettings(read), productionSettings())
  assert.throws(() => productionSettings(url => url.pathname.endsWith('.txt')
    ? source : source.replace('VITE_RECOGNITION_TIMEOUT_MS=', 'VITE_RECOGNITION_TIMEOUT_MS=1\n#')), /disagree/)
  assert.throws(() => productionSettings(() => ''), /Missing or invalid/)
})
