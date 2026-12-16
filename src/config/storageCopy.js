/**
 * Where RenalPlate keeps information, said per mode (DH-SPEC-001 §12, Phase E; D-128).
 * One place for every storage statement, so Welcome, Account and Food Log never disagree.
 *
 *   browser        mock API: everything stays in this browser (§12.1)
 *   cloud          signed-in account, persistence confirmed by the teammate (§12.2)
 *   cloud-pending  signed-in account, persistence not confirmed yet: nothing claims cloud saving
 *   demo           fictional data, always local, never uploaded (§12.3)
 *
 * `cloud` is used only when VITE_CLOUD_STORAGE_VERIFIED is "true", set once the teammate has
 * confirmed which fields and photos are really stored (§12.2: "Only after the teammate confirms").
 * Never: automatic nutrition from photos, guaranteed security, complete sync, medical review,
 * account deletion when only local data goes, or regulatory compliance.
 */

// health answers still kept only in this browser (prototype/healthContext.js), until the profile contract
const LOCAL_ONLY = 'Some health details (weight measurement date, kidney transplant, recent health changes, diabetes, and pregnancy or breastfeeding) are still kept only in this browser.'

const storageCopyByMode = {
    browser: {
        beforeYouBegin: [
            'RenalPlate is currently a prototype. In this version, your information is stored in this browser on this device.',
            'Other people with access to this browser profile may be able to view saved information. Clearing browser data may remove it.',
        ],
        acknowledgement: 'I understand that this is a prototype, my information is stored in this browser, and nutrition references are not medical prescriptions.',
        summary: 'Your information is stored in this browser. It is not synchronised to an online account.',
        facts: [
            { icon: 'pi-desktop', title: 'Stored in this browser', text: 'Your RenalPlate information is saved in this browser on this device.' },
            { icon: 'pi-cloud', title: 'Not synchronised online', text: 'This local profile is not an online account. Clearing browser data or switching browsers may make the information unavailable.' },
            { icon: 'pi-users', title: 'Shared devices', text: 'Anyone who can access this browser profile may be able to view your saved information.' },
        ],
        photos: 'Small previews are kept in this browser so you can see them in your Food Log. The full photos are not saved.',
        deleteLabel: 'Delete my local data',
        deleteText: 'This removes RenalPlate data stored locally in this browser, within the scope shown in the confirmation.',
        deleteScope: '',
    },
    'cloud-profile': {
        beforeYouBegin: [
            'Health Details are saved in the cloud with your signed-in account.',
            'Food records, dietary needs and nutrition goals are kept in this browser.',
        ],
        acknowledgement: 'I understand where my information is stored and that nutrition references are not medical prescriptions.',
        summary: 'Health Details are saved with your signed-in account. Data that still uses the prototype, including food records and nutrition goals, stays in this browser.',
        facts: [
            { icon: 'pi-cloud', title: 'Health Details in the cloud', text: 'The answers you save in Health Details are associated with your signed-in account.' },
            { icon: 'pi-desktop', title: 'Other data in this browser', text: 'Food records, dietary needs and nutrition goals remain in this browser. Someone else using this browser profile may be able to see them.' },
        ],
        photos: 'Small previews are kept in this browser so you can see them in your Food Log. The full photos are not saved.',
        deleteLabel: 'Clear local data',
        deleteText: 'This clears applicable RenalPlate data stored in this browser. Cloud Health Details and your online account remain.',
        deleteScope: 'Your cloud Health Details and online account remain.',
    },
    cloud: {
        beforeYouBegin: [
            'RenalPlate uses your signed-in account to save supported health details and food records.',
            'Information you save may be stored in the connected cloud service. Photos may be stored separately as part of the food-photo workflow.',
            LOCAL_ONLY,
        ],
        acknowledgement: 'I understand that this is a prototype, my information is saved with my account as described above, and nutrition references are not medical prescriptions.',
        summary: 'Your saved account information is managed through RenalPlate’s connected storage services.',
        facts: [
            { icon: 'pi-cloud', title: 'Saved with your account', text: 'Your saved account information is managed through RenalPlate’s connected storage services.' },
            { icon: 'pi-desktop', title: 'Some details in this browser', text: LOCAL_ONLY },
        ],
        photos: 'The full photos are not saved. Small previews are kept so you can see them in your Food Log.',
        deleteLabel: 'Clear local data',
        deleteText: 'This clears applicable RenalPlate data stored in this browser. It does not delete your online account or cloud-stored records.',
        deleteScope: 'It does not delete your online account or cloud-stored records.',
    },
    'cloud-pending': {
        beforeYouBegin: [
            'RenalPlate is currently a prototype. You are signed in, but saving to your online account is still being connected in this version.',
            'Some information may not be saved to your account yet, and some is kept only in this browser.',
        ],
        acknowledgement: 'I understand that this is a prototype, online saving is still being connected, and nutrition references are not medical prescriptions.',
        summary: 'Saving to your online account is still being connected. Some information is kept only in this browser for now.',
        facts: [
            { icon: 'pi-cloud', title: 'Online saving in progress', text: 'Saving to your online account is still being connected in this version, so some information may not be saved there yet.' },
            { icon: 'pi-desktop', title: 'Some details in this browser', text: LOCAL_ONLY },
        ],
        photos: 'The full photos are not saved. How photo previews are kept for signed-in accounts is still being confirmed.',
        deleteLabel: 'Clear local data',
        deleteText: 'This clears applicable RenalPlate data stored in this browser. It does not delete your online account or cloud-stored records.',
        deleteScope: 'It does not delete your online account or cloud-stored records.',
    },
    demo: {
        label: 'Demo mode · Fictional sample data',
        explanation: 'You’re exploring fictional sample information. Changes made in this demo do not affect your personal account.',
        facts: [
            { icon: 'pi-desktop', title: 'Kept in this browser', text: 'The fictional demo data is kept in this browser, apart from any personal profile, and is never uploaded.' },
            { icon: 'pi-refresh', title: 'Fresh each time', text: 'Each Try the demo starts again from the original sample data.' },
        ],
        photos: 'Small previews are kept in this browser for the demo. The full photos are not saved.',
        resetLabel: 'Reset demo data',
        resetText: 'This restores the fictional sample data to its starting state.',
    },
}

