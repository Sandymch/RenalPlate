/**
 * Shared saved-foods state for Explore (D-135). One list per tab, read once and updated in
 * place, so the landing page and details agree. Errors are returned, never thrown at the UI.
 */
import { ref, computed } from 'vue'
import { storage, dataMode } from '../../api/index.js'
import { scopeKeys } from '../../prototype/dataScope.js'
import { loadSavedFoods, saveFood, removeSavedFood } from '../../prototype/savedFoods.js'

const key = scopeKeys(dataMode).savedFoods
const saved = ref(loadSavedFoods(storage, { key }))

export const savedEntries = computed(() => saved.value)
export const isSaved = (id) => saved.value.some((i) => i.itemId === id)

/** @returns {{ ok: boolean, message: string }} */
export function toggleSaved(id) {
    const removing = isSaved(id)
    try {
        saved.value = removing ? removeSavedFood(storage, id, { key }) : saveFood(storage, id, { key })
        return { ok: true, message: removing ? 'Removed from saved items' : 'Saved for later' }
    } catch {
        return { ok: false, message: 'This could not be changed in this browser. Private browsing or full storage can cause this.' }
    }
}
