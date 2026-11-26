/**
 * Explore Food content for this build (D-134). Published items come from reviewed content only
 * (none yet, DH-REC-001 Phase REC-E). Labelled samples are added in the local prototype and the
 * demo, never in the signed-in app.
 */
import { dataInBrowser } from '../../api/index.js'
import { SAMPLE_ITEMS } from './sampleCatalog.js'
import { visibleItems } from './catalog.js'

export const PUBLISHED_ITEMS = Object.freeze([])
export const allowSampleItems = dataInBrowser
export const exploreItems = visibleItems([...PUBLISHED_ITEMS, ...(allowSampleItems ? SAMPLE_ITEMS : [])], { allowSamples: allowSampleItems })
export const findExploreItem = (id) => exploreItems.find((item) => item.id === id) ?? null
