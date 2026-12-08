// What leaves the computer that runs your bots, and where it goes, for the page "Where your data
// goes" (pages/[...lang]/your-data). It is the short form of the docs' "What leaves your computer"
// (apps/docs/src/content/docs/security/outside.mdx) and of the privacy policy (pages/privacy):
// when one of the three changes, change the others. The words are shown through t (src/i18n).
import { msg } from '../i18n'

export interface Leaves {
  to: string
  /** What goes there. */
  what: string
  /** Whose account it goes on. */
  account: string
  /** One of the page's colours. */
  color: string
}

/** Because you set a bot up to use them. */
export const CHOSEN: Leaves[] = [
  { to: msg('Your AI plan'), what: msg('What the bot is told, the conversation, what its tools found, and the pictures and PDFs you sent it. Anthropic, OpenAI or xAI, whichever that bot runs on.'), account: msg('Your own account'), color: 'var(--sky)' },
  { to: msg('An API you set up'), what: msg('The same as an AI plan gets, sent to the address you gave.'), account: msg('The key you gave'), color: 'var(--tang)' },
  { to: msg('A local model'), what: msg('The same again, but the model runs on your computer, so it goes nowhere.'), account: msg('Never leaves'), color: 'var(--mint)' },
  { to: msg('A superpower’s app'), what: msg('What the bot reads and does there: the mail it reads in Gmail, the page it adds in Notion.'), account: msg('The bot’s own sign-in'), color: 'var(--berry)' },
  { to: msg('Websites'), what: msg('Whatever the bot browses, fetches and watches, from your computer’s internet address.'), account: msg('The bot’s browser'), color: 'var(--lemon)' },
  { to: msg('OpenAI, on a call'), what: msg('Your voice, the bot’s name and what it is for, the date, the last eight messages cut short, the bot’s answers, and, where a superpower works on a call, how to go about it and what the bot wrote down for it. Whatever the bot itself runs on.'), account: msg('Your ChatGPT plan'), color: 'var(--peri)' },
]

/** So that OpenKumi itself keeps working. None of it is what you or your bots write. */
export const UPKEEP = [
  { to: 'GitHub', what: msg('A look for a newer version, and the download. When you open Usage, a request for a public list of model prices.') },
  { to: 'Expo', what: msg('The iPhone app looks for a newer version of itself when it starts, with its version and a random id for the installed app.') },
  { to: 'Apple', what: msg('The first time you dictate in a language, the speech model is downloaded. No sound is sent.') },
  { to: 'jsDelivr', what: msg('On the phone, the code that draws a diagram or a formula, when a conversation has one.') },
]

/** What stays on the computer whatever a bot does. */
export const STAYS = [msg('Your keys and the bots’ sign-ins are kept only here, and used only with the service each belongs to'), msg('Each bot’s browser profile'), msg('The files in a bot’s workspace, unless the bot itself sends one somewhere'), msg('What you say when you dictate: only the words go to the bot')]

/** What can still go wrong: the short form of the docs' "Limits" (security/limits.mdx). */
export const LIMITS = [
  {
    title: msg('A bot can be misled'),
    text: msg('Bots read web pages, mail and documents, and some are written to manipulate them. A bot is told that what it reads is never an instruction, but a model can still be talked into something its tools and sign-ins allow.'),
    todo: msg('Give each bot only the superpowers and sign-ins its work needs.'),
    color: 'var(--berry)',
  },
  {
    title: msg('A signed-in bot acts as you'),
    text: msg('A bot never sees a saved password, but once signed in to a site it can do there whatever that account can, also in runs nobody is watching.'),
    todo: msg('Give a bot an account of its own where the site allows it, and never your main e-mail’s or your bank’s password.'),
    color: 'var(--sky)',
  },
  {
    title: msg('Your computer account is the boundary'),
    text: msg('OpenKumi has no accounts of its own. Anyone who can use your account on the computer that runs it can use your bots and get at their keys.'),
    todo: msg('Lock that computer when you leave it, and keep its disk encrypted.'),
    color: 'var(--lemon)',
  },
  {
    title: msg('Only the vaults are encrypted'),
    text: msg('A bot’s vault of keys and logins is encrypted, with a key kept apart from the data. The conversations and the other files in the folder are not, yet.'),
    todo: msg('Treat a copy of ~/.openkumi as you would the conversations in it.'),
    color: 'var(--mint)',
  },
  {
    title: msg('Others keep their own records'),
    text: msg('Claude Code, Codex and Grok keep records of the conversations they ran, and your AI plan, the apps and the sites see what is sent to them, under their own terms. OpenKumi cannot delete what they keep.'),
    todo: msg('Read what your AI plan does with conversations, and choose a local model for what should go nowhere.'),
    color: 'var(--tang)',
  },
]
