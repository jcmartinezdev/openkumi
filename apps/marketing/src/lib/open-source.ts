// What it means that OpenKumi is open source, for someone using it at home, at work, in a product
// of their own or helping with it. The page at /open-source and its Markdown version
// (pages/[...lang]/open-source.md.ts) are both made from this. Bold, `code` and links are written as in
// Markdown, and shown with inline() (lib/articles). Each fact can be checked in the repository:
// change it here when the code changes. The words are in English, marked with `msg`, and put
// through `t` where they are shown (src/i18n); an address in them is a {value} from ADDRESSES.
import { inEveryLanguage, msg, words, type Language } from '../i18n'
import { GITHUB_URL, ISSUES_URL, LICENSE_URL } from './site'

export const TITLE = msg('OpenKumi is open source. Here’s what that means for you')
export const DESCRIPTION = msg('OpenKumi is free and open source under the MIT License. What that lets you do at home, at work or in a product, and where the code is on GitHub.')

/** The short answer under the title. It has to stand on its own: search engines and AI tools quote it. */
export const ANSWER = msg(
  'You may use OpenKumi, change it, share it and sell it, at home or at work, as long as its copyright line and license go with every copy. All of it is on GitHub. The license covers OpenKumi itself: the AI plan your bots run on and the services they sign in to keep their own terms.',
)

const SECURITY_URL = `${GITHUB_URL}/security`
const DEVELOPMENT_URL = `${GITHUB_URL}/blob/main/docs/development.md`
const GITHUB_TERMS = 'https://docs.github.com/en/site-policy/github-terms/github-terms-of-service#6-contributions-under-repository-license'

/** The addresses the words link to, by the name each has in them: `t(text, ADDRESSES)`. */
export const ADDRESSES = { license: LICENSE_URL, terms: GITHUB_TERMS, security: SECURITY_URL, issues: ISSUES_URL }

/**
 * A link's words on a page in `lang`. Where it opens something in English only (a guide, the
 * repository's documents), a page in another language says so.
 */
