// The line that ends the mail bots write, in every mailbox (iCloud Mail, Email, Gmail): “Sent with
// OpenKumi, my AI assistant”, in the language the person reads OpenKumi in. It tells whoever reads
// the mail that an AI wrote it, and where it came from. One setting switches it for every bot and
// every mailbox (`mailSignature`, Settings › General › Mail); a bot cannot leave it out.
import type { Language } from '@openkumi/shared/i18n'
import { listBots } from '../bots.ts'
import { settings, updateSettings } from '../settings.ts'
import { builtinOf, enabledSuperpowers, powerSettings } from '../superpowers.ts'

/**
 * The line in each language the apps are in. The apps show the same words, as MAIL_LINE in
 * packages/client/src/approvals.ts and its translations: a change here is made there too.
 */
const LINES: Record<Language, string> = {
  en: 'Sent with OpenKumi, my AI assistant',
  es: 'Enviado con OpenKumi, mi asistente de IA',
  de: 'Gesendet mit OpenKumi, meinem KI-Assistenten',
  fr: 'Envoyé avec OpenKumi, mon assistant IA',
  pt: 'Enviado com o OpenKumi, meu assistente de IA',
}

/** The line a mail a bot writes ends with now, or '' when the person switched it off. */
export const mailLine = () => (settings().mailSignature === false ? '' : LINES[settings().language || 'en'])

/**
 * Whether the person emptied the line of a mail superpower of any bot, back when each had a line
 * of its own. YouTube's line, at the end of a description, is still its own and does not count.
 */
export const emptiedLine = () =>
  listBots().some((bot) => enabledSuperpowers(bot.id).some((id) => builtinOf(id)?.kind === 'mail' && powerSettings(bot.id, id).signature === ''))

/**
 * Until the person switches it, the line is on (null). On a start that finds they had emptied it
 * for any mailbox in an older version, it is off instead. Once switched it is theirs, and those
 * lines are not read again.
 */
export function settleMailSignature() {
  if (settings().mailSignature === null && emptiedLine()) updateSettings({ mailSignature: false })
}
