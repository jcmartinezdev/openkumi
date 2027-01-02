// The German of the iPhone app's text, one file for each part of it, put together here.
// docs/translating.md says how to add to it, and the words it keeps to.
import type { Translations } from '@openkumi/shared/i18n'
import { de as conversation } from './conversation'
import { de as settings } from './settings'
import { de as superpowers } from './superpowers'
import { de as screens } from './screens'
import { de as stats } from './stats'
import { de as connect } from './connect'

const parts: Translations[] = [conversation, settings, superpowers, screens, stats, connect]

export const TRANSLATIONS = { de: Object.assign({}, ...parts) as Translations }
