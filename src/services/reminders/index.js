import { dataMode } from '../../api/index.js'
import { sourceLink } from './match.js'
import { SAMPLE_RULES } from './sampleRules.js'

export const allowSampleRules = dataMode === 'demo'
const text = (value) => typeof value === 'string' && Boolean(value.trim())
const phrases = (values) => Array.isArray(values) && values.every(text)

export async function loadReminderRules(load = () => import('./foodRules.js')) {
    const { FOOD_REMINDER_RULES: rules } = await load()
    if (!Array.isArray(rules) || !rules.length || rules.some((rule) =>
        !rule || !text(rule.id) || !text(rule.version) || rule.status !== 'approved' ||
        !text(rule.title) || !text(rule.statement) || !phrases(rule.terms) || !rule.terms.length ||
        (rule.checkIngredients !== undefined && typeof rule.checkIngredients !== 'boolean') ||
        !phrases(rule.excludeTerms) || !text(rule.source?.organisation) ||
        !text(rule.source?.title) || !sourceLink(rule.source)?.startsWith('https://'),
    )) throw new Error('Invalid food reminder rules')
    return allowSampleRules ? [...rules, ...SAMPLE_RULES] : rules
}

export { matchReminders, sourceLink } from './match.js'
