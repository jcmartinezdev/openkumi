// The language the app is in: the one chosen in Settings › Appearance, or else the phone's (its
// own setting for OpenKumi first, then the phone's languages in order), else English. It is set
// before anything else in the app is loaded (index.js imports this first), so text worked out as a
// file loads is already in it; a change starts the app again.
//
// Both are kept in the app's own defaults, which can be read at once as the app starts: the one
// chosen, and the one in use, for what the app draws in Swift (the car's call screen, Car.swift).
// Android has no such defaults: there the one chosen is in the app's own storage, read as quickly.
import { DevSettings, Settings } from 'react-native'
import Storage from 'expo-sqlite/kv-store'
import * as Updates from 'expo-updates'
import { type Language, isLanguage, pickLanguage, startLanguage } from '@openkumi/shared/i18n'
import { TRANSLATIONS as CLIENT_SPANISH } from '@openkumi/client/es'
import { TRANSLATIONS as CLIENT_GERMAN } from '@openkumi/client/de'
import { TRANSLATIONS as CLIENT_FRENCH } from '@openkumi/client/fr'
import { TRANSLATIONS as CLIENT_PORTUGUESE } from '@openkumi/client/pt'
import { TRANSLATIONS as SPANISH } from './es'
import { TRANSLATIONS as GERMAN } from './de'
import { TRANSLATIONS as FRENCH } from './fr'
import { TRANSLATIONS as PORTUGUESE } from './pt'

import { ANDROID } from './platform'

const CHOSEN = 'OpenKumiLanguage'
const IN_USE = 'OpenKumiLanguageInUse'

/** The phone's languages, most wanted first, with the one set for OpenKumi alone ahead of the rest. */
function phoneLanguages(): string[] {
  // On Android the language of its dates and numbers says as much.
  const listed = ANDROID ? null : Settings.get('AppleLanguages')
  if (Array.isArray(listed) && listed.length) return listed.map(String)
  return [Intl.DateTimeFormat().resolvedOptions().locale]
}

function saved(): Language | null {
  try {
    const value = ANDROID ? Storage.getItemSync(CHOSEN) : Settings.get(CHOSEN)
    return isLanguage(value) ? value : null
  } catch {
    return null
  }
}

const system = phoneLanguages()
const chosen = saved()
const inUse = chosen ?? pickLanguage(system)
startLanguage(inUse, [CLIENT_SPANISH, CLIENT_GERMAN, CLIENT_FRENCH, CLIENT_PORTUGUESE, SPANISH, GERMAN, FRENCH, PORTUGUESE], system)
if (!ANDROID && Settings.get(IN_USE) !== inUse) Settings.set({ [IN_USE]: inUse })

/** The language chosen in Settings, or null while the app follows the phone's. */
export const chosenLanguage = () => chosen

/** The languages the phone is set to, most wanted first, as it names them. */
export const phoneTags = (): readonly string[] => system

/** The language the phone is set to, as far as the app is written in it. */
export const phoneLanguage = () => pickLanguage(system)

/** Puts the app in a language, or back to the phone's (null), and starts it again in it. */
export async function chooseLanguage(language: Language | null) {
  // Nothing chosen is kept as "" (a null would not reach the phone). It writes it down before the app starts again.
  if (ANDROID) Storage.setItemSync(CHOSEN, language ?? '')
  else Settings.set({ [CHOSEN]: language ?? '' })
  await new Promise((done) => setTimeout(done, 100))
  // A build from the App Store or TestFlight starts again with its updates; one being developed, with its bundler.
  await Updates.reloadAsync().catch(() => DevSettings.reload())
}