export function linkLabel(lang: Language, { href, label }: { href: string; label: string }): string {
  const { t } = words(lang)
  const everywhere = href.startsWith('/') && inEveryLanguage(href.replace(/[?#].*$/, '') || '/')
  return lang === 'en' || everywhere ? t(label) : t('{line} (in English)', { line: t(label) })
}

/** The MIT License in plain words: the LICENSE file at the top of the repository. */
export const TERMS = [
  { title: msg('You may'), color: 'var(--mint)', text: msg('Use OpenKumi for anything, at home or at work. Read and change the code, copy it and give it away, sell it or ship it inside something you sell, and put your own version under other terms.') },
  { title: msg('You must'), color: 'var(--sky)', text: msg('Keep the copyright line and the license text with every copy, and with any large part of the code you take. The line is **Copyright (c) 2026 Juan Cruz Martinez**, who makes OpenKumi.') },
  { title: msg('You get no warranty'), color: 'var(--berry)', text: msg('OpenKumi comes “as is”: if something goes wrong, those who made it are not liable for it. It is also an alpha, so expect rough edges.') },
]
export const TERMS_NOTE = msg('That is all of it: no fee, no registration, no limit on people or computers, and no duty to publish what you change. The [Open Source Initiative](https://opensource.org/license/mit) approves the MIT License, and this is a plain reading of it, not legal advice. For a decision that matters to your business, read [the license]({license}) itself, or ask a lawyer.')

/** What it means, by who is asking. */
export const USES: { who: string; title: string; color: string; text: string[]; ticks?: string[]; link: { href: string; label: string } }[] = [
  {
    who: msg('At home'),
    title: msg('Free, with nothing to sign up for'),
    color: 'var(--mint)',
    text: [
      msg('There is no price, no paid version, no OpenKumi account and no OpenKumi cloud. You install it, and your bots live on your computer.'),
      msg('What can cost money is the model your bots think with: a Claude, ChatGPT or Grok plan you already have, an API key, or nothing at all with a local model in Ollama or LM Studio.'),
    ],
    link: { href: '/guides/set-up-your-first-bot', label: msg('Set up your first bot') },
  },
  {
    who: msg('At work'),
    title: msg('Allowed, with no fee or license key'),
    color: 'var(--sky)',
    text: [msg('A business may install OpenKumi on as many computers as it wants, for as many people. What to check is outside OpenKumi’s license:')],
    ticks: [
      msg('**Your AI plan’s terms.** What a plan allows at work is for its provider to say, and OpenKumi does not change it.'),
      msg('**Who shares a plan.** Everyone’s bots on one computer run on what that computer is signed in to: the same plans, and the same limits.'),
      msg('**Where the data goes.** A bot’s conversation goes to the AI provider its owner chose, and a superpower talks to the service it is for.'),
    ],
    link: { href: '/your-data', label: msg('Where your data goes') },
  },
  {
    who: msg('In your own product'),
    title: msg('Change it, sell it, ship your own'),
    color: 'var(--lemon)',
    text: [
      msg('Build a product on OpenKumi, sell setting it up or looking after it, or offer a changed version, open or closed. The copyright line and the license go with what you ship: in its files, and in its About window, for example.'),
      msg('Give your version a name of its own: the license is about the code, and says nothing about names. And point it at your own services, since a build made from the repository still takes its updates, usage reports and Google sign-in from OpenKumi’s.'),
    ],
    link: { href: `${DEVELOPMENT_URL}#shipping-a-build-of-your-own`, label: msg('Shipping a build of your own') },
  },
  {
    who: msg('As a contributor'),
    title: msg('Send a change'),
    color: 'var(--berry)',
    text: [
      msg('Issues and pull requests are welcome. What you send is shared under the same MIT License: [GitHub’s terms]({terms}) say so for any repository with a license, and there is nothing else to sign.'),
      msg('A change reaches `main` only through a pull request, once the **Run the tests** check has passed, and every commit in it has to be signed. A security problem is reported privately, on the [security page]({security}), not in a public issue.'),
    ],
    link: { href: DEVELOPMENT_URL, label: msg('Working on OpenKumi') },
  },
]

/** The repository's folders, as a reader would look for them. */
export const PARTS = [
  { folder: 'apps/desktop', what: msg('The desktop app, for Mac, Windows and Linux.') },
  { folder: 'apps/server', what: msg('The server that runs your bots: their conversations, memory, browser, superpowers and automations.') },
  { folder: 'apps/web', what: msg('What you see in the desktop app’s window.') },
  { folder: 'apps/mobile', what: msg('The iPhone app.') },
  { folder: 'packages/dictation', what: msg('Dictation on a Mac and an iPhone, written down on the device itself.') },
  { folder: 'apps/docs', what: msg('The documentation at docs.openkumi.ai.') },
  { folder: 'apps/marketing', what: msg('This website, this page included.') },
]

/** What else the repository holds, besides the code. */
export const PLACES = [
  { name: msg('Releases'), href: `${GITHUB_URL}/releases`, color: 'var(--mint)', text: msg('Every version’s installers and server archives. GitHub builds them from the code at that version’s tag, following `.github/workflows/release.yml`, and the Mac app is signed and then notarized by Apple.') },
  { name: msg('Issues'), href: ISSUES_URL, color: 'var(--lemon)', text: msg('Where problems are reported and ideas asked for, and answered in the open.') },
  { name: msg('Security'), href: SECURITY_URL, color: 'var(--berry)', text: msg('Where a security problem is reported privately, rather than in a public issue.') },
]

export const SOURCE_COMMANDS = [`git clone ${GITHUB_URL}.git`, 'cd openkumi', 'npm install', 'npm start']
export const SOURCE_NOTES = [
  msg('It needs Node.js 22.18 or later, and Xcode’s command line tools on a Mac.'),
  msg('It keeps its data in `~/.openkumi-dev` and listens on port 4417, apart from an OpenKumi installed on the same computer.'),
  msg('It sends no usage reports and does not ask to, unless `OPENKUMI_TELEMETRY_URL` names a place of your own to send them to.'),
  msg('Signing in with a Google Account, for Gmail, Google Calendar and the other Google superpowers, needs a Google client of your own: the released app’s is not in the repository.'),
]
export const SOURCE_MORE = { href: DEVELOPMENT_URL, label: msg('Working on OpenKumi: the tests, and how a release is made') }

/** What is in the repository without being OpenKumi's own. */
export const NOT_OURS = msg(
  'A few files in the repository keep the license they came with: the list of mail servers the Email superpower reads (`apps/server/src/mail/ispdb.json`) comes from Mozilla’s ISPDB, under the Mozilla Public License 2.0, and says so. And OpenKumi is built on other people’s open-source work, such as Electron, React and Expo, each under its own license.',
)

export const FAQ = [
  { question: msg('Is OpenKumi free?'), answer: msg('Yes. There is no price, no paid version, no account to make and no OpenKumi cloud. What can cost money is the model your bots think with: a Claude, ChatGPT or Grok plan you already have, an API key, or nothing at all with a local model in Ollama or LM Studio.') },
  { question: msg('Can I use OpenKumi for my business?'), answer: msg('Yes. The MIT License allows commercial use, with no fee, no license key and no limit on people or computers. What to check is outside OpenKumi: your AI plan’s terms for work use, and your company’s rules on which services may see its data.') },
  { question: msg('Do I have to publish my changes?'), answer: msg('No. The MIT License does not ask for that. You may keep a changed version to yourself, or ship it as a closed product. Only the copyright line and the license have to go with it.') },
  { question: msg('Is the iPhone app open source too?'), answer: msg('Yes. Its source is in the same repository, in `apps/mobile`, under the same license. The app itself is a public beta on TestFlight. To build and install your own copy you need an Apple developer account.') },
  { question: msg('Does open source mean my bots’ data is public?'), answer: msg('No. The code is public, and what your bots keep is not: their memory, conversations and files are plain files on the computer that runs them. What leaves that computer, and to whom, is on [Where your data goes](/your-data), and the code is there to check it against.') },
  { question: msg('Is there a warranty, or support?'), answer: msg('No warranty: the license gives OpenKumi “as is”, and it is still an alpha. Help is the [documentation](https://docs.openkumi.ai) and the [issues on GitHub]({issues}), where problems are reported and answered in the open.') },
  { question: msg('Who makes OpenKumi?'), answer: msg('Juan Cruz Martinez, whose name is on the copyright line. Anyone can report a problem or send a change on GitHub.') },
]
