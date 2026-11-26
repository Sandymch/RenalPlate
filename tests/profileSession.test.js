import assert from 'node:assert/strict'
import { test } from 'node:test'
import { buildProfileSectionPatch, draftFrom, answersFrom } from '../src/utils/healthDetails.js'
import { canSaveGoals, profileHealthContext, reviewProfileConflict, saveProfileSection, startProfileEdit, watchProfileUser } from '../src/utils/profileSession.js'

test('an old profile response is discarded after switching accounts or unmounting', async () => {
    let authListener
    let uid = 'user-a'
    let unsubscribeCalls = 0
    const applied = []
    let releaseOld
    const oldResponse = new Promise((resolve) => { releaseOld = resolve })
    let oldRequest
    const api = {
        subscribeToUser(listener) {
            authListener = listener
            return () => { unsubscribeCalls++ }
        },
        currentUid: () => uid,
    }
    let firstScope
    let activeScope
    const stop = watchProfileUser(api, (scope) => {
        activeScope = scope
        if (!firstScope) {
            firstScope = scope
            oldRequest = oldResponse.then((profile) => {
                if (scope.isCurrent()) applied.push(profile)
            })
        }
    })

    authListener(uid)
    uid = 'user-b'
    assert.equal(firstScope.isCurrent(), false)
    authListener(uid)
    uid = 'user-a'
    authListener(uid)
    releaseOld('old profile for user-a')
    await oldRequest
    assert.deepEqual(applied, [])
    assert.equal(activeScope.isCurrent(), true)
    stop()
    assert.equal(activeScope.isCurrent(), false)
    assert.equal(unsubscribeCalls, 1)
})

test('reviewing a conflict keeps edited answers and uses the latest untouched answers', () => {
    const initial = { data: { age: 35, weightKg: 60 }, meta: { uid: 'user-a', profileVersion: 1 } }
    const original = draftFrom('measurements', answersFrom(initial.data, initial.data))
    const edit = startProfileEdit(initial, 'measurements', original)
    const draft = { ...original, weightKg: '61' }
    const latest = { data: { age: 36, weightKg: 65 }, meta: { uid: 'user-a', profileVersion: 2 } }
    const reviewed = reviewProfileConflict(edit, draft, latest)
    assert.equal(edit.profileVersion, 1)
    assert.equal(draft.weightKg, '61')
    assert.equal(reviewed.draft.age, '36')
    assert.equal(reviewed.draft.weightKg, '61')
    assert.equal(reviewed.edit.original.weightKg, '65')
    assert.equal(reviewed.edit.profileVersion, 2)
    assert.deepEqual(reviewed.concurrentAnswers, { weightKg: 65 })
})

test('cloud health ignores local context and keeps canonical CKD answers', () => {
    const cloud = { ckdStage: 'unknown', transplant: 'yes' }
    const readLocal = () => assert.fail('must not read local health context')
    assert.deepEqual(answersFrom(cloud, profileHealthContext({}, cloud, readLocal)), answersFrom(cloud, cloud))
    assert.deepEqual(buildProfileSectionPatch('kidney', answersFrom(cloud, cloud)), {
        ckdStage: 'unknown', dialysis: null, dialysisType: null, transplant: 'yes',
    })
    assert.equal(buildProfileSectionPatch('recent', {}).previousWeightUnknown, false)
})

test('cloud section saving uses the original UID and version and only the cloud patch method', async () => {
    const edit = startProfileEdit({ meta: { uid: 'user-a', profileVersion: 4 } }, 'kidney', {})
    const stored = { meta: { uid: 'user-a', profileVersion: 5 } }
    const profileApi = {
        getProfile: () => assert.fail('saving must use the edit version'),
        putProfile: () => assert.fail('saving must not use the legacy API'),
        patchProfile(patch, expected) {
            assert.deepEqual(expected, { expectedUid: 'user-a', expectedVersion: 4 })
            assert.deepEqual(patch, { ckdStage: 'unknown', dialysis: null, dialysisType: null, transplant: null })
            return stored
        },
    }
    assert.equal(await saveProfileSection(profileApi, edit, { ckdStage: 'unknown' }), stored)
})

test('cloud profile disables saving goals while mock and demo retain the existing flow', () => {
    assert.equal(canSaveGoals({}), false)
    assert.equal(canSaveGoals(null), true)
})
