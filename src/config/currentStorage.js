/** The storage words for the mode this build and tab are in (see storageCopy.js). */
import { dataMode, dataInBrowser, profileApi, goalApi, foodRecordApi, dietaryNeedsApi, exploreSavedApi } from '../api/index.js'
import { STORAGE_COPY, storageMode, withExploreStorage } from './storageCopy.js'

export const currentStorageMode = storageMode({
    inDemo: dataMode === 'demo',
    dataInBrowser,
    cloudProfile: Boolean(profileApi),
    cloudExplore: Boolean(exploreSavedApi),
    cloudVerified: import.meta.env.VITE_CLOUD_STORAGE_VERIFIED === 'true',
})
const baseCopy = STORAGE_COPY[currentStorageMode]
const goalCloud = 'Health Details, goal sources, and confirmed goal history are saved with your signed-in account.'
const otherStorage = dataInBrowser
    ? 'Food records and dietary needs stay in this browser.'
    : 'Food records and dietary needs use their existing services where available.'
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
    ? `Dietary needs${goalApi ? '' : ' and prototype nutrition goals'} stay in this browser.`
    : 'Other features use their existing storage.'
const deletion = 'Clearing browser data leaves your cloud food records and online account in place.'
const existingCopy = foodRecordApi ? {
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


const dietaryCloud = 'Dietary needs you save in this mode are stored with your signed-in account.'
const localDietary = 'Older dietary needs saved in this browser stay local and are not copied to your account.'
const signedInStorage = [
    profileApi ? 'Health Details' : null,
    goalApi ? 'goal sources and confirmed goal history' : null,
    foodRecordApi ? 'food records' : null,
].filter(Boolean)
const browserStorage = [
    dataInBrowser && !profileApi ? 'health details' : null,
    dataInBrowser && !goalApi ? 'prototype nutrition goals and goal history' : null,
    !foodRecordApi ? 'food records' : null,
].filter(Boolean)
const accountInfo = [
    dietaryCloud,
    signedInStorage.length ? `Also saved with your account: ${signedInStorage.join(', ')}.` : '',
].filter(Boolean).join(' ')
const browserInfo = browserStorage.length
    ? `Saved in this browser: ${browserStorage.join(', ')}. ${localDietary}`
    : localDietary
const deletionScope = 'Your cloud dietary needs, any other cloud records, and your online account remain.'

const configuredCopy = dietaryNeedsApi ? {
    ...existingCopy,
    beforeYouBegin: [accountInfo, browserInfo],
    acknowledgement: 'I understand where my information is stored and that nutrition references are not medical prescriptions.',
    summary: accountInfo,
    facts: [{ icon: 'pi-desktop', title: 'In this browser', text: browserInfo }],
    deleteLabel: 'Clear local data',
    deleteText: `This clears applicable RenalPlate data in this browser. ${deletionScope}`,
    deleteScope: deletionScope,
} : existingCopy

export const storageCopy = withExploreStorage(configuredCopy, Boolean(exploreSavedApi))
