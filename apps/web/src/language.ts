// The language the window is in: the app's (apps/desktop/src/main.ts), which is the one chosen in
// Settings or else the computer's. It is set before anything else in the window is loaded
// (main.tsx imports this first), so text worked out as a file loads is already in it; a change
// loads the window again.
import type { DesktopBridge } from '@openkumi/shared/desktop'
import { type Language, language, pickLanguage, startLanguage } from '@openkumi/shared/i18n'
import { TRANSLATIONS as CLIENT_SPANISH } from '@openkumi/client/es'
import { TRANSLATIONS as CLIENT_GERMAN } from '@openkumi/client/de'
import { TRANSLATIONS as CLIENT_FRENCH } from '@openkumi/client/fr'
import { TRANSLATIONS as CLIENT_PORTUGUESE } from '@openkumi/client/pt'
import { TRANSLATIONS as SPANISH } from './es'
import { TRANSLATIONS as GERMAN } from './de'
import { TRANSLATIONS as FRENCH } from './fr'
import { TRANSLATIONS as PORTUGUESE } from './pt'

const bridge = (window as { openkumiDesktop?: DesktopBridge }).openkumiDesktop
const given = bridge?.initial.language
startLanguage(given?.now ?? pickLanguage(navigator.languages), [CLIENT_SPANISH, CLIENT_GERMAN, CLIENT_FRENCH, CLIENT_PORTUGUESE, SPANISH, GERMAN, FRENCH, PORTUGUESE], given?.system ?? navigator.languages)
// Screen readers say the window's words in it.
document.documentElement.lang = language()

/** The language chosen in Settings, or null while the app follows the computer's. */
export const chosenLanguage = (): Language | null => (given?.chosen ? given.now : null)

/** The languages the computer is set to, most wanted first, as it names them. */
export const systemTags = (): readonly string[] => given?.system ?? navigator.languages

/** The language the computer is set to, as far as the app is written in it. */
export const systemLanguage = (): Language => pickLanguage(given?.system ?? navigator.languages)

/** Puts the app in a language, or back to the computer's (null), and loads the window again in it. */
export async function chooseLanguage(language: Language | null) {
  await bridge?.setLanguage?.(language)
  location.reload()
}
