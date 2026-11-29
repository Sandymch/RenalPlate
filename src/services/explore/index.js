/**
 * Explore Food content for this build (D-134). Published items come from reviewed content only:
 * the Food Registry conversion (none authorised yet, DH-REC-001 Phase REC-E). Labelled samples are added in the local prototype and the
 * demo, never in the signed-in app.
 */
import { dataInBrowser } from '../../api/index.js'
import { SAMPLE_ITEMS } from './sampleCatalog.js'
import { visibleItems } from './catalog.js'
import registry from './registryItems.json'

// reviewed content from the team's Food Registry (scripts/food_registry_to_explore.py writes only
// authorised candidates that pass every gate; D-142). The publication gate still checks each one.
export const PUBLISHED_ITEMS = Object.freeze(registry.items ?? [])
export const allowSampleItems = dataInBrowser
export const exploreItems = visibleItems([...PUBLISHED_ITEMS, ...(allowSampleItems ? SAMPLE_ITEMS : [])], { allowSamples: allowSampleItems })
export const findExploreItem = (id) => exploreItems.find((item) => item.id === id) ?? null
