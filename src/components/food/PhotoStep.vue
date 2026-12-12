<script setup>
import { foodRecordApi } from '../../api/index.js'
import { storageCopy } from '../../config/currentStorage.js'
import { nextTick, onBeforeUnmount, onMounted, ref } from 'vue'
import { FOOD_LIMITS } from '../../utils/foodValidation.js'
import { createId } from '../../utils/id.js'

/**
 * Photo step of the Food photo path (v0.1 §2, plan v2 C-6, D-062, D-067, D-075).
 * Native capture, webcam capture, and file upload all use the same photo draft.
 * Photos are previewed from memory (object URLs) for the active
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
const cameraOpen = ref(false)
const cameraReady = ref(false)
const cameraVideo = ref(null)
const cameraBusy = ref(false)
const cameraError = ref('')
const capturedUrl = ref('')
let capturedFile = null
let cameraStream = null
let cameraRequest = 0

const THUMB_SIZE = 240
const photoAccept = 'image/jpeg,image/png,image/webp,image/heic,image/heif,.heic,.heif'
let disposed = false
const pendingUrls = new Set()
onMounted(() => globalThis.addEventListener?.('pagehide', closeCamera))
onBeforeUnmount(() => {
    disposed = true
    globalThis.removeEventListener?.('pagehide', closeCamera)
    closeCamera()
    for (const url of pendingUrls) URL.revokeObjectURL(url)
    pendingUrls.clear()
})

function discardCapture() {
    if (capturedUrl.value) URL.revokeObjectURL(capturedUrl.value)
    capturedUrl.value = ''
    capturedFile = null
}

function closeCamera() {
    cameraRequest += 1
    cameraOpen.value = false
    cameraReady.value = false
    cameraBusy.value = false
    if (cameraVideo.value) cameraVideo.value.srcObject = null
    cameraStream?.getTracks().forEach((track) => track.stop())
    cameraStream = null
    discardCapture()
}

function failCamera(message) {
    closeCamera()
    cameraError.value = message
}

function cameraFailure(error) {
    switch (error.name) {
        case 'NotAllowedError':
        case 'SecurityError':
            return 'Camera access was blocked. Allow camera access in your browser settings or upload a photo.'
        case 'NotFoundError':
        case 'OverconstrainedError':
            return 'No camera was found. Connect a camera or upload a photo.'
        case 'NotReadableError':
        case 'AbortError':
            return 'The camera could not start. It may be in use by another app. Close that app or upload a photo.'
        default:
            return 'The camera could not start. Try again or upload a photo.'
    }
}

async function openCamera() {
    cameraError.value = ''
    const device = navigator
    const mobile = device.userAgentData?.mobile || /Android|iPhone|iPad|iPod/i.test(device.userAgent) ||
        (device.platform === 'MacIntel' && device.maxTouchPoints > 1)
    if (mobile) {
        takeInput.value?.click()
        return
    }
    if (!globalThis.isSecureContext) {
        failCamera('Camera access requires HTTPS or localhost. You can still upload a photo.')
        return
    }
    if (!device.mediaDevices?.getUserMedia) {
        failCamera('This browser does not support camera access. You can still upload a photo.')
        return
    }
    const request = ++cameraRequest
    cameraOpen.value = true
    try {
        const stream = await device.mediaDevices.getUserMedia({
            audio: false,
            video: { facingMode: { ideal: 'environment' } },
        })
        if (request !== cameraRequest) {
            stream.getTracks().forEach((track) => track.stop())
            return
        }
        cameraStream = stream
        stream.getVideoTracks().forEach((track) => track.addEventListener('ended', () => {
            if (request === cameraRequest) failCamera('The camera disconnected. Try again or upload a photo.')
        }))
        await nextTick()
        if (request !== cameraRequest) return
        cameraVideo.value.srcObject = stream
        await cameraVideo.value.play()
    } catch (error) {
        if (request === cameraRequest) failCamera(cameraFailure(error))
    }
}

async function capturePhoto() {
    const video = cameraVideo.value
    if (cameraBusy.value || !video?.videoWidth || !video.videoHeight) return
    const request = cameraRequest
    cameraBusy.value = true
    try {
        const file = await encodeJpeg(video, video.videoWidth, video.videoHeight, 'camera-photo.jpg')
        if (request !== cameraRequest) return
        capturedFile = file
        capturedUrl.value = URL.createObjectURL(capturedFile)
    } catch {
        if (request === cameraRequest) failCamera('The photo could not be captured. Try again or upload a photo.')
    } finally {
        if (request === cameraRequest) cameraBusy.value = false
    }
}

function useCapture() {
    const file = capturedFile
    closeCamera()
    if (file) addFiles([file])
}

function choosePhoto() {
    closeCamera()
    chooseInput.value?.click()
}

const loadImage = (url) => new Promise((resolve) => {
    const img = new Image()
    img.onload = () => resolve(img)
    img.onerror = () => resolve(null)
    img.src = url
})

async function encodeJpeg(source, width, height, name) {
    const canvas = document.createElement('canvas')
    const scale = Math.min(1, 1920 / Math.max(width, height))
    canvas.width = Math.max(1, Math.round(width * scale))
    canvas.height = Math.max(1, Math.round(height * scale))
    canvas.getContext('2d').drawImage(source, 0, 0, canvas.width, canvas.height)
    const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.9))
    if (blob?.type !== 'image/jpeg') throw new Error('JPEG conversion failed')
    return new File([blob], name, { type: blob.type })
}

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

async function toPhoto(file, { nativeCapture = false, normalize = false } = {}) {
    const heif = /^image\/hei[cf](?:-sequence)?$/i.test(file.type) || /\.hei[cf]$/i.test(file.name)
    const convert = nativeCapture || heif || normalize
    if (!nativeCapture && !heif && !FOOD_LIMITS.photoTypes.includes(file.type)) {
        return { error: `${file.name}: use a JPEG, PNG or WebP photo.` }
    }
    if (file.size > FOOD_LIMITS.maxPhotoBytes) {
        return { error: `${file.name}: the photo is larger than 10 MiB.` }
    }
    const url = URL.createObjectURL(file)
    pendingUrls.add(url)
    const img = await loadImage(url)
    pendingUrls.delete(url)
    if (disposed) return null
    if (!img) {
        URL.revokeObjectURL(url)
        if (convert) {
            try {
                const { heicTo, isHeic } = await import('heic-to/csp')
                if (disposed) return null
                if (await isHeic(file)) {
                    const blob = await heicTo({ blob: file, type: 'image/jpeg', quality: 0.9 })
                    if (disposed) return null
                    return await toPhoto(new File([blob], file.name.replace(/\.[^.]+$/, '') + '.jpg', { type: blob.type }))
                }
            } catch {
                // The picker can still offer a JPEG, PNG or WebP photo.
            }
        }
        return { error: convert
            ? `${file.name}: this browser could not open the photo. Upload a JPEG, PNG or WebP photo.`
            : `${file.name}: this photo could not be opened. Try another one.` }
    }
    if (convert) {
        try {
            const jpeg = await encodeJpeg(img, img.naturalWidth, img.naturalHeight, file.name.replace(/\.[^.]+$/, '') + '.jpg')
            return disposed ? null : await toPhoto(jpeg)
        } catch {
            return { error: `${file.name}: could not convert this photo to JPEG. Upload a JPEG, PNG or WebP photo.` }
        } finally {
            URL.revokeObjectURL(url)
        }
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

async function addFiles(fileList, options) {
    const files = [...(fileList ?? [])]
    if (!files.length) return // the picker was cancelled: stay on this step
    const found = []
    let added = 0
    for (const file of files) {
        if (photos.value.length >= FOOD_LIMITS.maxPhotos) {
            found.push(`You can add up to ${FOOD_LIMITS.maxPhotos} photos. ${file.name} was not added.`)
            continue
        }
        const result = await toPhoto(file, options)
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
    addFiles(event.target.files, { nativeCapture: event.target === takeInput.value, normalize: props.live })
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
    const result = await toPhoto(file, { normalize: props.live })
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
            <button class="primary" type="button" :disabled="full() || cameraOpen" @click="openCamera">
                <i class="pi pi-camera" aria-hidden="true"></i>
                Open camera
            </button>
            <button class="secondary" type="button" :disabled="full()" @click="choosePhoto">
                <i class="pi pi-images" aria-hidden="true"></i>
                Upload photo
            </button>
            <input ref="takeInput" class="sr-only" type="file" accept="image/*" capture="environment" tabindex="-1"
                aria-hidden="true" data-testid="take-input" @change="onPicked">
            <input ref="chooseInput" class="sr-only" type="file" :accept="photoAccept" multiple
                tabindex="-1" aria-hidden="true" data-testid="choose-input" @change="onPicked">
            <input ref="replaceInput" class="sr-only" type="file" :accept="photoAccept"
                tabindex="-1" aria-hidden="true" data-testid="replace-input" @change="onReplacePicked">
        </div>
        <section v-if="cameraOpen" class="camera-panel" aria-label="Food camera" @keydown.esc.stop="closeCamera">
            <p v-if="!cameraReady" role="status">Waiting for camera access…</p>
            <video ref="cameraVideo" :hidden="Boolean(capturedUrl)" muted playsinline
                aria-label="Live camera preview" @playing="cameraReady = true"></video>
            <img v-if="capturedUrl" :src="capturedUrl" alt="Captured food photo">
            <div class="photo-actions">
                <template v-if="capturedUrl">
                    <button class="primary" type="button" @click="useCapture">Use photo</button>
                    <button class="secondary" type="button" @click="discardCapture">Retake</button>
                </template>
                <button v-else class="primary" type="button" :disabled="!cameraReady || cameraBusy"
                    @click="capturePhoto">Capture</button>
                <button class="secondary" type="button" @click="closeCamera">Close camera</button>
            </div>
        </section>
        <p v-if="cameraError" class="camera-error" role="alert">{{ cameraError }}</p>
        <p class="photo-step__limits">
            JPEG, PNG, WebP, HEIF or HEIC. Up to {{ FOOD_LIMITS.maxPhotos }} photos, 10 MiB each.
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

.camera-panel {
    display: grid;
    gap: 0.75rem;
}

.camera-panel video,
.camera-panel img {
    width: 100%;
    max-height: 22rem;
    border-radius: 14px;
    object-fit: contain;
    background: var(--unknown-bg);
}

.camera-error {
    color: var(--avoid-ink);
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
