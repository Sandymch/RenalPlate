import { answersFrom, buildProfileSectionPatch, draftFrom } from './healthDetails.js'

export function profileHealthContext(profileApi, profile, loadLocalContext) {
    return profileApi ? (profile ?? {}) : loadLocalContext()
}

export const canSaveGoals = (profileApi) => !profileApi

export function startProfileEdit(profileState, section, draft) {
    const { uid, profileVersion } = profileState.meta
    return { uid, profileVersion, original: { ...draft }, section }
}

export function saveProfileSection(profileApi, edit, values) {
    return profileApi.patchProfile(buildProfileSectionPatch(edit.section, values), {
        expectedUid: edit.uid,
        expectedVersion: edit.profileVersion,
    })
}

export function reviewProfileConflict(edit, draft, latest) {
    const saved = latest.data
    const currentDraft = draftFrom(edit.section, answersFrom(saved, saved))
    const revisedDraft = { ...currentDraft }
    const concurrentAnswers = {}
    for (const key of Object.keys(currentDraft)) {
        if (draft[key] === edit.original[key]) continue
        revisedDraft[key] = draft[key]
        if (currentDraft[key] !== edit.original[key] && currentDraft[key] !== draft[key]) {
            concurrentAnswers[key] = saved[key] ?? null
        }
    }
    return { draft: revisedDraft, edit: startProfileEdit(latest, edit.section, currentDraft), concurrentAnswers }
}

// Each mounted view owns its subscription. A return to the same UID starts a new scope.
export function watchProfileUser(api, onChange) {
    let scope
    let disposed = false
    const unsubscribe = api.subscribeToUser((uid) => {
        if (disposed || scope?.uid === uid) return
        const next = { uid }
        next.isCurrent = () => !disposed && scope === next && api.currentUid() === uid
        scope = next
        onChange(next)
    })
    return () => {
        disposed = true
        unsubscribe()
    }
}
