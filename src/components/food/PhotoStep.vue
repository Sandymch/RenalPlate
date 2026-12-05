<script setup>
import { foodRecordApi } from '../../api/index.js'
import { storageCopy } from '../../config/currentStorage.js'
import { onBeforeUnmount, ref } from 'vue'
import { FOOD_LIMITS } from '../../utils/foodValidation.js'
import { createId } from '../../utils/id.js'

/**
 * Photo step of the Food photo path (v0.1 §2, plan v2 C-6, D-062, D-067, D-075).
 * Take photo uses the device camera through a file input (no camera permission prompt),
 * Choose photo picks files. Photos are previewed from memory (object URLs) for the active
 * draft only. Live uploads occur when the user starts analysis.
 * Each photo: { id, url, file, mimeType, sizeBytes, width, height, addedAt, thumbnail }.
 * `thumbnail` is a small JPEG (about 240 px) kept on this device when the record is saved
 * (D-082); the original photo is never saved.
 */
const photos = defineModel('photos', { type: Array, required: true })
const props = defineProps({ live: { type: Boolean, default: false } })
const emit = defineEmits(['manual'])

const takeInput = ref(null)
const chooseInput = ref(null)
const replaceInput = ref(null)
const replacingId = ref(null)
const problems = ref([])
const status = ref('')

const THUMB_SIZE = 240
let disposed = false
const pendingUrls = new Set()
onBeforeUnmount(() => {
    disposed = true
    for (const url of pendingUrls) URL.revokeObjectURL(url)
    pendingUrls.clear()
})

const loadImage = (url) => new Promise((resolve) => {
    const img = new Image()
    img.onload = () => resolve(img)
    img.onerror = () => resolve(null)
    img.src = url
})

/** Small JPEG preview of the photo, or null if the browser cannot make one. */
function makeThumbnail(img) {
    try {
        const scale = Math.min(1, THUMB_SIZE / Math.max(img.naturalWidth, img.naturalHeight))
        const canvas = document.createElement('canvas')
        canvas.width = Math.max(1, Math.round(img.naturalWidth * scale))
        canvas.height = Math.max(1, Math.round(img.naturalHeight * scale))
        canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height)
        return canvas.toDataURL('image/jpeg', 0.72)
    } catch {
        return null
    }
}

function check(file) {
    if (!FOOD_LIMITS.photoTypes.includes(file.type)) return `${file.name}: use a JPEG, PNG or WebP photo.`
    if (file.size > FOOD_LIMITS.maxPhotoBytes) return `${file.name}: the photo is larger than 10 MiB.`
    return ''
}

async function toPhoto(file) {
    const url = URL.createObjectURL(file)
    pendingUrls.add(url)
    const img = await loadImage(url)
    pendingUrls.delete(url)
    if (disposed) return null
    if (!img) {
        URL.revokeObjectURL(url)
        return { error: `${file.name}: this photo could not be opened. Try another one.` }
    }
    if (props.live && img.naturalWidth * img.naturalHeight > 20_000_000) {
        URL.revokeObjectURL(url)
        return { error: `${file.name}: this photo exceeds 20 million pixels.` }
    }
    return {
        photo: {
            id: createId(), url, file, mimeType: file.type, sizeBytes: file.size,
            width: img.naturalWidth, height: img.naturalHeight, addedAt: new Date().toISOString(),
            thumbnail: foodRecordApi || props.live ? null : makeThumbnail(img),
        },
    }
}

async function addFiles(fileList) {
    const files = [...(fileList ?? [])]
    if (!files.length) return // the picker was cancelled: stay on this step
    const found = []
    let added = 0
    for (const file of files) {
        if (photos.value.length >= FOOD_LIMITS.maxPhotos) {
            found.push(`You can add up to ${FOOD_LIMITS.maxPhotos} photos. ${file.name} was not added.`)
            continue
        }
        const error = check(file)
        if (error) {
            found.push(error)
            continue
        }
        const result = await toPhoto(file)
        if (!result || disposed) {
            if (result?.photo) URL.revokeObjectURL(result.photo.url)
            return
        }
        if (result.error) found.push(result.error)
        else if (photos.value.length >= FOOD_LIMITS.maxPhotos) {
            URL.revokeObjectURL(result.photo.url)
            found.push(`You can add up to ${FOOD_LIMITS.maxPhotos} photos.`)
        } else {
            photos.value.push(result.photo)
            added += 1
        }
    }
    problems.value = found
    status.value = added ? `${added} ${added === 1 ? 'photo' : 'photos'} added.` : ''
}

function onPicked(event) {
    addFiles(event.target.files)
    event.target.value = '' // the same file can be picked again
}

function removePhoto(index) {
    const [removed] = photos.value.splice(index, 1)
    if (removed?.url) URL.revokeObjectURL(removed.url)
    status.value = 'Photo removed.'
}

function startReplace(id) {
    replacingId.value = id
    replaceInput.value?.click()
}

async function onReplacePicked(event) {
    const file = event.target.files?.[0]
    event.target.value = ''
    const id = replacingId.value
    const index = photos.value.findIndex((p) => p.id === id)
    replacingId.value = null
    if (!file || index === -1) return
    const error = check(file)
    if (error) {
        problems.value = [error]
        return
    }
    const result = await toPhoto(file)
    if (!result || disposed) {
        if (result?.photo) URL.revokeObjectURL(result.photo.url)
        return
    }
    if (result.error) {
        problems.value = [result.error]
        return
    }
    const currentIndex = photos.value.findIndex((p) => p.id === id)
    if (currentIndex < 0) {
        URL.revokeObjectURL(result.photo.url)
        return
    }
    URL.revokeObjectURL(photos.value[currentIndex].url)
    photos.value.splice(currentIndex, 1, result.photo)
    problems.value = []
    status.value = 'Photo replaced.'
}

