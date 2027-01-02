// The Brazilian Portuguese of the desktop window's text, one file for each part of it, put
// together here.
// docs/translating.md says how to add to it, and the words it keeps to.
import { pt as templates } from './templates'
import type { Translations } from '@openkumi/shared/i18n'
import { pt as power_settings } from './power-settings'
import { pt as settings } from './settings'
import { pt as bot_page } from './bot-page'
import { pt as conversation } from './conversation'
import { pt as catalog } from './catalog'
import { pt as theWindow } from './window'
import { pt as stats } from './stats'
import { pt as connect } from './connect'

const parts: Translations[] = [templates, power_settings, settings, bot_page, conversation, catalog, theWindow, stats, connect]

export const TRANSLATIONS = { pt: Object.assign({}, ...parts) as Translations }
