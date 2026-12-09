// How the desktop and phone apps put the one question a server has for its owner: whether it may
// tell OpenKumi's makers how it is used and what goes wrong (apps/server/src/telemetry.ts). Both
// apps ask it in these words, and say the same on their Privacy page. The words are in the app's
// language as this file loads: the apps set it before anything is loaded.
import { t } from '@openkumi/shared/i18n'

export const TELEMETRY_TITLE = t('Help make OpenKumi better')

/** What is being asked, and why. */
export const TELEMETRY_ASK = t('OpenKumi is new, and the people who make it cannot see how it is used or where it breaks. If you agree, the computer that runs your bots tells them.')

/** What goes and what never does, as short lines. */
export const TELEMETRY_SENT = [t('Which features are used, and how often.'), t('Where in OpenKumi’s own code something went wrong.'), t('The version of OpenKumi, the kind of computer it runs on, and which languages the apps, your computer or phone and your bots use.')]
export const TELEMETRY_NEVER = [t('What you or your bots write, say or read.'), t('The names of your bots, files and automations.'), t('Addresses, sign-ins, or anything from a bot’s browser.')]

/** Where it goes and how it can be undone. */
export const TELEMETRY_HOW = t('It goes to PostHog, in the EU, under a random id for that computer. You can switch it off at any time in Settings, under Privacy, which also shows everything that was sent.')

/** The box, which is ticked when the question is asked. */
export const TELEMETRY_CHOICE = t('Send how OpenKumi is used and what goes wrong')

/** Everything that can be sent, event by event. */
export const TELEMETRY_URL = 'https://docs.openkumi.ai/telemetry/'

/** What OpenKumi and its website do with data (apps/marketing/src/pages/privacy). Apple wants it in the app too. */
export const PRIVACY_POLICY_URL = 'https://openkumi.ai/privacy'
