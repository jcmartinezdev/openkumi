// Where the website's links go.
export const SITE_NAME = 'OpenKumi'
export const TAGLINE = 'Your own crew of AI bots'
export const DESCRIPTION =
  'OpenKumi is a free, open-source desktop app for AI bots that live on your computer, each with its own memory, its own signed-in browser and only the powers you give it. Runs on the Claude, ChatGPT or Grok plan you already have.'

export const GITHUB_URL = 'https://github.com/jcmartinezdev/openkumi'
/** OpenKumi's handle on X, for the shared-link cards (`twitter:site`). */
export const X_HANDLE = '@openkumi'
/**
 * Where OpenKumi posts, in the footer as a row of icons beside GitHub, and told to search engines
 * as the same OpenKumi (`sameAs`, pages/index.astro). `icon` is the drawing's name (components/Icon.astro).
 */
export const SOCIALS = [
  { name: 'YouTube', href: 'https://www.youtube.com/@openkumi', icon: 'youtube' },
  { name: 'X', href: 'https://x.com/openkumi', icon: 'x' },
  { name: 'LinkedIn', href: 'https://www.linkedin.com/company/openkumi/', icon: 'linkedin' },
] as const
/** The documentation, a site of its own (apps/docs). */
export const DOCS_URL = 'https://docs.openkumi.ai'
/** The newest release: every installer, for people who want another than the one the button gives. */
export const RELEASES_URL = `${GITHUB_URL}/releases/latest`
/**
 * The newest installer for a Mac, which has to be one with Apple silicon: OpenKumi is not made for
 * Intel Macs. Installers are named for what they run on and not for their version
 * (apps/desktop/scripts/dist.mjs), so this address always gives the newest.
 */
export const DOWNLOAD_URL = `${RELEASES_URL}/download/OpenKumi-mac-arm64.dmg`
/**
 * The iPhone app: the public link of its TestFlight beta (the group "Public beta",
 * docs/mobile-releases.md). It is not in the App Store while OpenKumi is an alpha.
 */
export const IPHONE_BETA_URL = 'https://testflight.apple.com/join/dvcBQvNu'
/**
 * The film on the front page, made from the app's screenshots and mascots by scripts/video.mjs
 * (`npm run video -w @openkumi/marketing`): an AV1 WebM for the browsers that play it, about half
 * the size, and an H.264 MP4 for the rest. `length` is said beside the button that plays it.
 */
export const FILM = { webm: '/film/openkumi.webm', mp4: '/film/openkumi.mp4', poster: '/film/poster.jpg', length: '0:55' }
/** What installs the server on a Mac or Linux computer that runs the bots with no app in front of it (public/install.sh). */
export const INSTALL_COMMAND = 'curl -fsSL https://openkumi.ai/install.sh | sh'

/** The address of one of the newest release's files. */
const file = (name: string) => `${RELEASES_URL}/download/${name}`

/**
 * The desktop app for each system, as the release names its installers. The first of each is the
 * one most people with that system need, and is what the page's main button gives them.
 * `usedByPeople` is false where the app has so far only been tried by the release's own check
 * (apps/desktop/scripts/try.mjs): the page says so. Set it once someone uses it there.
 */
export const DOWNLOADS = [
  {
    id: 'mac',
    name: 'Mac',
    needs: 'Apple silicon, macOS 12 or later',
    usedByPeople: true,
    files: [{ label: 'Apple silicon', href: file('OpenKumi-mac-arm64.dmg') }],
  },
  {
    id: 'windows',
    name: 'Windows',
    needs: 'Windows 10 or later',
    usedByPeople: false,
    files: [{ label: '64-bit', href: file('OpenKumi-win-x64.exe') }],
  },
  {
    id: 'linux',
    name: 'Linux',
    needs: 'An AppImage, which runs as it is',
    usedByPeople: false,
    files: [
      { label: 'x64', href: file('OpenKumi-linux-x86_64.AppImage') },
      { label: 'ARM', href: file('OpenKumi-linux-arm64.AppImage') },
    ],
  },
] as const
export const LICENSE_URL = `${GITHUB_URL}/blob/main/LICENSE`
/** Where to say what went wrong, which matters while OpenKumi is an alpha. */
export const ISSUES_URL = `${GITHUB_URL}/issues`

