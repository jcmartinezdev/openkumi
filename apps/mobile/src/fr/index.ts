// The French of the iPhone app's text, one file for each part of it, put together here.
// docs/translating.md says how to add to it, and the words it keeps to.
import type { Translations } from '@openkumi/shared/i18n'
import { fr as conversation } from './conversation'
import { fr as settings } from './settings'
import { fr as superpowers } from './superpowers'
import { fr as screens } from './screens'
import { fr as stats } from './stats'
import { fr as connect } from './connect'

const parts: Translations[] = [conversation, settings, superpowers, screens, stats, connect]

export const TRANSLATIONS = { fr: Object.assign({}, ...parts) as Translations }
