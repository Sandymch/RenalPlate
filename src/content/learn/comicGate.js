/**
 * When a Learning comic may be shown (D-149, D-159). A normal build shows a comic only once its
 * manifest says `reviewStatus: "approved"` (product owner approval, artwork rights confirmed and any
 * clinical review done). Preview builds (VITE_LEARN_PREVIEW or dev) also show drafts, labelled.
 * Used by the Hub comic and the topic comics, so both follow the same rule.
 */
export const isComicShown = (comic, { preview }) => comic?.reviewStatus === 'approved' || preview === true
