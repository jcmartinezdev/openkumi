// What the settings are made of, by name: their pages, and every setting their search can find. The
// settings' own search (Settings.tsx) and the window's search (Palette.tsx) both find settings here.
import { MAIL_LINE_SWITCH } from '@openkumi/client/approvals'
import { t, tx } from '@openkumi/client/i18n'
import { desktopState } from './desktop'
import type { Icon } from './Icon'
import { pointAt } from './settingsUi'
import { openSettings, stateNow } from './store'

export type PageId = 'profile' | 'general' | 'appearance' | 'chat' | 'providers' | 'bots' | 'superpowers' | 'prompt' | 'browser' | 'environments' | 'connect' | 'advanced' | 'privacy' | 'about'
export type IconName = Parameters<typeof Icon>[0]['name']

export const PAGES: Record<PageId, { label: string; icon: IconName }> = {
  profile: { label: t('Profile & devices'), icon: 'person' },
  general: { label: t('General'), icon: 'sliders' },
  appearance: { label: t('Appearance'), icon: 'sun' },
  chat: { label: t('Chat'), icon: 'message' },
  providers: { label: t('Providers'), icon: 'cpu' },
  bots: { label: t('Bots'), icon: 'bot' },
  superpowers: { label: t('Superpowers'), icon: 'sparkles' },
  prompt: { label: t('Master prompt'), icon: 'compass' },
  browser: { label: t('Browser'), icon: 'globe' },
  environments: { label: t('Environments'), icon: 'monitor' },
  connect: { label: 'Connect', icon: 'link' },
  advanced: { label: t('Advanced'), icon: 'wrench' },
  privacy: { label: t('Privacy'), icon: 'eye' },
  about: { label: t('About'), icon: 'info' },
}

/**
 * Whether a page is there to open. Connect's is only in the app on the computer that runs the bots,
 * and only when a setting names the service or that computer is registered with it (Connect.tsx):
 * otherwise nothing of it shows anywhere.
 */
export const offered = (page: PageId) => page !== 'connect' || (!!desktopState().connection?.local && !!stateNow().about.connect)

/**
 * Every setting the search can find: the page it is on, the row to bring into view, and what it is
 * called. `also` is more words it is found by, in the language in use.
 */
