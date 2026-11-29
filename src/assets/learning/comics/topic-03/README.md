# COMIC-TOPIC-03 · Food Portions & Exchanges topic comic (UX-COMIC-002 pilot)

Final images come from the RenalPlate illustration workflow. Until then the topic page shows
labelled "Artwork pending" slots. Don't use concept mockups, screenshot crops or other generated
art here without approval.

To add the artwork: save `panel-01.webp`, `panel-02.webp`, `panel-03.webp` in this folder (no words
or numbers painted in, about 1200 px wide, 8:7), then in `manifest.json` set each panel's
`imageSrc` to its file name and fill `alt` (or keep `""` if the dialogue already says everything),
`version`, `provenance`, `rights` and `reviewStatus`.

The dialogue and the note under the comic are page text from `manifest.json`. Wording changes need
product-owner approval; anything that states a clinical fact needs clinical review (CR2-01 to
CR2-04, sources TW13 to TW15). The comic shows only on preview builds until `reviewStatus` is
`approved` (same rule as the articles, D-145).
