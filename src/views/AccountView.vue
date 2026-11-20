<script setup>
/**
 * Account (DH-ACC-002 Q4), first part: profile, how data is kept, Exit profile and
 * Delete my local data. Editing the name, demo controls and the Getting Started entry follow in Phase D.
 *
 * Exit profile deletes nothing and locks nothing (ACC-D3). Delete my local data removes the verified
 * RenalPlate keys of the local profile only (ACC-D8): demo data, other sites and the mode stay.
 */
import { computed, ref } from 'vue'
import ScreenLayout from '../components/ScreenLayout/ScreenLayout.vue'
import GlassCard from '../components/ui/GlassCard.vue'
import ConfirmDialog from '../components/ui/ConfirmDialog.vue'
import { storage, dataMode, dataInBrowser } from '../api/index.js'
import { deletePersonalData } from '../prototype/dataScope.js'
import { loadLocalProfile, exitLocalProfile } from '../prototype/localProfile.js'
import { exitDemo, DEMO_PERSONA } from '../prototype/demoPersona.js'
import { formatDate } from '../utils/format.js'
import { localToday } from '../utils/dates.js'

const inDemo = dataMode === 'demo'
const profile = ref(inDemo ? null : loadLocalProfile(storage))
const since = computed(() => (profile.value?.createdAt ? formatDate(localToday(new Date(profile.value.createdAt))) : null))
const error = ref('')

function exitProfile() {
    exitLocalProfile(storage)
    window.location.assign('/welcome') // full reload: nothing from this profile stays on screen
}

function leaveDemo() {
    exitDemo(storage)
    window.location.assign('/welcome')
}

const confirmDelete = ref(null)
const deleteMessage = [
    'This will permanently remove the RenalPlate information stored for your local profile in this browser, including your food records, health details, dietary needs, nutrition goals and goal history.',
    'Older RenalPlate data in this browser is removed too. Demo data and other websites are not affected.',
    dataInBrowser ? '' : 'Information already sent to the RenalPlate team’s test server is not deleted from there.',
    'This cannot be undone.',
].filter(Boolean).join(' ')

async function deleteData() {
    error.value = ''
    if (!(await confirmDelete.value.ask())) return
    let failed
    try {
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
</script>

<template>
    <ScreenLayout>
        <header class="page-head">
            <p class="eyebrow">Your RenalPlate</p>
            <h1>Account</h1>
        </header>

        <p v-if="error" class="info-bar info-bar--error" role="alert">
            <i class="pi pi-exclamation-circle" aria-hidden="true"></i>
            <span>{{ error }}</span>
        </p>

        <div class="account-grid">
            <GlassCard icon="pi-user" title="Your profile">
                <template v-if="inDemo">
                    <p class="profile-name">{{ DEMO_PERSONA.displayName }}</p>
                    <p class="muted">Fictional sample persona for the demo. Nothing here is a real person’s information.</p>
                </template>
                <template v-else-if="profile">
                    <p class="profile-name">{{ profile.displayName }}</p>
                    <p class="muted">Local profile on this device<template v-if="since"> · created {{ since }}</template></p>
                </template>
            </GlassCard>

            <GlassCard icon="pi-database" title="Your data">
                <div class="copy">
                    <template v-if="inDemo">
                        <p>Demo data is fictional and saved in this browser, apart from any personal profile.</p>
                    </template>
                    <template v-else-if="dataInBrowser">
                        <p>Your RenalPlate information is saved in this browser on this device. It is not synced to an online account.</p>
                        <p>Anyone who can access this browser profile may be able to view your saved information.</p>
                        <p>Clearing browser data or switching browsers may make this information unavailable.</p>
                    </template>
                    <template v-else>
                        <p>In this version, some of your information is sent to the RenalPlate team’s test server and some is kept in this browser. How the server keeps it has not been confirmed yet.</p>
                    </template>
                </div>
            </GlassCard>

            <GlassCard icon="pi-sliders-h" title="Data management" class="account-grid__wide">
                <div v-if="inDemo" class="actions">
                    <div class="action">
                        <button type="button" class="secondary" @click="leaveDemo">Exit demo</button>
                        <p class="muted">Returns to Welcome. Your own profile, if you have one, is not affected.</p>
                    </div>
                </div>
                <div v-else class="actions">
                    <div class="action">
                        <button type="button" class="secondary" @click="exitProfile">
                            <i class="pi pi-sign-out" aria-hidden="true"></i>
                            Exit profile
                        </button>
                        <p class="muted">Returns to Welcome. Your information stays in this browser, and anyone using this browser can continue this profile.</p>
                    </div>
                    <div class="action">
                        <button type="button" class="danger" @click="deleteData">
                            <i class="pi pi-trash" aria-hidden="true"></i>
                            Delete my local data
                        </button>
                        <p class="muted">Removes your profile and everything it saved in this browser, then starts again from Welcome.</p>
                    </div>
                </div>
            </GlassCard>
        </div>

        <ConfirmDialog ref="confirmDelete" title="Delete your local RenalPlate data?" :message="deleteMessage"
            confirm-label="Delete local data" cancel-label="Cancel" />
    </ScreenLayout>
</template>

<style scoped>
.page-head {
    margin-bottom: 1.5rem;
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

.info-bar {
    margin-bottom: 1rem;
}

.account-grid {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 1.25rem;
}

.account-grid__wide {
    grid-column: 1 / -1;
}

.profile-name {
    margin: 0;
    color: var(--rp-ink);
    font-family: var(--font-display);
    font-size: 1.375rem;
    font-weight: 700;
}

.muted {
    margin: 0.25rem 0 0;
    color: var(--rp-muted);
    font-size: 0.875rem;
}

.copy {
    display: grid;
    gap: 0.625rem;
}

.copy p {
    margin: 0;
}

.actions {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 1.25rem;
}

.action {
    display: grid;
    align-content: start;
    justify-items: start;
    gap: 0.375rem;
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

@media (max-width: 760px) {
    .account-grid,
    .actions {
        grid-template-columns: minmax(0, 1fr);
    }

    .action button {
        width: 100%;
    }
}
</style>
