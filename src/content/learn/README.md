# Learn articles (DH-SPEC-002 §5; D-144)

One Markdown file per article in `articles/`, named after its `id` (`understanding-protein.md`).
**Only articles that pass the publication rules appear in the app** (`src/services/learn/catalog.js`).
Drafts and articles waiting for review never show, in any mode, and a normal build doesn't even ship
their text: only `status: published` files go into it whole (`vite-plugins/learnContentGate.js`, D-160).

## Front matter

```yaml
---
id: understanding-protein          # = file name; lower-case words joined by "-"
ref: RP03                          # optional: the article pack's own id, the content team's stable key (D-158)
title: Understanding protein
summary: One sentence for the card.  # pack articles: the quick answer's first sentence (not repeated on the page)
topic: understanding-nutrients     # getting-to-know-ckd | understanding-nutrients | food-portions-exchanges |
                                   # everyday-food-decisions | records-and-goals | living-with-care-plan
order: 1                           # optional: place within the topic (1, 2, 3 …); otherwise by title
status: draft                      # draft | pending-review | approved | published
preview: false                     # true + pending-review: shown in the internal preview only (D-145)
updated: 2026-11-29                # last content change, YYYY-MM-DD
sources:
  - organisation: National Institute of Diabetes and Digestive and Kidney Diseases (NIDDK)
    title: Eating Right for Chronic Kidney Disease
    url: https://www.niddk.nih.gov/...
    code: TW01                     # optional: the pack's source code (not shown)
    language: zh-Hant              # optional: the source is in Traditional Chinese (shown, D-164)
    titleEn: Chronic Kidney Disease Health Management Handbook   # required when the title is in Chinese
    kind: Patient handbook (PDF)   # optional: what kind of source it is (shown)
    section: Step 2                # optional
    version: "2018-01, 2nd ed."    # optional free text when the source gives a version, not a full date
    published: null                # YYYY-MM-DD only if the page states it, else null
    updated: null                  # optional, YYYY-MM-DD only if the page states it
    verified: false                # true only after a person opened the link and checked the claim
    note: null                     # optional, shown under the source
review:
  editorial:
    status: pending                # pending | done
    date: null
  clinical:
    status: pending
    date: null
    designation: null              # how the reviewer may be named, e.g. "the RenalPlate clinical reviewer"
    disclose: false                # show the clinical review line only when the team agrees
relatedReminderIds: []             # reminder rule ids that should show "Learn more"
# an internal brief has no public link: give `internal: true` and leave out url
#  - organisation: RenalPlate project team
#    title: PC-EDU-001 · RenalPlate — Product Vision, Target Users & UX Context
#    internal: true
# optional two small drawings after "Quick answer", with one sentence beside them (D-158)
sketch:                            # two of: kidney report plan question bento bowl egg cup tofu scale
  - kidney                         #   fish pan pack sauce note bars sun
  - report
sketchCaption: Blood and urine tests help your care team understand how your kidneys are working.
sketchTone: lavender               # optional: sand (default) | lavender
# optional serving cards, shown right after "Quick answer" (see protein-food-serving.md)
cardsNote: Illustrations are for reference.
cards:
  - name: Egg
    illustration: egg              # egg | traditional-tofu | soft-tofu | fish-fillet | chicken-breast
    weight: 55 g
    protein: About 7 g
    energy: About 75 kcal
    basis: Edible portion, weighed before cooking
    source: HPA Food Exchange Table, p. 5
    sourceUrl: https://…#page=5    # optional
---
```

## Review notes

Reviewer notes and source readability ratings are internal: they live in `REVIEW-NOTES.md`, which the
app never reads, not in the article files (a preview build ships every article file whole, D-160).

## Internal preview (D-145)

An article with `preview: true` and `status: pending-review` appears, labelled
"Draft — Pending Clinical Review", only on the local dev server (`npm run dev`) or in a build made
with `VITE_LEARN_PREVIEW=true`. Normal builds never show it. Its content must still pass every
check except the review and `verified` fields. Preview articles never get a "Learn more" link.
A normal build ships an unpublished article only as its id and `status: draft`; a preview build
ships every file whole, so treat a preview build as internal (D-160).

## Body

Only this Markdown: `##` and `###` headings, paragraphs, `-` and `1.` lists, `**bold**`,
`[text](https://…)` links. No HTML, images, tables or `#` titles. Start with `## Quick answer`.
Suggested sections: Quick answer · Understand more · What may differ between people? · Questions for your care team.

## Rules

- Write in your own words. Link to sources; don't copy their text.
- No numbers, thresholds or advice that the listed sources don't state. No "kidney-friendly", "safe for", "cure".
- `published` needs: `verified: true` on every source with a real link, editorial **and** clinical review `done` with dates.
