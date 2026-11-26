/** The storage words for the mode this build and tab are in (see storageCopy.js). */
import { dataMode, dataInBrowser, profileApi, goalApi } from '../api/index.js'
import { STORAGE_COPY, storageMode } from './storageCopy.js'

export const currentStorageMode = storageMode({
    inDemo: dataMode === 'demo',
    dataInBrowser,
    cloudProfile: Boolean(profileApi),
    cloudVerified: import.meta.env.VITE_CLOUD_STORAGE_VERIFIED === 'true',
})
const baseCopy = STORAGE_COPY[currentStorageMode]
const goalCloud = 'Health Details, goal sources, and confirmed goal history are saved with your signed-in account.'
const otherStorage = dataInBrowser
    ? 'Food records, dietary needs, and foods saved in Explore stay in this browser.'
    : 'Food records and dietary needs use their existing services where available. Explore saves stay in this browser.'
export const storageCopy = goalApi ? {
    ...baseCopy,
    beforeYouBegin: [goalCloud, otherStorage],
    summary: `${goalCloud} ${otherStorage}`,
    facts: [
        { icon: 'pi-cloud', title: 'Saved with your account', text: goalCloud },
        { icon: 'pi-desktop', title: 'Other storage', text: otherStorage },
    ],
    deleteScope: 'Your cloud Health Details, nutrition goals, and online account remain.',
    deleteText: 'This clears applicable browser data. Your cloud Health Details, nutrition goals, and online account remain.',
} : baseCopy
