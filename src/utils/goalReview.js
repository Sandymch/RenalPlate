import { conflict, notFound } from '../api/errors.js'
import { browserTimeZone, todayInTimeZone } from './dates.js'

export function requireGoalVersion(version) {
    if (!Number.isSafeInteger(version) || version < 1) {
        throw conflict('The saved goal source has an invalid version.')
    }
    return version
}

export async function readGoalReview({ goals, readProfile, uid, sourceType, careId, rulesVersion, requestId, timeZone = browserTimeZone() }) {
    const today = todayInTimeZone(timeZone)
    const sourceRequest = sourceType === 'calculated'
        ? readProfile()
        : sourceType === 'care_team'
            ? goals.getCareTeamRecommendation(careId, uid)
            : goals.getCustomGoal(uid)
    const [expectedActivePlanId, source] = await Promise.all([goals.getActivePlanId(uid), sourceRequest])
    if (!source.data) throw notFound('The saved goal source was not found.')
    const body = { requestId, sourceType, expectedActivePlanId, timeZone }
    if (sourceType === 'calculated') {
        if (source.meta.uid !== uid) throw conflict('The signed-in account has changed.')
        body.rulesVersion = rulesVersion
        body.expectedProfileVersion = requireGoalVersion(source.meta.profileVersion)
    } else {
        body.expectedSourceVersion = requireGoalVersion(source.data.version)
        if (sourceType === 'care_team') body.sourceRef = Object.freeze({ careTeamRecommendationId: careId })
    }
    const activePlan = expectedActivePlanId ? await goals.getGoalPlan(expectedActivePlanId, uid) : null
    return { source, today, activePlan, body: Object.freeze(body) }
}

export async function submitGoalReview({ confirm, refresh, review, onCommitted }) {
    const result = await confirm(review.body, review.session)
    if (!review.session.isCurrent()) return
    onCommitted(result)
    await refresh()
}
