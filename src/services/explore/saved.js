import { onScopeDispose } from 'vue'
import { storage, dataMode, exploreSavedApi } from '../../api/index.js'
import { scopeKeys } from '../../prototype/dataScope.js'
import { localSavedApi } from '../../prototype/savedFoods.js'
import { createSavedState } from './savedState.js'

const state = createSavedState(exploreSavedApi ?? localSavedApi(storage, scopeKeys(dataMode).savedFoods))
let users = 0

// Share a listener only while an Explore view is mounted.
export function useSaved() {
    if (++users === 1) state.start()
    onScopeDispose(() => {
        if (--users === 0) state.stop()
    })
    return state
}
