/**
 * SAMPLE reminder rule for layout testing only (DH-SPEC-001 Phase D step 2). It contains no
 * nutrition statement and no source, and matches the word in the teammate's saved recognition
 * sample so the whole path can be tried. Never shipped as a real rule: the real list and its
 * sources come from the teammate (pending, Lenina 11/25 log §4.5).
 */
export const SAMPLE_RULES = Object.freeze([
    Object.freeze({
        id: 'sample-layout-1',
        version: 'sample',
        status: 'sample',
        title: 'Sample reminder · layout only',
        statement: 'A reviewed kidney nutrition reminder would appear here, with the reason it matched and its source. This sample is not nutrition advice.',
        terms: Object.freeze(['noodle']),
        source: null,
        learnArticleId: null,
    }),
])
