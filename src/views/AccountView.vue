<script setup>
/**
 * Account overview (DH-ACC-002 Q4; ACC-P1–P3; Getting Started entry from Phase C): Personal profile, Your nutrition information,
 * Help & About, Data & Privacy, and Data management kept apart at the bottom.
 * Only working settings are shown (ACC-P2), so App Preferences stays hidden for now.
 *
 * Exit profile deletes nothing and locks nothing (ACC-D3). Delete my local data removes the verified
 * RenalPlate keys of the local profile only (ACC-D8). In demo mode the page shows the fictional
 * persona with Exit demo and Reset demo data; personal deletion is not offered there.
 */
import { computed, nextTick, ref, watch } from 'vue'
import ScreenLayout from '../components/ScreenLayout/ScreenLayout.vue'
import GlassCard from '../components/ui/GlassCard.vue'
import ConfirmDialog from '../components/ui/ConfirmDialog.vue'
import { storage, dataMode, auth, dietaryNeedsApi } from '../api/index.js'
import { clearAccountSession } from '../auth/session.js'
import { deletePersonalData } from '../prototype/dataScope.js'
import { loadLocalProfile, exitLocalProfile, renameLocalProfile, DISPLAY_NAME_MAX, validateDisplayName } from '../prototype/localProfile.js'
import { exitDemo, buildDemoData, DEMO_PERSONA } from '../prototype/demoPersona.js'
import { formatDate } from '../utils/format.js'
import { storageCopy, currentStorageMode } from '../config/currentStorage.js'
import { localToday } from '../utils/dates.js'

const inDemo = dataMode === 'demo'
const accountsOn = !inDemo && auth.available
const account = computed(() => accountsOn ? auth.account.value : null)
const profile = ref(inDemo || accountsOn ? null : loadLocalProfile(storage))
const displayName = computed(() => inDemo ? DEMO_PERSONA.displayName : accountsOn
    ? account.value?.displayName : profile.value?.displayName)
const initial = computed(() => displayName.value?.trim().charAt(0).toUpperCase() ?? '')
const since = computed(() => (profile.value?.createdAt ? formatDate(localToday(new Date(profile.value.createdAt))) : null))
const error = ref('')

// ---- edit display name ----
const editing = ref(false)
const nameDraft = ref('')
const nameError = ref('')
const nameFeedback = ref('')
const editButton = ref(null)
const savingName = ref(false)
let editUid
let editRevision = 0

watch(() => account.value?.uid, () => {
    editing.value = false
    savingName.value = false
    editUid = null
    editRevision++
    nameDraft.value = ''
    nameError.value = ''
    nameFeedback.value = ''
}, { flush: 'sync' })

async function startEdit() {
    editUid = account.value?.uid
    editRevision++
    nameDraft.value = displayName.value ?? ''
    nameError.value = ''
    nameFeedback.value = ''
    editing.value = true
    await nextTick()
    document.getElementById('account-name')?.focus()
}

async function closeEdit() {
    if (savingName.value) return
    editing.value = false
    nameError.value = ''
    await nextTick()
    editButton.value?.focus()
}

async function saveName() {
    if (savingName.value) return
    if (accountsOn) {
        const uid = editUid
        const revision = editRevision
        if (!auth.isCurrentAccount(uid)) return
        const { value, error } = validateDisplayName(nameDraft.value)
        if (error) {
            nameError.value = error
            document.getElementById('account-name')?.focus()
            return
        }
        savingName.value = true
        nameError.value = ''
        try {
            await auth.setDisplayName(value, uid)
        } catch (e) {
            if (editRevision === revision && e.code !== 'ACCOUNT_CHANGED') {
                nameError.value = 'Your display name could not be saved. Please try again.'
            }
            return
        } finally {
            if (editRevision === revision) savingName.value = false
        }
        if (editRevision !== revision || !auth.isCurrentAccount(uid)) return
        nameFeedback.value = 'Display name saved.'
        await closeEdit()
        return
    }
    try {
        const result = renameLocalProfile(storage, nameDraft.value)
        if (result.error) {
            nameError.value = result.error
            document.getElementById('account-name')?.focus()
            return
        }
        profile.value = result.profile
    } catch {
        nameError.value = 'Your name could not be saved in this browser.'
        return
    }
    nameFeedback.value = 'Display name saved.'
    closeEdit()
}

