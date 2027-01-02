// The French of the desktop window's text, one file for each part of it, put together here.
// docs/translating.md says how to add to it, and the words it keeps to.
import { fr as templates } from './templates'
import type { Translations } from '@openkumi/shared/i18n'
import { fr as power_settings } from './power-settings'
import { fr as settings } from './settings'
import { fr as bot_page } from './bot-page'
import { fr as conversation } from './conversation'
import { fr as catalog } from './catalog'
import { fr as theWindow } from './window'
import { fr as stats } from './stats'
import { fr as connect } from './connect'

const parts: Translations[] = [templates, power_settings, settings, bot_page, conversation, catalog, theWindow, stats, connect]

export const TRANSLATIONS = { fr: Object.assign({}, ...parts) as Translations }
