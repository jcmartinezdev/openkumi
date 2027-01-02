// The Spanish of the desktop window's text, one file for each part of it, put together here.
// docs/translating.md says how to add to it, and the words it keeps to.
import { es as templates } from './templates'
import type { Translations } from '@openkumi/shared/i18n'
import { es as power_settings } from './power-settings'
import { es as settings } from './settings'
import { es as bot_page } from './bot-page'
import { es as conversation } from './conversation'
import { es as catalog } from './catalog'
import { es as theWindow } from './window'
import { es as stats } from './stats'
import { es as connect } from './connect'

const parts: Translations[] = [templates, power_settings, settings, bot_page, conversation, catalog, theWindow, stats, connect]

export const TRANSLATIONS = { es: Object.assign({}, ...parts) as Translations }
