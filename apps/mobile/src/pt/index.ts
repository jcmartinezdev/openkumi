// The Brazilian Portuguese of the iPhone app's text, one file for each part of it, put together here.
// docs/translating.md says how to add to it, and the words it keeps to.
import type { Translations } from '@openkumi/shared/i18n'
import { pt as conversation } from './conversation'
import { pt as settings } from './settings'
import { pt as superpowers } from './superpowers'
import { pt as screens } from './screens'
import { pt as stats } from './stats'
import { pt as connect } from './connect'

const parts: Translations[] = [conversation, settings, superpowers, screens, stats, connect]

export const TRANSLATIONS = { pt: Object.assign({}, ...parts) as Translations }
