// The German of the desktop window's text, one file for each part of it, put together here.
// docs/translating.md says how to add to it, and the words it keeps to.
import { de as templates } from './templates'
import type { Translations } from '@openkumi/shared/i18n'
import { de as power_settings } from './power-settings'
import { de as settings } from './settings'
import { de as bot_page } from './bot-page'
import { de as conversation } from './conversation'
import { de as catalog } from './catalog'
import { de as theWindow } from './window'
import { de as stats } from './stats'
import { de as connect } from './connect'

const parts: Translations[] = [templates, power_settings, settings, bot_page, conversation, catalog, theWindow, stats, connect]

export const TRANSLATIONS = { de: Object.assign({}, ...parts) as Translations }
