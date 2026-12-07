// What it means that OpenKumi is open source, for someone using it at home, at work, in a product
// of their own or helping with it. The page at /open-source and its Markdown version
// (pages/open-source.md.ts) are both made from this. Bold, `code` and links are written as in
// Markdown, and shown with inline() (lib/articles). Each fact can be checked in the repository:
// change it here when the code changes.
import { GITHUB_URL, ISSUES_URL, LICENSE_URL } from './site'

export const TITLE = 'OpenKumi is open source. Here’s what that means for you'
export const DESCRIPTION = 'OpenKumi is free and open source under the MIT License. What that lets you do at home, at work or in a product, and where the code is on GitHub.'

/** The short answer under the title. It has to stand on its own: search engines and AI tools quote it. */
export const ANSWER =
  'You may use OpenKumi, change it, share it and sell it, at home or at work, as long as its copyright line and license go with every copy. All of it is on GitHub. The license covers OpenKumi itself: the AI plan your bots run on and the services they sign in to keep their own terms.'

const SECURITY_URL = `${GITHUB_URL}/security`
const DEVELOPMENT_URL = `${GITHUB_URL}/blob/main/docs/development.md`
const GITHUB_TERMS = 'https://docs.github.com/en/site-policy/github-terms/github-terms-of-service#6-contributions-under-repository-license'

/** The MIT License in plain words: the LICENSE file at the top of the repository. */
export const TERMS = [
  { title: 'You may', color: 'var(--mint)', text: 'Use OpenKumi for anything, at home or at work. Read and change the code, copy it and give it away, sell it or ship it inside something you sell, and put your own version under other terms.' },
  { title: 'You must', color: 'var(--sky)', text: 'Keep the copyright line and the license text with every copy, and with any large part of the code you take. The line is **Copyright (c) 2026 Juan Cruz Martinez**, who makes OpenKumi.' },
  { title: 'You get no warranty', color: 'var(--berry)', text: 'OpenKumi comes “as is”: if something goes wrong, those who made it are not liable for it. It is also an alpha, so expect rough edges.' },
]
export const TERMS_NOTE = `That is all of it: no fee, no registration, no limit on people or computers, and no duty to publish what you change. The [Open Source Initiative](https://opensource.org/license/mit) approves the MIT License, and this is a plain reading of it, not legal advice. For a decision that matters to your business, read [the license](${LICENSE_URL}) itself, or ask a lawyer.`

/** What it means, by who is asking. */
export const USES: { who: string; title: string; color: string; text: string[]; ticks?: string[]; link: { href: string; label: string } }[] = [
  {
    who: 'At home',
    title: 'Free, with nothing to sign up for',
    color: 'var(--mint)',
    text: [
      'There is no price, no paid version, no OpenKumi account and no OpenKumi cloud. You install it, and your bots live on your computer.',
      'What can cost money is the model your bots think with: a Claude, ChatGPT or Grok plan you already have, an API key, or nothing at all with a local model in Ollama or LM Studio.',
    ],
    link: { href: '/guides/set-up-your-first-bot', label: 'Set up your first bot' },
  },
  {
    who: 'At work',
    title: 'Allowed, with no fee or license key',
    color: 'var(--sky)',
    text: ['A business may install OpenKumi on as many computers as it wants, for as many people. What to check is outside OpenKumi’s license:'],
    ticks: [
      '**Your AI plan’s terms.** What a plan allows at work is for its provider to say, and OpenKumi does not change it.',
      '**Who shares a plan.** Everyone’s bots on one computer run on what that computer is signed in to: the same plans, and the same limits.',
      '**Where the data goes.** A bot’s conversation goes to the AI provider its owner chose, and a superpower talks to the service it is for.',
    ],
    link: { href: '/your-data', label: 'Where your data goes' },
  },
  {
    who: 'In your own product',
    title: 'Change it, sell it, ship your own',
    color: 'var(--lemon)',
    text: [
      'Build a product on OpenKumi, sell setting it up or looking after it, or offer a changed version, open or closed. The copyright line and the license go with what you ship: in its files, and in its About window, for example.',
      'Give your version a name of its own: the license is about the code, and says nothing about names. And point it at your own services, since a build made from the repository still takes its updates, usage reports and Google sign-in from OpenKumi’s.',
    ],
    link: { href: `${DEVELOPMENT_URL}#shipping-a-build-of-your-own`, label: 'Shipping a build of your own' },
  },
  {
    who: 'As a contributor',
    title: 'Send a change',
    color: 'var(--berry)',
    text: [
      `Issues and pull requests are welcome. What you send is shared under the same MIT License: [GitHub’s terms](${GITHUB_TERMS}) say so for any repository with a license, and there is nothing else to sign.`,
      `A change reaches \`main\` only through a pull request, once the **Run the tests** check has passed, and every commit in it has to be signed. A security problem is reported privately, on the [security page](${SECURITY_URL}), not in a public issue.`,
    ],
    link: { href: DEVELOPMENT_URL, label: 'Working on OpenKumi' },
  },
]

