# Learn articles (DH-SPEC-002 §5; D-144)

One Markdown file per article in `articles/`, named after its `id` (`understanding-protein.md`).
Every file is bundled, but **only articles that pass the publication rules appear in the app**
(`src/services/learn/catalog.js`). Drafts and articles waiting for review never show, in any mode.

## Front matter

```yaml
---
id: understanding-protein          # = file name; lower-case words joined by "-"
title: Understanding protein
summary: One sentence for the card.
topic: understanding-nutrition     # getting-started | understanding-nutrition | everyday-food-choices
status: draft                      # draft | pending-review | approved | published
updated: 2026-11-29                # last content change, YYYY-MM-DD
sources:
  - organisation: National Institute of Diabetes and Digestive and Kidney Diseases (NIDDK)
    title: Eating Right for Chronic Kidney Disease
    url: https://www.niddk.nih.gov/...
    section: Step 2                # optional
    published: null                # YYYY-MM-DD only if the page states it, else null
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
---
```

## Body

Only this Markdown: `##` and `###` headings, paragraphs, `-` and `1.` lists, `**bold**`,
`[text](https://…)` links. No HTML, images, tables or `#` titles. Start with `## Quick answer`.
Suggested sections: Quick answer · Understand more · What may differ between people? · Questions for your care team.

## Rules

- Write in your own words. Link to sources; don't copy their text.
- No numbers, thresholds or advice that the listed sources don't state. No "kidney-friendly", "safe for", "cure".
- `published` needs: `verified: true` on every source with a real link, editorial **and** clinical review `done` with dates.
