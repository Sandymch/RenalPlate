/**
 * Topic introduction comics (UX-COMIC-002, D-149). Every `manifest.json` under
 * src/assets/learning/comics/topic-NN/ is a comic for the topic named by its `topicId`; its panel
 * images sit next to it. Adding a topic's comic is content work only (a folder, a manifest,
 * images), no layout code. Only Topic 03 exists while the pilot is reviewed.
 */
import { learnPreview } from '../../services/learn/index.js'
import { isComicShown } from './comicGate.js'

const manifests = import.meta.glob('../../assets/learning/comics/topic-*/manifest.json', { eager: true, import: 'default' })
const images = import.meta.glob('../../assets/learning/comics/topic-*/*.{png,jpg,jpeg,webp,svg}', { eager: true, import: 'default' })

const folderOf = (path) => path.split('/').slice(-2, -1)[0]

/** { comic, images } for a topic, or null. A comic not yet approved shows only in preview builds. */
export function topicComic(topicKey) {
    const entry = Object.entries(manifests).find(([, m]) => m.topicId === topicKey)
    if (!entry) return null
    const [path, comic] = entry
    if (!isComicShown(comic, { preview: learnPreview })) return null
    const folder = folderOf(path)
    const own = Object.fromEntries(
        Object.entries(images)
            .filter(([p]) => folderOf(p) === folder)
            .map(([p, url]) => [p.split('/').pop(), url]),
    )
    return { comic, images: own }
}
