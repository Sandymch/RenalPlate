/** The storage words for the mode this build and tab are in (see storageCopy.js). */
import { dataMode, dataInBrowser, profileApi } from '../api/index.js'
import { STORAGE_COPY, storageMode } from './storageCopy.js'

export const currentStorageMode = storageMode({
    inDemo: dataMode === 'demo',
    dataInBrowser,
    cloudProfile: Boolean(profileApi),
    cloudVerified: import.meta.env.VITE_CLOUD_STORAGE_VERIFIED === 'true',
})
export const storageCopy = STORAGE_COPY[currentStorageMode]