export const STORAGE_COPY = Object.freeze({
    ...storageCopyByMode,
    'cloud-profile-http': {
        ...storageCopyByMode['cloud-profile'],
        beforeYouBegin: [
            'Health Details are saved in the cloud with your signed-in account.',
            'Other features use connected services where available.',
        ],
        summary: 'Health Details are saved with your signed-in account. Other features use connected services where available.',
        facts: [
            storageCopyByMode['cloud-profile'].facts[0],
        ],
        photos: storageCopyByMode['cloud-pending'].photos,
    },
})

// Explore has an independent storage setting, including in mixed API modes.
export function withExploreStorage(copy, cloud) {
    const text = cloud
        ? 'Foods you save in Explore are stored with your account and available across devices.'
        : 'Foods you save in Explore are stored only in this browser.'
    const fact = { icon: cloud ? 'pi-cloud' : 'pi-desktop', title: 'Saved foods in Explore', text }
    return {
        ...copy,
        ...(copy.beforeYouBegin && { beforeYouBegin: [...copy.beforeYouBegin, text] }),
        facts: [...copy.facts, fact],
    }
}

/** The mode whose words apply now. */
export function storageMode({ inDemo, dataInBrowser, cloudVerified, cloudProfile, cloudExplore }) {
    if (inDemo) return 'demo'
    if (cloudProfile && dataInBrowser) return 'cloud-profile'
    if (cloudProfile) return 'cloud-profile-http'
    if (dataInBrowser && !cloudExplore) return 'browser'
    return cloudVerified ? 'cloud' : 'cloud-pending'
}

/** Photos that were never stored, or whose previews are gone: true in every mode (no "in this demo"). */
export const PHOTOS_NOT_AVAILABLE = 'Photo previews are not available for this record.'
