// The Spanish of the iPhone app's text, one file for each part of it, put together here.
// docs/translating.md says how to add to it, and the words it keeps to.
import type { Translations } from '@openkumi/shared/i18n'
import { es as conversation } from './conversation'
import { es as settings } from './settings'
import { es as superpowers } from './superpowers'
import { es as screens } from './screens'
import { es as stats } from './stats'
import { es as connect } from './connect'

const parts: Translations[] = [conversation, settings, superpowers, screens, stats, connect]

export const TRANSLATIONS = { es: Object.assign({}, ...parts) as Translations }