/** The repository's folders, as a reader would look for them. */
export const PARTS = [
  { folder: 'apps/desktop', what: 'The desktop app, for Mac, Windows and Linux.' },
  { folder: 'apps/server', what: 'The server that runs your bots: their conversations, memory, browser, superpowers and automations.' },
  { folder: 'apps/web', what: 'What you see in the desktop app’s window.' },
  { folder: 'apps/mobile', what: 'The iPhone app.' },
  { folder: 'packages/dictation', what: 'Dictation on a Mac and an iPhone, written down on the device itself.' },
  { folder: 'apps/docs', what: 'The documentation at docs.openkumi.ai.' },
  { folder: 'apps/marketing', what: 'This website, this page included.' },
]

/** What else the repository holds, besides the code. */
export const PLACES = [
  { name: 'Releases', href: `${GITHUB_URL}/releases`, color: 'var(--mint)', text: 'Every version’s installers and server archives. GitHub builds them from the code at that version’s tag, following `.github/workflows/release.yml`, and the Mac app is signed and then notarized by Apple.' },
  { name: 'Issues', href: ISSUES_URL, color: 'var(--lemon)', text: 'Where problems are reported and ideas asked for, and answered in the open.' },
  { name: 'Security', href: SECURITY_URL, color: 'var(--berry)', text: 'Where a security problem is reported privately, rather than in a public issue.' },
]

export const SOURCE_COMMANDS = [`git clone ${GITHUB_URL}.git`, 'cd openkumi', 'npm install', 'npm start']
export const SOURCE_NOTES = [
  'It needs Node.js 22.18 or later, and Xcode’s command line tools on a Mac.',
  'It keeps its data in `~/.openkumi-dev` and listens on port 4417, apart from an OpenKumi installed on the same computer.',
  'It sends no usage reports and does not ask to, unless `OPENKUMI_TELEMETRY_URL` names a place of your own to send them to.',
  'Signing in with a Google Account, for Gmail, Google Calendar and the other Google superpowers, needs a Google client of your own: the released app’s is not in the repository.',
]
export const SOURCE_MORE = { href: DEVELOPMENT_URL, label: 'Working on OpenKumi: the tests, and how a release is made' }

/** What is in the repository without being OpenKumi's own. */
export const NOT_OURS =
  'A few files in the repository keep the license they came with: the list of mail servers the Email superpower reads (`apps/server/src/mail/ispdb.json`) comes from Mozilla’s ISPDB, under the Mozilla Public License 2.0, and says so. And OpenKumi is built on other people’s open-source work, such as Electron, React and Expo, each under its own license.'

export const FAQ = [
  { question: 'Is OpenKumi free?', answer: 'Yes. There is no price, no paid version, no account to make and no OpenKumi cloud. What can cost money is the model your bots think with: a Claude, ChatGPT or Grok plan you already have, an API key, or nothing at all with a local model in Ollama or LM Studio.' },
  { question: 'Can I use OpenKumi for my business?', answer: 'Yes. The MIT License allows commercial use, with no fee, no license key and no limit on people or computers. What to check is outside OpenKumi: your AI plan’s terms for work use, and your company’s rules on which services may see its data.' },
  { question: 'Do I have to publish my changes?', answer: 'No. The MIT License does not ask for that. You may keep a changed version to yourself, or ship it as a closed product. Only the copyright line and the license have to go with it.' },
  { question: 'Is the iPhone app open source too?', answer: 'Yes. Its source is in the same repository, in `apps/mobile`, under the same license. The app itself is a public beta on TestFlight. To build and install your own copy you need an Apple developer account.' },
  { question: 'Does open source mean my bots’ data is public?', answer: 'No. The code is public, and what your bots keep is not: their memory, conversations and files are plain files on the computer that runs them. What leaves that computer, and to whom, is on [Where your data goes](/your-data), and the code is there to check it against.' },
  { question: 'Is there a warranty, or support?', answer: `No warranty: the license gives OpenKumi “as is”, and it is still an alpha. Help is the [documentation](https://docs.openkumi.ai) and the [issues on GitHub](${ISSUES_URL}), where problems are reported and answered in the open.` },
  { question: 'Who makes OpenKumi?', answer: 'Juan Cruz Martinez, whose name is on the copyright line. Anyone can report a problem or send a change on GitHub.' },
]