// ---- data management ----
function exitProfile() {
    exitLocalProfile(storage)
    window.location.assign('/welcome') // full reload: nothing from this profile stays on screen
}

const loggingOut = ref(false)
async function logOut() {
    error.value = ''
    loggingOut.value = true
    try {
        await auth.logout()
    } catch {
        loggingOut.value = false
        error.value = 'You could not be logged out. Please try again.'
        return
    }
    clearAccountSession(storage)
    window.location.assign('/welcome')
}

function leaveDemo() {
    exitDemo(storage)
    window.location.assign('/welcome')
}

const confirmDelete = ref(null)
// DH-SPEC-001 §12: local deletion never claims to delete an online account or cloud records
const deleteMessage = [
    'This will permanently remove the RenalPlate information stored for your local profile in this browser, including your food records, health details, dietary needs, nutrition goals, goal history and saved foods.',
    'Older RenalPlate data in this browser is removed too. Demo data and other websites are not affected.',
    inDemo ? '' : storageCopy.deleteScope,
    'This cannot be undone.',
].filter(Boolean).join(' ')
const deleteTitle = currentStorageMode === 'browser' && !dietaryNeedsApi ? 'Delete your local RenalPlate data?' : 'Clear local RenalPlate data?'

async function deleteData() {
    error.value = ''
    if (!(await confirmDelete.value.ask())) return
    let failed
    try {
        if (account.value) await auth.logout().catch(() => null) // end the server session too, if it answers
        failed = deletePersonalData(storage).failed
    } catch {
        failed = ['all']
    }
    if (failed.length) {
        error.value = 'Some of your RenalPlate information could not be deleted. Try again, or clear this site’s data in your browser settings.'
        return
    }
    window.location.assign('/welcome')
}

const confirmReset = ref(null)
const resetting = ref(false)

async function resetDemo() {
    error.value = ''
    if (!(await confirmReset.value.ask())) return
    resetting.value = true
    try {
        await buildDemoData({ storage })
        window.location.reload() // every screen reads the fresh sample data
    } catch {
        resetting.value = false
        error.value = 'The demo data could not be reset. Try again.'
    }
}

const shortcuts = [
    { key: 'health', icon: 'pi-user', title: 'Health Details', text: 'Measurements, kidney care and other health information.' },
    { key: 'dietary', icon: 'pi-heart', title: 'Dietary Needs', text: 'Food allergies, foods to avoid and dietary restrictions.' },
]

// one statement per mode (DH-SPEC-001 §12, config/storageCopy.js)
const storageFacts = storageCopy.facts
const storageSummary = inDemo ? storageCopy.explanation : storageCopy.summary
</script>