const full = () => photos.value.length >= FOOD_LIMITS.maxPhotos
</script>

<template>
    <div class="photo-step">
        <p class="photo-step__intro">
            Add one or more photos of your food. Several photos can show the same food from different angles.
        </p>

        <div class="photo-actions">
            <button class="primary" type="button" :disabled="full()" @click="takeInput.click()">
                <i class="pi pi-camera" aria-hidden="true"></i>
                Take photo
            </button>
            <button class="secondary" type="button" :disabled="full()" @click="chooseInput.click()">
                <i class="pi pi-images" aria-hidden="true"></i>
                {{ photos.length ? 'Add more photos' : 'Choose photo' }}
            </button>
            <!-- file inputs only: no camera permission is requested by this page (A-14) -->
            <input ref="takeInput" class="sr-only" type="file" accept="image/*" capture="environment" tabindex="-1"
                aria-hidden="true" data-testid="take-input" @change="onPicked">
            <input ref="chooseInput" class="sr-only" type="file" accept="image/jpeg,image/png,image/webp" multiple
                tabindex="-1" aria-hidden="true" data-testid="choose-input" @change="onPicked">
            <input ref="replaceInput" class="sr-only" type="file" accept="image/jpeg,image/png,image/webp"
                tabindex="-1" aria-hidden="true" data-testid="replace-input" @change="onReplacePicked">
        </div>
        <p class="photo-step__limits">
            JPEG, PNG or WebP, up to {{ FOOD_LIMITS.maxPhotos }} photos, 10 MiB each.
            {{ props.live ? 'Photos are sent for analysis and are not saved with your meal.' : storageCopy.photos }}
            <span class="sr-only">{{ photos.length }} of {{ FOOD_LIMITS.maxPhotos }} added.</span>
        </p>

        <ul v-if="problems.length" class="photo-problems" role="alert">
            <li v-for="p in problems" :key="p">{{ p }}</li>
        </ul>
        <p class="sr-only" role="status">{{ status }}</p>

        <ul v-if="photos.length" class="photo-grid" aria-label="Selected photos">
            <li v-for="(photo, i) in photos" :key="photo.id" class="photo-tile">
                <img :src="photo.url" :alt="`Food photo ${i + 1}`" width="160" height="160">
                <div class="photo-tile__actions">
                    <button class="tile-button" type="button" :aria-label="`Replace photo ${i + 1}`" @click="startReplace(photo.id)">
                        <i class="pi pi-sync" aria-hidden="true"></i>
                        <span>Replace</span>
                    </button>
                    <button class="tile-button tile-button--remove" type="button" :aria-label="`Remove photo ${i + 1}`" @click="removePhoto(i)">
                        <i class="pi pi-trash" aria-hidden="true"></i>
                        <span>Remove</span>
                    </button>
                </div>
            </li>
        </ul>
        <div v-else class="photo-empty">
            <i class="pi pi-image" aria-hidden="true"></i>
            <p>No photos yet.</p>
        </div>

        <p class="photo-step__manual">
            Camera not working, or no photo?
            <button class="link-button" type="button" @click="emit('manual')">Add foods yourself instead</button>
        </p>
    </div>
</template>

<style scoped>
.photo-step {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 0.875rem;
}

.photo-step p {
    margin: 0;
}

.photo-step__intro {
    color: var(--rp-text);
}

.photo-actions {
    display: flex;
    flex-wrap: wrap;
    gap: 0.75rem;
}

.photo-step__limits {
    color: var(--rp-muted);
    font-size: 0.8125rem;
}

.photo-problems {
    display: grid;
    gap: 0.25rem;
    margin: 0;
    padding: 0.75rem 1rem 0.75rem 2rem;
    border-radius: 14px;
    color: var(--avoid-ink);
    background: var(--avoid-bg);
    font-size: 0.9375rem;
}

.photo-grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(min(8.5rem, 100%), 1fr));
    gap: 0.75rem;
    margin: 0;
    padding: 0;
    list-style: none;
}

.photo-tile {
    display: grid;
    gap: 0.375rem;
    padding: 0.375rem;
    border: 1px solid rgb(255 255 255 / 90%);
    border-radius: 16px;
    background: rgb(255 255 255 / 78%);
}

.photo-tile img {
    width: 100%;
    height: auto;
    aspect-ratio: 1;
    border-radius: 12px;
    object-fit: cover;
    background: var(--unknown-bg);
}

.photo-tile__actions {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 0.25rem;
}

.tile-button {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 0.25rem;
    min-height: 40px;
    padding: 0 0.25rem;
    border: 0;
    border-radius: 10px;
    color: var(--rp-lavender-strong);
    background: transparent;
    font-size: 0.8125rem;
    font-weight: 650;
}

.tile-button:hover {
    background: var(--rp-lavender-soft);
}

.tile-button--remove {
    color: var(--avoid-ink);
}

.tile-button--remove:hover {
    background: var(--avoid-bg);
}

.photo-empty {
    display: grid;
    justify-items: center;
    gap: 0.375rem;
    padding: 1.5rem 1rem;
    border: 1px dashed rgb(106 82 158 / 28%);
    border-radius: 16px;
    color: var(--rp-muted);
}

.photo-empty .pi {
    font-size: 1.5rem;
}

.photo-step__manual {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0 0.5rem;
    color: var(--rp-text);
    font-size: 0.9375rem;
}

.link-button {
    min-height: 44px;
    padding: 0 0.25rem;
}

@media (max-width: 520px) {
    .photo-actions button {
        flex: 1 1 100%;
    }
}
</style>