export const SEARCH: { page: PageId; id: string; title: string; also?: string; sub?: string }[] = [
  { page: 'profile', id: 'person', title: t('Profile'), also: tx('search words', 'person people name rename remove users family share accounts profiles someone else whose switch') },
  { page: 'profile', id: 'lan', title: t('Let other devices connect'), also: tx('search words', 'lan remote network access sharing computers phone') },
  { page: 'profile', id: 'pair', title: t('Pair a device'), also: tx('search words', 'code link token access connect computer phone qr') },
  { page: 'profile', id: 'paired-computers', title: t('Paired devices'), also: tx('search words', 'remove revoke computers phones access') },
  { page: 'general', id: 'default-provider', title: t('New bots run on'), also: tx('search words', 'default provider model') },
  { page: 'general', id: 'default-web-search', title: t('Web search for new bots') },
  { page: 'general', id: 'default-show-browser', title: t('Show the browser window for new bots'), also: tx('search words', 'headless') },
  { page: 'general', id: 'bot-order', title: t('Order of the bots'), also: tx('search words', 'sort sidebar list arrange drag last message recent created manual') },
  { page: 'general', id: 'mail-signature', title: MAIL_LINE_SWITCH.name, also: tx('search words', 'email mail signature line end footer sent with openkumi ai assistant written gmail icloud') },
  { page: 'general', id: 'confirm-delete', title: t('Confirm before deleting a conversation'), also: tx('search words', 'chat') },
  { page: 'general', id: 'notifications', title: t('Notify me when a bot needs me'), also: tx('search words', 'notification alert banner needs you read this attention dock badge new unread') },
  { page: 'appearance', id: 'language', title: t('Language'), also: tx('search words', 'language idioma español english spanish sprache deutsch german langue français french português portuguese translation') },
  { page: 'appearance', id: 'mode', title: t('Light or dark'), also: tx('search words', 'dark light mode') },
  { page: 'appearance', id: 'theme', title: t('Theme'), also: tx('search words', 'colour color accent palette') },
  { page: 'appearance', id: 'bot-colors', title: t('Bots in their own colour'), also: tx('search words', 'mascot colour color conversation') },
  { page: 'appearance', id: 'font', title: t('Font'), also: tx('search words', 'typeface rounded serif monospace') },
  { page: 'appearance', id: 'text-size', title: t('Message text size'), also: tx('search words', 'font') },
  { page: 'appearance', id: 'wide', title: t('Wide conversation'), also: tx('search words', 'width') },
  { page: 'appearance', id: 'motion', title: t('Mascots move'), also: tx('search words', 'animation motion blink') },
  { page: 'chat', id: 'screen-shortcut', title: t('Ask about the screen'), also: t('Global shortcut') },
  { page: 'chat', id: 'enter-sends', title: t('Enter sends the message'), also: tx('search words', 'keyboard shortcut newline') },
  { page: 'chat', id: 'suggestions', title: t('Suggestions in a new chat') },
  { page: 'chat', id: 'expand-steps', title: t('Show the details of each step'), also: tx('search words', 'tool calls thoughts activity') },
  { page: 'providers', id: 'provider-codex', sub: 'codex', title: 'Codex', also: tx('search words', 'openai chatgpt plan program path sign in') },
  { page: 'providers', id: 'provider-grok', sub: 'grok', title: 'Grok', also: tx('search words', 'xai grok build plan program path sign in') },
  { page: 'providers', id: 'provider-antigravity', sub: 'antigravity', title: 'Antigravity', also: tx('search words', 'google gemini agy ai pro ultra plan program path sign in') },
  { page: 'providers', id: 'provider-local', sub: 'local', title: t('Local models'), also: tx('search words', 'ollama lm studio offline private free') },
  { page: 'providers', id: 'provider-claude-code', sub: 'claude-code', title: 'Claude Code', also: tx('search words', 'anthropic claude plan program path sign in') },
  { page: 'providers', id: 'provider-opencode', sub: 'opencode', title: 'OpenCode', also: tx('search words', 'opencode auth login sign in model cli program path plan api') },
  { page: 'providers', id: 'provider-openai-compatible', sub: 'openai-compatible', title: t('Other models'), also: tx('search words', 'api key base url ollama openrouter') },
  { page: 'bots', id: 'bots', title: t('Bots'), also: tx('search words', 'rules model delete new bot workspace files memory instructions agents.md changes history secrets vault api keys passwords tokens hide hidden sidebar proactive updates unasked reminders check in keeping an eye on how often looks') },
  { page: 'bots', id: 'bot-messages', title: t('Bots can message each other'), also: tx('search words', 'messages between bots talk work together pass hand over') },
  { page: 'prompt', id: 'team', title: t('What each bot is for'), also: tx('search words', 'description team hand over handoff delegate other bots') },
  { page: 'prompt', id: 'told', title: t('What a bot is told'), also: tx('search words', 'master prompt system prompt principles instructions behaviour behavior all bots preview read') },
  { page: 'browser', id: 'browser-program', title: t('Browser program'), also: tx('search words', 'chrome edge chromium') },
  { page: 'browser', id: 'browser-panel', title: t('Open the panel when a bot starts browsing') },
  { page: 'browser', id: 'browsers-running', title: t('Browsers running now'), also: tx('search words', 'stop') },
  { page: 'superpowers', id: 'superpowers', title: t('Superpowers'), also: tx('search words', 'plugins skills apps tools productivity work creative marketing travel everyday home notion linear atlassian jira confluence todoist granola otter readwise typefully evernote clickup miro fathom tldv attio folk pocketsmith webflow wix jotform klaviyo posthog sentry t3 code coding agents pandadoc canva design graphics presentations ticktick sunsama calendly scheduling fastmail superhuman email withings health raindrop bookmarks trello craft plaud recordings youtube transcripts transcriptapi you.com search runway higgsfield video images cloudinary apify scraping apollo sales leads buffer kit mailerlite newsletters semrush ahrefs keywords typeform intercom help scout support supabase cloudflare netlify deploys zapier slack outlook google sheets dropbox hubspot homey smart home lights heating crm forms analytics websites meetings finance documents errors weather exchange rates currency holidays watch seo social posts launch landing pages competitors sign in') },
  { page: 'environments', id: 'local-environment', title: t('Local environment'), also: tx('search words', 'run on this computer server') },
  { page: 'environments', id: 'login-item', title: t('Open at login'), also: tx('search words', 'startup start automatically restart reboot login items launch') },
  { page: 'environments', id: 'remote-environments', title: t('Other computers'), also: tx('search words', 'remote environments add another computer connect server lan') },
  { page: 'connect', id: 'connect', title: 'Connect', also: tx('search words', 'openkumi connect register unregister account sign in invite people admin group code') },
  { page: 'connect', id: 'connect-told', title: t('What the service is told'), also: tx('search words', 'openkumi connect privacy data sent report') },
  { page: 'advanced', id: 'max-steps', title: t('Steps per turn'), also: tx('search words', 'limit') },
  { page: 'advanced', id: 'max-subagents', title: t('Subagents at once'), also: tx('search words', 'limit parallel') },
  { page: 'advanced', id: 'max-depth', title: t('Subagent levels'), also: tx('search words', 'depth nested') },
  { page: 'advanced', id: 'instructions-limit', title: t('Size of a bot’s own instructions'), also: tx('search words', 'agents.md limit') },
  { page: 'advanced', id: 'history-limit', title: t('Length of a conversation'), also: tx('search words', 'context window summary tokens history') },
  { page: 'advanced', id: 'debug-engines', title: t('Log what the engines print'), also: tx('search words', 'debug troubleshooting') },
  { page: 'advanced', id: 'data-folder', title: t('Data folder'), also: tx('search words', 'files location') },
  { page: 'advanced', id: 'delete-chats', title: t('Delete all conversations'), also: tx('search words', 'chats history') },
  { page: 'privacy', id: 'telemetry', title: t('Send how OpenKumi is used and what goes wrong'), also: tx('search words', 'telemetry analytics usage errors crash reports tracking data posthog privacy id') },
  { page: 'about', id: 'version', title: t('Version') },
  { page: 'about', id: 'beta', title: t('Beta'), also: tx('search words', 'early preview test report problem bug issue feedback github') },
  { page: 'about', id: 'app-update', title: t('Updates'), also: tx('search words', 'update check new version restart upgrade download app server') },
  { page: 'about', id: 'server-auto-update', title: t('Update by itself'), also: tx('search words', 'automatic auto update server upgrade') },
]

export type SettingFound = (typeof SEARCH)[number]

/** The settings that have every word: in their name, the words they are also found by, or their page's name. */
export function findSettings(words: string[]): SettingFound[] {
  return SEARCH.filter((s) => offered(s.page) && words.every((w) => `${s.title} ${s.also ?? ''} ${PAGES[s.page].label}`.toLowerCase().includes(w)))
}

/** Opens the page a setting is on, with the setting in view and lit. */
export function goToSetting(result: SettingFound) {
  pointAt(result.id)
  // Some settings are on a part of their page that has an address of its own, such as one provider.
  openSettings(result.page, ...(result.sub ? [result.sub] : []))
  // The page may already be showing, in which case its rows do not mount again. One that is still
  // on its way (the settings were closed) lights its row itself as it mounts.
  requestAnimationFrame(() => {
    const row = document.getElementById(result.id)
    if (!row) return void setTimeout(() => pointAt(null), 2000)
    row.scrollIntoView({ block: 'center' })
    row.classList.add('found')
    pointAt(null)
  })
}