<template>
    <ScreenLayout>
        <header class="page-head">
            <p class="eyebrow">Your RenalPlate</p>
            <h1>Account</h1>
        </header>

        <p v-if="error" class="info-bar info-bar--error page-error" role="alert">
            <i class="pi pi-exclamation-circle" aria-hidden="true"></i>
            <span>{{ error }}</span>
        </p>

        <div class="account-grid">
            <!-- Personal profile -->
            <GlassCard icon="pi-user" title="Personal profile">
                <div class="profile">
                    <span class="avatar" :class="{ 'avatar--empty': !initial }" aria-hidden="true">
                        <template v-if="initial">{{ initial }}</template>
                        <i v-else class="pi pi-user"></i>
                    </span>
                    <div class="profile__text">
                        <p v-if="displayName" class="profile__name">{{ displayName }}</p>
                        <p v-else class="profile__name profile__name--missing">Display name not available</p>
                        <p class="profile__meta">
                            <template v-if="inDemo"><span class="tag tag--demo">Sample</span> Fictional demo profile</template>
                            <template v-else-if="account">{{ account.email }} · RenalPlate account</template>
                            <template v-else-if="!accountsOn">Local profile on this device<template v-if="since"> · created {{ since }}</template></template>
                        </p>
                    </div>
                    <button v-if="!inDemo && (accountsOn ? account : profile) && !editing" ref="editButton" type="button" class="secondary profile__edit"
                        @click="startEdit">
                        <i class="pi pi-pencil" aria-hidden="true"></i>
                        Edit display name
                    </button>
                </div>

                <form v-if="editing" class="name-form" novalidate @submit.prevent="saveName" @keydown.esc.prevent="closeEdit">
                    <div class="field">
                        <label class="field-label" for="account-name">Display name</label>
                        <input id="account-name" v-model="nameDraft" type="text" autocomplete="nickname" :disabled="savingName"
                            :aria-invalid="nameError ? 'true' : undefined" aria-describedby="account-name-hint account-name-error"
                            @input="nameError = ''">
                        <p id="account-name-hint" class="field-hint">Up to {{ DISPLAY_NAME_MAX }} characters. {{ accountsOn ? 'Saved with your signed-in account.' : 'Shown only in this browser.' }}</p>
                        <p id="account-name-error" class="field-error" aria-live="polite">{{ nameError }}</p>
                    </div>
                    <div class="form-actions">
                        <button type="submit" class="primary" :disabled="savingName">Save</button>
                        <button type="button" class="secondary" :disabled="savingName" @click="closeEdit">Cancel</button>
                    </div>
                </form>
                <p v-if="!inDemo && !accountsOn && !profile" class="muted">This browser has no saved display name. You can add one when you create a local profile from Welcome.</p>
                <p class="section-feedback" role="status">{{ nameFeedback }}</p>
            </GlassCard>

            <!-- Your nutrition information -->
            <GlassCard icon="pi-bullseye" title="Your nutrition information" subtitle="Shortcuts to My Nutrition.">
                <ul class="rows">
                    <li v-for="s in shortcuts" :key="s.key">
                        <RouterLink class="row" :to="{ path: '/nutrition-goals', query: { tab: s.key } }">
                            <span class="row__icon" aria-hidden="true"><i :class="['pi', s.icon]"></i></span>
                            <span class="row__text">
                                <span class="row__title">{{ s.title }}</span>
                                <span class="row__desc">{{ s.text }}</span>
                            </span>
                            <i class="pi pi-chevron-right row__chevron" aria-hidden="true"></i>
                        </RouterLink>
                    </li>
                </ul>
            </GlassCard>

            <!-- Help & About -->
            <GlassCard icon="pi-info-circle" title="Help & About">
                <RouterLink class="row guide-row" to="/getting-started">
                    <span class="row__icon" aria-hidden="true"><i class="pi pi-compass"></i></span>
                    <span class="row__text">
                        <span class="row__title">Getting Started Guide</span>
                        <span class="row__desc">A short tour of RenalPlate. Your saved information stays as it is.</span>
                    </span>
                    <i class="pi pi-chevron-right row__chevron" aria-hidden="true"></i>
                </RouterLink>
                <div class="about">
                    <h3 class="about__title">About RenalPlate</h3>
                    <p>RenalPlate helps people living with chronic kidney disease track everyday food intake, understand their recorded protein and energy, and prepare for more informed conversations with their care team.</p>
                    <p class="muted">RenalPlate supports nutrition awareness and is not a replacement for personalised medical advice.</p>
                    <p>RenalPlate uses <a href="https://huggingface.co/Qwen/Qwen3-VL-4B-Instruct" target="_blank" rel="noopener noreferrer">Qwen3-VL-4B-Instruct</a> by Qwen for meal photo recognition under the <a href="https://www.apache.org/licenses/LICENSE-2.0" target="_blank" rel="noopener noreferrer">Apache License 2.0</a>.</p>
                </div>
            </GlassCard>

            <!-- Data & Privacy -->
            <GlassCard icon="pi-shield" title="Your data">
                <p class="facts__summary">{{ storageSummary }}</p>
                <ul class="facts">
                    <li v-for="f in storageFacts" :key="f.title" class="fact">
                        <span class="fact__icon" aria-hidden="true"><i :class="['pi', f.icon]"></i></span>
                        <span>
                            <span class="fact__title">{{ f.title }}</span>
                            <span class="fact__text">{{ f.text }}</span>
                        </span>
                    </li>
                </ul>
            </GlassCard>
        </div>

        <!-- Data management: kept apart from everyday settings -->
        <section class="manage glass" aria-labelledby="manage-title">
            <h2 id="manage-title" class="manage__title">Data management</h2>
            <div class="manage__rows">
                <template v-if="inDemo">
                    <div class="manage__row">
                        <div>
                            <p class="manage__label">Exit demo</p>
                            <p class="muted">Return to Welcome. Your own profile, if you have one, is not affected.</p>
                        </div>
                        <button type="button" class="secondary" @click="leaveDemo">
                            <i class="pi pi-sign-out" aria-hidden="true"></i>
                            Exit demo
                        </button>
                    </div>
                    <div class="manage__row">
                        <div>
                            <p class="manage__label">{{ storageCopy.resetLabel }}</p>
                            <p class="muted">{{ storageCopy.resetText }}</p>
                        </div>
                        <button type="button" class="secondary" :disabled="resetting" @click="resetDemo">
                            <i class="pi pi-refresh" aria-hidden="true"></i>
                            {{ resetting ? 'Resetting…' : 'Reset demo data' }}
                        </button>
                    </div>
                </template>
                <template v-else>
                    <div v-if="account" class="manage__row">
                        <div>
                            <p class="manage__label">Log out</p>
                            <p class="muted">Sign out of your RenalPlate account in this browser.</p>
                        </div>
                        <button type="button" class="secondary" :disabled="loggingOut" @click="logOut">
                            <i class="pi pi-sign-out" aria-hidden="true"></i>
                            {{ loggingOut ? 'Logging out…' : 'Log out' }}
                        </button>
                    </div>
                    <div v-else-if="!accountsOn" class="manage__row">
                        <div>
                            <p class="manage__label">Exit profile</p>
                            <p class="muted">Return to Welcome without deleting your saved information. Anyone using this browser can still continue this profile.</p>
                        </div>
                        <button type="button" class="secondary" @click="exitProfile">
                            <i class="pi pi-sign-out" aria-hidden="true"></i>
                            Exit profile
                        </button>
                    </div>
                    <div class="manage__row manage__row--danger">
                        <div>
                            <p class="manage__label">{{ storageCopy.deleteLabel }}</p>
                            <p class="muted">{{ storageCopy.deleteText }} You then start again from Welcome.</p>
                        </div>
                        <button type="button" class="danger" @click="deleteData">
                            <i class="pi pi-trash" aria-hidden="true"></i>
                            {{ storageCopy.deleteLabel }}
                        </button>
                    </div>
                </template>
            </div>
        </section>

        <ConfirmDialog v-if="!inDemo" ref="confirmDelete" :title="deleteTitle" :message="deleteMessage"
            confirm-label="Delete local data" cancel-label="Cancel" />
        <ConfirmDialog v-else ref="confirmReset" title="Reset demo data?"
            message="This will restore the fictional demo information to its starting state. Your personal profile data will not be affected."
            confirm-label="Reset demo" cancel-label="Cancel" />
    </ScreenLayout>
