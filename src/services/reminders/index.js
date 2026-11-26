/**
 * The reminder rules the app uses. Mock and demo builds use the labelled sample; the cloud build
 * has no rules until the teammate's reviewed list exists, so no reminder is ever shown there yet.
 */
import { dataInBrowser } from '../../api/index.js'
import { SAMPLE_RULES } from './sampleRules.js'

export const reminderRules = dataInBrowser ? SAMPLE_RULES : []
export const allowSampleRules = dataInBrowser

export { matchReminders, sourceLink } from './match.js'
