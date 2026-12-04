# COMIC-HUB-001 · Learning Hub introduction comic (UX-COMIC-001)

Artwork is made outside the codebase. This folder holds the approved panel images and
`manifest.json`, the source record for each panel.

## Adding the artwork

1. Put each panel here as its own image **without captions or buttons painted in**, e.g.
   `COMIC-HUB-001-P1.webp` (webp, png, jpg or svg; about 1200 × 750, landscape 16:10).
2. In `manifest.json`, set that panel's `file` to the file name and fill `author`, `provenance`
   (how it was drawn or generated), `rights` and `reviewStatus`.
3. `alt` stays `""` while the caption under the picture says the same thing. Write an `alt` only
   if the picture shows something the caption doesn't.

Until a panel has a `file`, the app shows a labelled "Artwork pending" slot for it.
The captions are real text in the page (`caption` in the manifest), never part of the image.
Changing a caption needs product-owner approval; anything medical needs clinical review too.
