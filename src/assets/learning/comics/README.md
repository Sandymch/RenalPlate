# Topic introduction comics (UX-COMIC-002)

One folder per topic: `topic-01` to `topic-06`, each with a `manifest.json` and, when ready, its
`panel-01/02/03.webp`. Topic 03 (Food Portions & Exchanges) is the pilot with approved-in-principle
dialogue; topics 01, 02, 04, 05 and 06 carry placeholder dialogue drafted from the §3 story plan
(`copyStatus` in each manifest) until GPT supplies the final scripts.

## COMIC-TOPIC-03 · Food Portions & Exchanges (pilot)

Final images come from the RenalPlate illustration workflow. Until then the topic page shows
labelled "Artwork pending" slots. Don't use concept mockups, screenshot crops or other generated
art here without approval.

To add the artwork: save `panel-01.webp`, `panel-02.webp`, `panel-03.webp` in the topic's folder (no words
or numbers painted in, about 1200 px wide, 8:7), then in `manifest.json` set each panel's
`imageSrc` to its file name and fill `alt` (or keep `""` if the dialogue already says everything),
`version`, `provenance`, `rights` and `reviewStatus`.

The dialogue and the note under the comic are page text from `manifest.json`. Wording changes need
product-owner approval; anything that states a clinical fact needs clinical review (CR2-01 to
CR2-04, sources TW13 to TW15). The comic shows only on preview builds until `reviewStatus` is
`approved` (same rule as the articles, D-145); until then a normal build ships neither its pictures
nor its text, only its id and status (D-160). The Hub comic (`intro/`) follows the same rule (D-159).