</template>

<style scoped>
.page-head {
    margin-bottom: 1.25rem;
}

.page-head h1 {
    margin: 0;
}

.eyebrow {
    margin: 0 0 0.25rem;
    color: var(--rp-muted);
    font-size: 0.8125rem;
    font-weight: 650;
    letter-spacing: 0.08em;
    text-transform: uppercase;
}

.page-error {
    margin-bottom: 1rem;
}

.account-grid {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 1.25rem;
}

.muted {
    margin: 0;
    color: var(--rp-muted);
    font-size: 0.875rem;
}

/* profile */
.profile {
    display: grid;
    grid-template-columns: auto minmax(0, 1fr) auto;
    gap: 1rem;
    align-items: center;
}

.avatar {
    display: grid;
    place-items: center;
    width: 3.5rem;
    height: 3.5rem;
    border-radius: 50%;
    color: var(--rp-white);
    background: linear-gradient(135deg, #9a86cf, var(--rp-lavender-strong));
    font-family: var(--font-display);
    font-size: 1.5rem;
    font-weight: 750;
}

.avatar--empty {
    color: var(--rp-lavender-strong);
    background: var(--rp-lavender-soft);
    font-size: 1.25rem;
}

.profile__name {
    margin: 0;
    overflow-wrap: anywhere;
    color: var(--rp-ink);
    font-family: var(--font-display);
    font-size: 1.375rem;
    font-weight: 700;
    line-height: 1.2;
}

.profile__name--missing {
    color: var(--rp-muted);
    font-size: 1.0625rem;
    font-weight: 600;
}

.profile__meta {
    margin: 0.25rem 0 0;
    color: var(--rp-muted);
    font-size: 0.875rem;
}

.name-form {
    display: grid;
    gap: 0.75rem;
    margin-top: 1rem;
    padding-top: 1rem;
    border-top: 1px solid var(--rp-border);
}

.name-form input {
    width: 100%;
    min-height: 46px;
    padding: 0.625rem 0.875rem;
    border: 1px solid var(--rp-field-border);
    border-radius: 12px;
    color: var(--rp-ink);
    background-color: var(--glass-field-bg);
    font-size: 1rem;
}

.name-form input[aria-invalid="true"] {
    border-color: var(--avoid-ink);
}

.field-error:empty {
    display: none;
}

/* navigation rows */
.rows,
.facts__summary {
    margin: 0 0 0.75rem;
    color: var(--rp-text);
}

.facts {
    display: grid;
    gap: 0.5rem;
    margin: 0;
    padding: 0;
    list-style: none;
}

.row {
    display: grid;
    grid-template-columns: auto minmax(0, 1fr) auto;
    gap: 0.875rem;
    align-items: center;
    min-height: 56px;
    padding: 0.75rem 0.875rem;
    border: 1px solid rgb(255 255 255 / 85%);
    border-radius: 16px;
    color: inherit;
    background: rgb(255 255 255 / 55%);
    text-decoration: none;
}

.row:hover {
    background: rgb(255 255 255 / 85%);
}

.row__icon,
.fact__icon {
    display: grid;
    place-items: center;
    width: 2.25rem;
    height: 2.25rem;
    border-radius: 12px;
    color: var(--rp-lavender-strong);
    background: var(--rp-lavender-soft);
}

.row__text {
    display: grid;
}

.row__title,
.fact__title {
    display: block;
    color: var(--rp-ink);
    font-weight: 650;
}

.row__desc,
.fact__text {
    display: block;
    color: var(--rp-muted);
    font-size: 0.875rem;
}

.row__chevron {
    color: var(--rp-lavender-strong);
}

/* about */
.guide-row {
    margin-bottom: 1rem;
}

.about {
    display: grid;
    gap: 0.5rem;
}

.about p {
    margin: 0;
}

.about__title {
    margin: 0;
    font-size: 1rem;
}

/* data facts */
.fact {
    display: grid;
    grid-template-columns: auto minmax(0, 1fr);
    gap: 0.75rem;
    align-items: start;
}

.fact__icon {
    width: 2rem;
    height: 2rem;
    border-radius: 10px;
    font-size: 0.875rem;
}

/* data management */
.manage {
    margin-top: 2rem;
    padding: 1.25rem clamp(1rem, 2.5vw, 1.5rem);
    border-radius: var(--glass-radius);
}

.manage__title {
    margin: 0 0 0.75rem;
    font-size: 1.125rem;
}

.manage__rows {
    display: grid;
}

.manage__row {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    gap: 1rem;
    align-items: center;
    padding: 0.875rem 0;
}

.manage__row + .manage__row {
    border-top: 1px solid var(--rp-border);
}

.manage__row--danger {
    margin-top: 0.5rem;
    padding: 0.875rem 1rem;
    border: 1px solid rgb(142 35 53 / 25%);
    border-radius: 16px;
    background: rgb(255 224 227 / 35%);
}

.manage__row + .manage__row--danger {
    border-top: 1px solid rgb(142 35 53 / 25%);
}

.manage__label {
    margin: 0 0 0.125rem;
    color: var(--rp-ink);
    font-weight: 650;
}

.manage__row button {
    white-space: nowrap;
}

.danger {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 0.5rem;
    min-height: 44px;
    padding: 0.625rem 1.125rem;
    border: 1px solid var(--avoid-ink);
    border-radius: 14px;
    color: var(--avoid-ink);
    background: var(--rp-white);
    font-weight: 650;
    cursor: pointer;
}

.danger:hover {
    background: var(--avoid-bg);
}

@media (max-width: 860px) {
    .account-grid {
        grid-template-columns: minmax(0, 1fr);
    }
}

@media (max-width: 560px) {
    .profile {
        grid-template-columns: auto minmax(0, 1fr);
    }

    .profile__edit {
        grid-column: 1 / -1;
        width: 100%;
    }

    .manage__row {
        grid-template-columns: minmax(0, 1fr);
        gap: 0.625rem;
    }

    .manage__row button {
        width: 100%;
    }
}
</style>