/** A line in one of the menu's lists: where it goes, what it is, and its tile. */
export interface MenuItem {
  href: string
  label: string
  /** What is there, in a line under the label. */
  line: string
  /** The name of its drawing (components/Icon.astro). */
  icon: string
  /** The colour of its tile. */
  color: string
}

/**
 * The Product menu: what the front page is about, a link for each part of it (the `id`s are on its
 * sections and cards, pages/index.astro), and the page on where data goes.
 */
export const PRODUCT_MENU: { title: string; items: MenuItem[] }[] = [
  {
    title: 'What your bots can do',
    items: [
      { href: '/#features', label: 'Superpowers', line: 'Mail, calendar, your home and a lot more apps', icon: 'bolt', color: 'var(--lemon)' },
      { href: '/#automations', label: 'Works while you’re away', line: 'At set times, or when something happens', icon: 'clock', color: 'var(--tang)' },
      { href: '/#browser', label: 'A browser of its own', line: 'Each bot stays signed in to the sites it uses', icon: 'browser', color: 'var(--sky)' },
      { href: '/#logins', label: 'Logins and keys', line: 'Saved logins and a vault, kept from the AI', icon: 'key', color: 'var(--berry)' },
    ],
  },
  {
    title: 'Where and how',
    items: [
      { href: '/#anywhere', label: 'Laptop, phone and car', line: 'Write or call from wherever you are', icon: 'phone', color: 'var(--peri)' },
      { href: '/#household', label: 'Everyone at home', line: 'Bots for each person, and channels to share', icon: 'house', color: 'var(--berry)' },
      { href: '/#models', label: 'Your plan, your models', line: 'Claude, ChatGPT, Grok, or a model on your computer', icon: 'chip', color: 'var(--cloud)' },
      { href: '/your-data', label: 'Where your data goes', line: 'What stays on your computer and what leaves it', icon: 'shield', color: 'var(--mint)' },
    ],
  },
]

/**
 * The Resources menu. Guides and comparisons join it by themselves once there is one to read
 * (layouts/Layout.astro), so the menu never leads to an empty page.
 */
export const RESOURCES_MENU: MenuItem[] = [
  { href: DOCS_URL, label: 'Docs', line: 'How every part works, and every setting', icon: 'docs', color: 'var(--sky)' },
  { href: '/#faq', label: 'FAQ', line: 'Short answers to the usual questions', icon: 'help', color: 'var(--lemon)' },
  { href: '/open-source', label: 'Open source', line: 'The license, the code, and what you may do', icon: 'scale', color: 'var(--mint)' },
  { href: ISSUES_URL, label: 'Report a problem', line: 'On GitHub, where it is fixed in the open', icon: 'bug', color: 'var(--berry)' },
]
export const GUIDES_ITEM: MenuItem = { href: '/guides', label: 'Guides', line: 'Set a bot up for a job, step by step', icon: 'book', color: 'var(--mint)' }

/** For how many days after a release the menu marks the changelog as having something new. */
export const NEW_FOR_DAYS = 7

/**
 * The company behind OpenKumi's website, its TestFlight beta and its usage reports, as its own
 * imprint and privacy pages give it (gotolcs.com). The imprint and the privacy policy say it.
 */
export const COMPANY = {
  name: 'goto LCS UG (haftungsbeschränkt)',
  address: ['Paul-Heyse-Straße 31 b', '80336 München', 'Germany'],
  director: 'Juan Cruz Martinez',
  /** For privacy questions and anything else. */
  email: 'contact@gotolcs.com',
  /** Where TestFlight testers send feedback (apps/mobile/scripts/testflight.mjs). */
  support: 'support@gotolcs.com',
  register: 'Amtsgericht München, HRB 259655',
  vat: 'DE335066751',
} as const
