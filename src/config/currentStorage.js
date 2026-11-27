/** The storage words for the mode this build and tab are in (see storageCopy.js). */
import { dataMode, dataInBrowser, profileApi, goalApi, foodRecordApi } from '../api/index.js'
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
const goalsCopy = goalApi ? {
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

const foodCloud = 'Food records are saved with your signed-in account. They contain the values you confirmed.'
const cloudDetails = goalApi
    ? 'Health Details, goal sources, and confirmed goal history are also saved with your account.'
    : profileApi ? 'Health Details are also saved with your account.' : ''
const remainingData = dataInBrowser
    ? `Dietary needs, saved Explore foods${goalApi ? '' : ', and prototype nutrition goals'} stay in this browser.`
    : 'Other features use their existing storage. Saved Explore foods remain in this browser.'
const deletion = 'Clearing browser data leaves your cloud food records and online account in place.'
export const storageCopy = foodRecordApi ? {
    ...goalsCopy,
    beforeYouBegin: [foodCloud, cloudDetails, remainingData].filter(Boolean),
    acknowledgement: 'I understand where my information is stored and that nutrition references are not medical prescriptions.',
    summary: [foodCloud, cloudDetails, remainingData].filter(Boolean).join(' '),
    facts: [
        { icon: 'pi-cloud', title: 'Saved with your account', text: [foodCloud, cloudDetails].filter(Boolean).join(' ') },
        { icon: 'pi-desktop', title: 'Other storage', text: remainingData },
    ],
    photos: 'Photos are available while you prepare this entry. Photos and their references are discarded when you save.',
    deleteLabel: 'Clear local data',
    deleteText: 'This clears applicable browser data. All cloud records and your online account remain.',
    deleteScope: deletion,
} : goalsCopy
