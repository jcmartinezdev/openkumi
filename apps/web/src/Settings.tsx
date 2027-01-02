// The settings: laid over the whole window, rail and all, with their sections down the left and one
// page of settings on the right. App-wide settings are kept by the environment; settings marked "this device" stay in the app.
import { Fragment, type ReactNode, useEffect, useRef, useState } from 'react'
import type { Bot, PairedComputer, ProviderInfo, Settings } from '@openkumi/shared'
import { SCREEN_KEYS } from '@openkumi/shared/desktop'
import type { EnvironmentReport, EnvironmentStatus, LocalEnvironment, RemoteEnvironment } from '@openkumi/shared/desktop'
import { shownName, typedName } from '@openkumi/shared/people'
import { BETA_NOTE, ISSUES_URL } from '@openkumi/shared/beta'
import { type Answer, KIND_NAMES, kindOf, ordered } from '@openkumi/client/addresses'
import { BOT_SORTS, botById, useBotOrder } from '@openkumi/client/bots'
import { MAIL_LINE_SWITCH } from '@openkumi/client/approvals'
import { pairingLink } from '@openkumi/client/pair'
import { setDisplayName, useHasChannels, usePeople } from '@openkumi/client/channels'
import { type BotSub, BotPage, SUBS, TABS } from './BotPage'
import { LoginRow, RemoteLoginRow } from './LoginItem'
import { MasterPrompt } from './MasterPrompt'
import { PAGES, type PageId, type SettingFound, findSettings, goToSetting, offered } from './settingsSearch'
import { Providers } from './Providers'
import { ConnectPage, SignInRow, WaitingPlaces, useCanSignIn, useSignIn } from './Connect'
import { desktop, reason, useDesktop } from './desktop'
import { Icon } from './Icon'
import { PREF_DEFAULTS, type Prefs, setPrefs, usePrefs } from './prefs'
import { LANGUAGES, type Language, locale, richText, t } from '@openkumi/client/i18n'
import { chooseLanguage, chosenLanguage, systemLanguage } from './language'
import { handNow, note } from '@openkumi/client/telemetry'
import { CopyButton, Field, Page, Pick, Qr, Row, Section, Switch, onServer, usePref, useSetting } from './settingsUi'
import { api, closeSettings, navigate, openSettings, saveSettings, useStore } from './store'
import { SuperpowerCatalog, SuperpowerPage } from './Superpowers'
import { Avatar, Switcher, useShowing } from './Switcher'
import { PrivacyPage } from './Telemetry'
import { UpdateArrow, UpdatesSection } from './Updates'
import { BotHead } from './Mascot'
import { ConversationSample, FontPicker, ModePicker, ThemeEditor, ThemePicker, newDraft, radioKeys, tabStop } from './Themes'

/**
 * First the pages of the person picked at the top, which their own server keeps: they change with
 * whoever is picked. Then this app's own, the same whoever is picked.
 */
const NAV: { heading: 'person' | 'app'; pages: PageId[] }[] = [
  { heading: 'person', pages: ['profile', 'general', 'providers', 'bots', 'superpowers', 'prompt', 'browser', 'advanced', 'privacy'] },
  // Connect's page is only there where OpenKumi Connect is set up, in the app on the computer itself (`offered`).
  { heading: 'app', pages: ['appearance', 'chat', 'environments', 'connect', 'about'] },
]
const THIS_APP = t('This app')
/** Whether a page is about the person picked at the top. */
const theirs = (page: PageId) => NAV[0].pages.includes(page)

/** The settings each page's "Restore defaults" puts back. */
const RESTORE: Partial<Record<PageId, { settings?: (keyof Settings)[]; prefs?: (keyof Prefs)[] }>> = {
  // The order chosen for the bots goes back; the owner's own order is kept for when it is chosen again.
  general: { settings: ['botSort', 'defaultProvider', 'defaultWebSearch', 'defaultShowBrowser'], prefs: ['confirmDelete', 'notifications'] },
  appearance: { prefs: ['theme', 'palette', 'ownPalette', 'botColors', 'font', 'textSize', 'wide', 'motion'] },
  chat: { prefs: ['enterSends', 'suggestions', 'expandSteps'] },
  browser: { settings: ['browserChannel'], prefs: ['autoOpenBrowser'] },
  advanced: { settings: ['maxSteps', 'maxSubagents', 'maxDepth', 'instructionsLimit', 'historyLimit', 'debugEngines'] },
}

function RestoreDefaults({ page }: { page: PageId }) {
  const settings = useStore((s) => s.settings)
  const defaults = useStore((s) => s.defaults)
  const prefs = usePrefs()
  const keys = RESTORE[page]
  if (!keys) return null
  const changedSettings = (keys.settings ?? []).filter((k) => JSON.stringify(settings[k]) !== JSON.stringify(defaults[k]))
  const changedPrefs = (keys.prefs ?? []).filter((k) => prefs[k] !== PREF_DEFAULTS[k])
  const restore = () => {
    if (changedSettings.length) void saveSettings(Object.fromEntries(changedSettings.map((k) => [k, defaults[k]]))).catch((e) => alert(e.message))
    if (changedPrefs.length) setPrefs(Object.fromEntries(changedPrefs.map((k) => [k, PREF_DEFAULTS[k]])))
  }
  return (
    <button className="ghost set-restore" disabled={!changedSettings.length && !changedPrefs.length} onClick={restore}>
      <Icon name="undo" size={14} /> <span>{t('Restore defaults')}</span>
    </button>
  )
}

/**
 * The settings' own list, in the place of the bots' list beside the rail, which stays: their title
 * on the line of the window's buttons, the search, and the pages (with how many there are of what
 * some of them hold). Whose settings these are is the switcher's at the top of the rail, and their
 * pages' path says it. In a narrow window, where the rail is in a drawer, they are a strip of icons
 * of their own, with Back at its top, the switcher under it and the update arrow at its foot.
 */
function Nav({ page, openUpdates }: { page: PageId; openUpdates: () => void }) {
  const showing = useShowing()
  const [query, setQuery] = useState('')
  const words = query.toLowerCase().split(/\s+/).filter(Boolean)
  const results = words.length ? findSettings(words) : null
  const counts = useNavCounts()
  // Whether Connect's page is listed depends on what the environment's server says of itself.
  useStore((s) => s.about.connect)
  const nav = useRef<HTMLElement>(null)
  const leave = useRef<HTMLButtonElement>(null)
  // Opened from the rail, the keyboard stays there, beside them, as with any of its tabs. Opened
  // from what they now cover, it comes to them: to Back where that is the way out (a narrow
  // window), else to the page showing. Closed, they give it back to what had it, unless something
  // took it since.
  useEffect(() => {
    const before = document.activeElement instanceof HTMLElement ? document.activeElement : null
    const back = leave.current?.checkVisibility?.() ? leave.current : null
    if (back) back.focus()
    else if (!before?.closest('.rail, .set-view')) nav.current?.querySelector<HTMLElement>('.set-nav-item.active')?.focus()
    return () => {
      if (before?.isConnected && (!document.activeElement || document.activeElement === document.body)) before.focus()
    }
  }, [])
  const go = (result: SettingFound) => {
    setQuery('')
    goToSetting(result)
  }
  return (
    <nav ref={nav} className="set-nav" aria-label={t('Settings sections')}>
      {/* Their title, as the bots' list has; in a narrow window the way out instead. Escape does the same, and so does any tab of the rail. */}
      <div className="set-strip">
        <span className="panel-title set-title">{t('Settings')}</span>
        <button ref={leave} className="set-leave" title={t('Close settings')} aria-label={t('Close settings')} onClick={closeSettings}>
          <Icon name="chevron" size={15} />
          <span>{t('Back')}</span>
        </button>
      </div>
      <div className="set-nav-list">
        <label className="set-search">
          <Icon name="search" size={15} />
          <input
            type="text"
            value={query}
            placeholder={t('Search')}
            aria-label={t('Search settings')}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && results?.[0]) go(results[0])
              // Escape clears the search first; a second press closes the settings.
              if (e.key === 'Escape' && query) (e.stopPropagation(), setQuery(''))
            }}
          />
        </label>
        {/* Whose settings these are, in a narrow window, where the rail's switcher is in the drawer: most pages change with whoever is picked. */}
        <Switcher size={36} />
        {results ? (
          <div className="set-results">
            {results.map((r) => (
              <button key={r.id} className="set-nav-item" onClick={() => go(r)}>
                <span className="grow">{r.title}</span>
                <span className="faint">{PAGES[r.page].label}</span>
              </button>
            ))}
            {!results.length && <p className="faint">{t('No settings match.')}</p>}
          </div>
        ) : (
          NAV.map((group) => (
            <div key={group.heading} className="set-nav-group" role="group" aria-label={group.heading === 'person' ? showing.name : THIS_APP}>
              {group.heading === 'app' && <h3 aria-hidden>{THIS_APP}</h3>}
              {group.pages.filter(offered).map((id) => (
                <a key={id} className={`set-nav-item ${id === page ? 'active' : ''}`} href={`#/settings/${id}`} aria-current={id === page ? 'page' : undefined} title={PAGES[id].label}>
                  <Icon name={PAGES[id].icon} size={16} />
                  <span>{PAGES[id].label}</span>
                  {counts[id] === 'warn' ? <span className="set-nav-dot" aria-hidden /> : counts[id] ? <span className="set-nav-count" aria-hidden>{counts[id]}</span> : null}
                </a>
              ))}
            </div>
          ))
        )}
      </div>
      {/* The update arrow, in a narrow window: otherwise it is on the rail, over Settings. */}
      <div className="set-foot">
        <UpdateArrow open={openUpdates} />
      </div>
    </nav>
  )
}

/**
 * What the wide sidebar has room to say beside a page: the models connected (a dot while there is
 * none), the bots, and the superpowers any of them has.
 */
function useNavCounts(): Partial<Record<PageId, number | 'warn'>> {
  const providers = useStore((s) => s.providers.filter((p) => p.connected).length)
  const bots = useStore((s) => s.bots.length)
  const powers = useStore((s) => new Set(s.bots.flatMap((b) => b.superpowers ?? [])).size)
  return { providers: providers || 'warn', bots, superpowers: powers }
}

export function SettingsView({ path, newBot, openUpdates }: { path: string[]; newBot: () => void; openUpdates: () => void }) {
  // Whether Connect's page is there depends on what the environment's server says of itself.
  useStore((s) => s.about.connect)
  const page: PageId = path[0] in PAGES && offered(path[0] as PageId) ? (path[0] as PageId) : 'general'
  const showing = useShowing()
  const bots = useStore((s) => s.bots)
  const bot = page === 'bots' && path[1] ? botById(bots, path[1]) : undefined
  // A superpower's page, by the id in its address: the catalog that names it may still be on its way,
  // and the page is not drawn again when it comes. Opened from a bot's settings, it is about that bot.
  const power = page === 'superpowers' ? path[1] : undefined
  const botPower = bot && path[2] === 'superpowers' ? path[3] : undefined
  const powerName = useStore((s) => s.superpowers.find((p) => p.id === (power ?? botPower))?.name) ?? power ?? botPower
  // A page under a bot's Bot tab: its voice, what it keeps an eye on, or its looks.
  const botSub = bot && path[2] === 'bot' && path[3] && path[3] in SUBS ? (path[3] as BotSub) : undefined
  // Where the back button of a page under another one goes.
  const up = bot && (botPower || botSub) ? `#/settings/bots/${encodeURIComponent(bot.id)}/${botSub ? 'bot' : 'superpowers'}` : undefined

  // Escape closes the settings, unless a dialog on top of them is open (it closes itself).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !document.querySelector('.backdrop')) closeSettings()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  return (
    // Not modal: the rail beside them stays in reach, to leave them by.
    <div className="set-view" role="dialog" aria-label={t('Settings')}>
      <Nav page={page} openUpdates={openUpdates} />
      <div className="set-main">
        <header className={`set-head ${up ? 'has-back' : ''}`}>
          {up && <a className="button icon set-back" href={up} title={t('Back')} aria-label={t('Back')}><Icon name="back" size={16} /></a>}
          <nav className="crumbs" aria-label={t('Breadcrumb')}>
            <span className="crumb-root">{theirs(page) ? showing.name : THIS_APP}</span>
            <Icon name="chevron" size={12} />
            {bot || power ? <a href={`#/settings/${page}`}>{PAGES[page].label}</a> : <span aria-current="page">{PAGES[page].label}</span>}
            {(bot || power) && (
              <>
                <Icon name="chevron" size={12} />
                {botPower || botSub ? (
                  <a href={up}>{bot!.emoji} {bot!.name}</a>
                ) : (
                  <span aria-current="page">{bot ? `${bot.emoji} ${bot.name}` : powerName}</span>
                )}
              </>
            )}
            {(botPower || botSub) && (
              <>
                <Icon name="chevron" size={12} />
                <span aria-current="page">{botPower ? powerName : SUBS[botSub!]}</span>
              </>
            )}
          </nav>
          <span className="grow" />
          {!bot && <RestoreDefaults page={page} />}
          {bot && <button className="ghost set-restore" onClick={() => navigate(bot.id)}><Icon name="message" size={14} /> <span>{t('Open chat')}</span></button>}
        </header>
        {/* Keyed by page so each one starts scrolled to the top. */}
        <div className="set-body" key={bot ? `bot:${bot.id}${botPower ? `:${botPower}` : botSub ? `:${botSub}` : ''}` : power ? `superpower:${power}` : `${page}:${page === 'environments' ? (path[1] ?? '') : ''}`}>
          {page === 'profile' && <ProfilePage />}
          {page === 'general' && <General />}
          {page === 'appearance' && <Appearance />}
          {page === 'chat' && <ChatPage />}
          {page === 'providers' && <Providers selected={path[1]} />}
          {page === 'prompt' && <MasterPrompt />}
          {page === 'bots' && (path[1] ? <BotPage botId={bot?.id ?? path[1]} tab={TABS.find(([tab]) => tab === path[2])?.[0] ?? 'bot'} file={path.slice(3).join('/') || undefined} power={path[2] === 'superpowers' ? path[3] : undefined} sub={botSub} /> : <Bots newBot={newBot} />)}
          {page === 'superpowers' && (path[1] ? <SuperpowerPage id={path[1]} /> : <SuperpowerCatalog />)}
          {page === 'browser' && <BrowserPage />}
          {page === 'environments' && <Environments adding={path[1] === 'add'} />}
          {page === 'connect' && <ConnectPage />}
          {page === 'advanced' && <Advanced />}
          {page === 'privacy' && <PrivacyPage />}
          {page === 'about' && <AboutPage />}
        </div>
      </div>
    </div>
  )
}

const DeviceNote = () => <p className="set-intro">{t('These apply to this device only.')}</p>

/** What this computer is called in a title: "On this Mac", or "On this computer" elsewhere. */
const onThis = () => (/Mac/.test(navigator.platform) ? t('On this Mac') : t('On this computer'))

// ---- General

function General() {
  const providers = useStore((s) => s.providers)
  // The first bot is the main assistant.
  const main = useStore((s) => s.bots[0]?.name) ?? t('the main assistant')
  const runsOn = useSetting('defaultProvider')
  const webSearch = useSetting('defaultWebSearch')
  const showBrowser = useSetting('defaultShowBrowser')
  // Missing from an older server, which still keeps a line for each mailbox of each bot.
  const mailSignature = useStore((s) => s.settings.mailSignature)
  const confirmDelete = usePref('confirmDelete')
  const notifications = usePref('notifications')
  const usable = providers.filter((p) => (p.connected && p.enabled !== false) || p.id === runsOn.value)
  const order = useBotOrder()
  return (
    <Page>
      {order.choosable && (
        <Section title={t('Bots')}>
          <Row
            id="bot-order"
            title={t('Order of the bots')}
            description={t('How the sidebar lists them, and the phone app with it. In your own order, drag the bots in the sidebar to where you want them.')}
            reset={order.sort === 'created' ? undefined : () => void order.choose('created').catch((e) => alert(e.message))}
            control={<Pick label={t('Order of the bots')} value={order.sort} options={BOT_SORTS.map(([sort, name]) => [sort, t(name)] as const)} onChange={(sort) => void order.choose(sort).catch((e) => alert(e.message))} />}
          />
        </Section>
      )}
      <Section title={t('New bots')} note={t('What a new bot starts with. Each bot can be changed afterwards.')}>
        <Row
          id="default-provider"
          title={t('Run on')}
          description={t('Same as {main} gives it {main}’s model and reasoning effort too.', { main })}
          reset={runsOn.reset}
          control={<Pick label={t('New bots run on')} value={runsOn.value} options={[['', t('Same as {main}', { main })], ...usable.map((p) => [p.id, p.name] as const)]} onChange={runsOn.set} />}
        />
        <Row id="default-web-search" title={t('Web search')} description={t('New bots may use the model’s built-in web search.')} reset={webSearch.reset} control={<Switch label={t('Web search for new bots')} checked={webSearch.value} onChange={webSearch.set} />} />
        <Row
          id="default-show-browser"
          title={t('Show the browser window')}
          description={t('New bots open their browser on this computer’s desktop as well as in the app.')}
          reset={showBrowser.reset}
          control={<Switch label={t('Show the browser window for new bots')} checked={showBrowser.value} onChange={showBrowser.set} />}
        />
      </Section>
      {mailSignature !== undefined && (
        <Section title={MAIL_LINE_SWITCH.section}>
          <Row
            id="mail-signature"
            title={MAIL_LINE_SWITCH.name}
            description={mailSignature === false ? MAIL_LINE_SWITCH.off : MAIL_LINE_SWITCH.on}
            control={<Switch label={MAIL_LINE_SWITCH.name} checked={mailSignature !== false} onChange={(on) => void saveSettings({ mailSignature: on }).catch((e) => alert(e.message))} />}
          />
        </Section>
      )}
      <Section title={onThis()} note={t('Kept on this computer only. Your phone and your other computers have their own.')}>
        <Row
          id="notifications"
          title={t('Notify me when a bot needs me')}
          description={t('A notification when a bot waits for you, or has something you should read now, while OpenKumi is not in front. The app’s icon counts the bots with something for you either way.')}
          reset={notifications.reset}
          control={<Switch label={t('Notify me when a bot needs me')} checked={notifications.value} onChange={notifications.set} />}
        />
        <Row id="confirm-delete" title={t('Confirm before deleting a conversation')} description={t('Asked when you delete one of a bot’s earlier conversations.')} reset={confirmDelete.reset} control={<Switch label={t('Confirm before deleting a conversation')} checked={confirmDelete.value} onChange={confirmDelete.set} />} />
      </Section>
    </Page>
  )
}

// ---- Appearance

/**
 * Puts the app in a language, or back to the computer's (null). A server that keeps the language
 * its person reads OpenKumi in, and is there, is told first, before the window loads again: their bots write in it.
 */
async function switchLanguage(choice: Language | null, serverKeeps: boolean) {
  // A slow answer does not hold the switch up: the computer's own language never waits on the server.
  if (serverKeeps) await Promise.race([saveSettings({ language: choice ?? systemLanguage() }).catch(() => {}), new Promise((done) => setTimeout(done, 3000))])
  // Recorded, and handed to the server before the app starts again, for its makers to see which languages people pick.
  note({ event: 'language changed', from: chosenLanguage() ?? 'device', to: choice ?? 'device' })
  await Promise.race([handNow().catch(() => {}), new Promise((done) => setTimeout(done, 1500))])
  await chooseLanguage(choice)
}

function Appearance() {
  // Only a server that is there, and keeps the language, is told it.
  const serverKeeps = useStore((s) => s.connected && s.settings.language !== undefined)
  const textSize = usePref('textSize')
  const wide = usePref('wide')
  const botColors = usePref('botColors')
  const motion = usePref('motion')
  const font = usePref('font')
  const chosen = chosenLanguage()
  const system = LANGUAGES.find((l) => l.id === systemLanguage())!.name
  const [editing, setEditing] = useState<Parameters<typeof ThemeEditor>[0]['start'] | null>(null)
  return (
    <Page>
      <DeviceNote />
      <Section id="mode" title={t('Light or dark')} note={t('Follow the system setting, or always use one.')}>
        <ModePicker />
      </Section>
      <Section id="theme" title={t('Theme')} action={<button onClick={() => setEditing(newDraft())}><Icon name="plus" size={14} /> {t('New theme')}</button>}>
        <ThemePicker edit={setEditing} />
        <Row
          id="bot-colors"
          title={t('Bots in their own colour')}
          description={t('A bot’s conversation takes its mascot’s colour for buttons and your messages. The theme still sets the rest.')}
          reset={botColors.reset}
          control={<Switch label={t('Bots in their own colour')} checked={botColors.value} onChange={botColors.set} />}
        />
      </Section>
      <Section id="conversation" title={t('Conversation')}>
        <ConversationSample />
        <Row id="font" title={t('Font')} description={t('For messages. Menus and settings keep the app’s font.')} reset={font.reset} control={<FontPicker />} />
        <Row
          id="text-size"
          title={t('Message text size')}
          reset={textSize.reset}
          control={
            <div className="segmented" role="radiogroup" aria-label={t('Message text size')} onKeyDown={radioKeys}>
              {([['small', t('Small')], ['default', t('Default')], ['large', t('Large')]] as const).map(([value, label]) => (
                <button key={value} role="radio" aria-checked={textSize.value === value} tabIndex={tabStop(textSize.value === value, false)} className={textSize.value === value ? 'active' : ''} onClick={() => textSize.set(value)}>{label}</button>
              ))}
            </div>
          }
        />
        <Row id="wide" title={t('Wide conversation')} description={t('Let messages use more of a wide window.')} reset={wide.reset} control={<Switch label={t('Wide conversation')} checked={wide.value} onChange={wide.set} />} />
        <Row id="motion" title={t('Mascots move')} description={t('Bots blink now and then, and bob while they work.')} reset={motion.reset} control={<Switch label={t('Mascots move')} checked={motion.value} onChange={motion.set} />} />
      </Section>
      <Section title={t('Language')}>
        <Row
          id="language"
          title={t('Language')}
          description={t('Follow the computer’s language, or always use one. The window loads again in it.')}
          reset={chosen ? () => void switchLanguage(null, serverKeeps) : undefined}
          control={<Pick label={t('Language')} value={chosen ?? 'system'} options={[['system', t('System ({language})', { language: system })], ...LANGUAGES.map((l) => [l.id, l.name] as const)]} onChange={(v) => void switchLanguage(v === 'system' ? null : v, serverKeeps)} />}
        />
      </Section>
      {editing && <ThemeEditor start={editing} close={() => setEditing(null)} />}
    </Page>
  )
}

// ---- Chat

function ChatPage() {
  const { platform, screenKey } = useDesktop()
  const mac = platform === 'darwin'
  const enterSends = usePref('enterSends')
  const suggestions = usePref('suggestions')
  const expandSteps = usePref('expandSteps')
  return (
    <Page>
      <DeviceNote />
      <Section title={t('Composer')}>
        <Row
          id="enter-sends"
          title={t('Enter sends the message')}
          description={t('When off, Enter starts a new line and ⌘ or Ctrl with Enter sends.')}
          reset={enterSends.reset}
          control={<Switch label={t('Enter sends the message')} checked={enterSends.value} onChange={enterSends.set} />}
        />
        <Row id="suggestions" title={t('Suggestions in a new chat')} description={t('Offer a few example messages when a chat is empty.')} reset={suggestions.reset} control={<Switch label={t('Suggestions in a new chat')} checked={suggestions.value} onChange={suggestions.set} />} />
      </Section>
      {screenKey && (
        <Section title={t('Ask about the screen')}>
          <Row
            id="screen-shortcut"
            title={t('Global shortcut')}
            description={screenKey.taken ? t('This shortcut is unavailable. Pick another or use the View menu.') : t('Select part of your screen in any app. Only the area you send goes to the bot.')}
            control={<Pick label={t('Global shortcut')} value={screenKey.key} options={SCREEN_KEYS.map((key) => [key, key ? key.replace('CommandOrControl+', mac ? '⌘' : 'Ctrl+').replace('Alt+', mac ? '⌥' : 'Alt+').replace('Shift+', mac ? '⇧' : 'Shift+') : t('Off')] as const)} onChange={(key) => void desktop.screen.shortcut(key).catch((e) => alert(reason(e)))} />}
          />
        </Section>
      )}
      <Section title={t('Activity')}>
        <Row
          id="expand-steps"
          title={t('Show the details of each step')}
          description={t('Open how a bot got to each answer, with its tool calls and thoughts, instead of one line.')}
          reset={expandSteps.reset}
          control={<Switch label={t('Show the details of each step')} checked={expandSteps.value} onChange={expandSteps.set} />}
        />
      </Section>
    </Page>
  )
}

// ---- Providers

// ---- Bots

function Bots({ newBot }: { newBot: () => void }) {
  const bots = useStore((s) => s.bots)
  const providers = useStore((s) => s.providers)
  const messages = useSetting('botMessages')
  return (
    <Page>
      <p className="set-intro">{richText('Each bot is a folder with its own instructions, memory, files and browser. Open one to change its rules, model and superpowers. What all of them are told is under <a>Master prompt</a>.', { a: (s) => <a href="#/settings/prompt">{s}</a> })}</p>
      <Section title={t('Bots')} action={<button onClick={newBot}><Icon name="plus" size={14} /> {t('New bot')}</button>}>
        {bots.map((bot: Bot) => (
          <a key={bot.id} className="set-row set-link" id={bot.id === bots[0]?.id ? 'bots' : undefined} href={`#/settings/bots/${encodeURIComponent(bot.id)}`}>
            <div className="set-row-main">
              <BotHead bot={bot} />
              <div className="set-row-text">
                <h3>{bot.name}{bot.id === bots[0]?.id && <span className="pill" title={t('The first bot. It alone creates bots when you ask it to, and it can make, change and delete automations for every bot.')}>{t('Main assistant')}</span>}</h3>
                {bot.description && <p>{bot.description}</p>}
                <p>{t('Runs on {provider} · {count, plural, one {# superpower} other {# superpowers}}', { provider: providers.find((p) => p.id === bot.provider)?.name ?? bot.provider, count: bot.superpowers.length })}</p>
              </div>
              <Icon name="chevron" size={14} />
            </div>
          </a>
        ))}
        {!bots.length && <Row title={t('No bots yet')} description={t('Create one to get started.')} />}
      </Section>
      <Section title={t('Working together')}>
        <Row
          id="bot-messages"
          title={t('Bots can message each other')}
          description={t('A bot can write into another bot’s conversation, to pass it work or ask it for something; you see the message in both. Off, each bot works alone.')}
          reset={messages.reset}
          control={<Switch label={t('Bots can message each other')} checked={messages.value} onChange={messages.set} />}
        />
      </Section>
    </Page>
  )
}

// ---- Browser

function BrowserPage() {
  const program = useSetting('browserChannel')
  const autoOpen = usePref('autoOpenBrowser')
  const bots = useStore((s) => s.bots)
  const browsers = useStore((s) => s.browsers)
  const running = bots.filter((b) => browsers[b.id]?.running)
  /** How many windows a bot's browser has open (its tabs, from a server before windows). */
  const windows = (id: string) => browsers[id].windows?.length ?? browsers[id].tabs.length
  return (
    <Page>
      <Section title={t('Browser')}>
        <Row
          id="browser-program"
          title={t('Program')}
          description={t('Which browser the bots use. Every bot keeps its own profile and logins. Takes effect the next time a bot’s browser starts.')}
          reset={program.reset}
          control={<Pick label={t('Browser program')} value={program.value} options={[['chrome', 'Google Chrome'], ['msedge', 'Microsoft Edge'], ['chromium', t('Chromium (comes with OpenKumi)')]]} onChange={program.set} />}
        />
        <Row
          id="browser-panel"
          title={t('Show the browser when a bot starts browsing')}
          description={t('A small live view of the window the bot is using floats over the chat, from where it can go beside the chat or fill the window. A window where the bot asks for your help is always shown. This device only.')}
          reset={autoOpen.reset}
          control={<Switch label={t('Show the browser when a bot starts browsing')} checked={autoOpen.value} onChange={autoOpen.set} />}
        />
      </Section>
      <Section title={t('Running now')}>
        {running.map((bot, i) => (
          <Row
            key={bot.id}
            id={i === 0 ? 'browsers-running' : undefined}
            title={<><BotHead bot={bot} />{bot.name}</>}
            description={
              browsers[bot.id].headless
                ? t('{count, plural, one {# window} other {# windows}} open, out of sight.', { count: windows(bot.id) })
                : t('{count, plural, one {# window} other {# windows}} open, also on the desktop.', { count: windows(bot.id) })
            }
            control={<button onClick={() => api('POST', `/api/bots/${bot.id}/browser/stop`).catch((e) => alert(e.message))}>{t('Stop')}</button>}
          />
        ))}
        {!running.length && <Row id="browsers-running" title={t('No browser is running')} description={t('A bot’s browser starts when the bot needs it, or when you open its panel.')} />}
      </Section>
    </Page>
  )
}

// ---- Environments: where bots run. The local environment, which runs everyone's bots on this
// computer, and the other computers this app was paired with. Whose bots are shown is picked at the
// top of the settings; who else may use them is on that person's Profile & devices page.

const REMOTE_STATUS: Record<EnvironmentStatus, string> = {
  connected: t('Connected'),
  unreachable: t('Not reachable'),
  refused: t('No longer lets this computer in'),
  outdated: t('Runs an older OpenKumi, which has to be updated first'),
  newer: t('Runs a newer OpenKumi than this app, which has to be updated first'),
  off: t('Turned off'),
}
const ANSWERS: Record<Answer, string> = {
  ok: t('Answers'),
  refused: t('No longer lets this computer in'),
  other: t('Something else answers'),
  outdated: t('Runs an older OpenKumi'),
  newer: t('Runs a newer OpenKumi than this app'),
  unreachable: t('Not reachable from here'),
  blocked: t('Needs https'),
}
/** An address as it is shown: without the http:// that most of them start with. */
const shown = (url: string) => url.replace(/^http:\/\//, '')
const LOCAL_STATE: Record<LocalEnvironment['state'], string> = {
  off: t('Turned off. Bots only run in remote environments.'),
  starting: t('Starting OpenKumi on this computer…'),
  running: t('OpenKumi runs on this computer.'),
  failed: t('OpenKumi could not start on this computer.'),
}

function Environments({ adding }: { adding: boolean }) {
  return (
    <Page>
      <EnvironmentList adding={adding} />
    </Page>
  )
}

/**
 * The local environment and the remote ones. Part of the settings, and what the window shows while
 * there is nothing to connect to. `adding` opens the form for another computer at once.
 */
export function EnvironmentList({ adding: addingFirst = false }: { adding?: boolean }) {
  const app = useDesktop()
  const inUse = useStore((s) => s.address)
  const [statuses, setStatuses] = useState<Record<string, EnvironmentReport>>({})
  const [adding, setAdding] = useState(addingFirst)
  const [renaming, setRenaming] = useState<string | null>(null)
  /** The environment whose addresses are open below it. */
  const [opened, setOpened] = useState<string | null>(null)
  /** The environment whose field for another address is to get the cursor, asked for from its menu. */
  const [typing, setTyping] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  /** What an environment said when it was asked to update itself. */
  const [told, setTold] = useState('')
  /** Counts the times the environments were asked again by hand. */
  const [asked, setAsked] = useState(0)
  /** Signing in to OpenKumi Connect, where a setting names it: the first way to add one. */
  const canSignIn = useCanSignIn()
  const signing = useSignIn()
  // Whether each remote environment answers: asked when the page opens and when the list changes.
  const listed = JSON.stringify(app.environments)
  useEffect(() => {
    let current = true
    desktop.statuses().then((found) => current && setStatuses(found)).catch(() => {})
    return () => void (current = false)
  }, [listed, asked])

  /** Asks the app to change something. True when it worked. */
  const change = async (fn: () => Promise<void>) => {
    setError('')
    setBusy(true)
    try {
      await fn()
      return true
    } catch (e) {
      setError(reason(e))
      return false
    } finally {
      setBusy(false)
    }
  }

  const { local } = app
  const showing = (id: string) => app.current === id && <span className="pill good">{t('Showing now')}</span>
  return (
    <>
      {error && <div className="notice error">{error}</div>}
      {told && !error && <div className="notice">{told}</div>}
      <Section title={t('This computer')}>
        <Row
          id="local-environment"
          title={<>{t('Local environment')}{showing('local')}</>}
          description={LOCAL_STATE[local.state]}
          status={local.state === 'failed' ? local.error : local.state === 'running' && !local.startedHere ? t('It was started outside this app, so it keeps running when the app quits.') : undefined}
          control={
            <>
              {local.state === 'failed' && <button disabled={busy} onClick={() => change(() => desktop.retry())}>{t('Try again')}</button>}
              {local.enabled && app.current !== 'local' && <button onClick={() => change(() => desktop.open('local'))}>{t('Open')}</button>}
              <Switch label={t('Local environment')} checked={local.enabled} disabled={busy} onChange={(on) => change(() => desktop.setLocal(on))} />
            </>
          }
        />
        {/* Only a computer that runs bots has them to start at login. */}
        {local.enabled && <LoginRow startedHere={local.startedHere} />}
      </Section>

      <Section title={t('Other computers')} action={<button className="ghost" onClick={() => setAdding(!adding)}><Icon name="plus" size={14} /> {t('Add environment')}</button>}>
        {/* The form stays open when the link was not accepted, so it can be corrected. */}
        {adding && canSignIn && (
          <>
            <SignInRow signing={signing} />
            <Row title={t('Or use a pairing code')} description={t('With the address and the code that computer shows under Settings, Profile & devices, “Pair a device”.')} />
          </>
        )}
        {adding && <AddEnvironment add={(input) => change(() => desktop.add(input)).then((added) => added && setAdding(false))} busy={busy} focus={!canSignIn} />}
        {app.environments.map((environment, i) => {
          const report = statuses[environment.id]
          // The address the window uses, for the one it shows; for the others, the one it would use.
          const via = app.current === environment.id ? inUse : ordered(environment.addresses).find((url) => report?.addresses[url] === 'ok')
          const count = environment.addresses.length
          return (
            <Fragment key={environment.id}>
              <Row
                id={i === 0 ? 'remote-environments' : undefined}
                title={
                  renaming === environment.id ? (
                    <Field label={t('Name')} value={environment.name} onCommit={(name) => change(() => desktop.update(environment.id, { name })).then(() => setRenaming(null))} />
                  ) : (
                    <><Icon name="monitor" size={15} />{environment.name}{showing(environment.id)}</>
                  )
                }
                description={
                  <>
                    {!environment.enabled ? REMOTE_STATUS.off : report ? REMOTE_STATUS[report.status] : t('Checking…')}
                    {environment.enabled && report?.version && report.status !== 'connected' && <> ({report.version})</>}
                    {environment.enabled && via && <> · {richText('via {kind} · {address}', { kind: t(KIND_NAMES[kindOf(via)]), address: <span className="mono">{shown(via)}</span> })}</>}
                  </>
                }
                control={
                  <>
                    <button className="ghost" aria-expanded={opened === environment.id} onClick={() => setOpened(opened === environment.id ? null : environment.id)}>
                      {t('{count, plural, one {# address} other {# addresses}}', { count })}
                    </button>
                    {environment.enabled && report?.canUpdate && desktop.updateEnvironment && (
                      <button
                        disabled={busy}
                        onClick={() =>
                          change(async () => {
                            setTold('')
                            setTold(await desktop.updateEnvironment!(environment.id))
                            // It needs a moment to start again; then the list is asked afresh.
                            setTimeout(() => setAsked((n) => n + 1), 8000)
                          })
                        }
                      >
                        {t('Update it')}
                      </button>
                    )}
                    {environment.enabled && report?.status === 'newer' && app.update && app.update.state !== 'unsupported' && <button onClick={() => (void desktop.checkForUpdate?.(), openSettings('about'))}>{t('Update this app')}</button>}
                    {environment.enabled && app.current !== environment.id && <button onClick={() => change(() => desktop.open(environment.id))}>{t('Open')}</button>}
                    <Switch label={t('Use {name}', { name: environment.name })} checked={environment.enabled} disabled={busy} onChange={(enabled) => change(() => desktop.update(environment.id, { enabled }))} />
                    <details className="set-menu">
                      <summary className="icon" title={t('More')} aria-label={t('More for {name}', { name: environment.name })}><Icon name="more" /></summary>
                      <div className="set-menu-items">
                        <button onClick={(e) => (e.currentTarget.closest('details')!.removeAttribute('open'), setRenaming(environment.id))}>{t('Rename')}</button>
                        <button onClick={(e) => (e.currentTarget.closest('details')!.removeAttribute('open'), setOpened(environment.id), setTyping(environment.id))}>{t('Add address…')}</button>
                        <button className="danger" onClick={() => change(() => desktop.remove(environment.id))}>{t('Remove')}</button>
                      </div>
                    </details>
                  </>
                }
              >
                {/* Only the environment the window shows is connected to: for the others, an address that answers is not in use. */}
                {opened === environment.id && <Addresses environment={environment} report={report} inUse={app.current === environment.id ? inUse : null} busy={busy} change={change} typing={typing === environment.id} typed={() => setTyping(null)} />}
              </Row>
              {/* Each computer opens at login or not on its own: this one's is changed through its server. */}
              {environment.enabled && report?.status === 'connected' && desktop.setEnvironmentLoginItem && <RemoteLoginRow environment={environment} report={report} refresh={() => setAsked((n) => n + 1)} />}
            </Fragment>
          )
        })}
        {canSignIn && <WaitingPlaces without={adding ? signing.found?.places : undefined} />}
        {!app.environments.length && !adding && !app.connect?.waiting.length && <Row id="remote-environments" title={t('No remote environments')} description={t('Add one to work with OpenKumi running on another computer on your network.')} />}
      </Section>
    </>
  )
}

/**
 * Where a remote environment can be reached, tried from the top: its home network, then Tailscale,
 * then the rest. It reports its home network addresses itself, and they are kept up to date by
 * themselves; anything else is an https address put in by hand. `typing` puts the cursor in the
 * field for another one (Add address… in the environment's menu), and `typed` says it is there.
 */
function Addresses({ environment, report, inUse, busy, change, typing, typed }: { environment: RemoteEnvironment; report?: EnvironmentReport; inUse: string | null; busy: boolean; change: (fn: () => Promise<void>) => Promise<boolean>; typing: boolean; typed: () => void }) {
  const [address, setAddress] = useState('')
  const [note, setNote] = useState('')
  const field = useRef<HTMLInputElement>(null)
  useEffect(() => {
    if (!typing) return
    field.current?.focus()
    typed()
  }, [typing])
  const add = async () => {
    setNote('')
    let checked = true
    const added = await change(async () => {
      checked = (await desktop.addAddress(environment.id, address)).checked
    })
    if (!added) return
    setAddress('')
    if (!checked) setNote(t('Added. Nothing answers there right now: it is sent this computer’s key only once it has shown it is {name}.', { name: environment.name }))
  }
  return (
    <div className="set-below set-links set-addresses">
      {ordered(environment.addresses).map((url) => {
        const found = environment.addresses.find((a) => a.url === url)?.found
        const answer = report?.addresses[url]
        return (
          <div key={url} className={url === inUse ? 'set-link-row in-use' : 'set-link-row'}>
            <span className="faint">{t(KIND_NAMES[kindOf(url)])}</span>
            <code>{shown(url)}</code>
            {url === inUse && <span className="pill good">{t('In use')}</span>}
            <span className="faint address-state">{[url !== inUse && answer && ANSWERS[answer], found && t('reported by it')].filter(Boolean).join(' · ')}</span>
            {!found && environment.addresses.length > 1 && <button className="ghost danger" disabled={busy} onClick={() => change(() => desktop.removeAddress(environment.id, url))}>{t('Remove')}</button>}
          </div>
        )
      })}
      <div className="set-link-row">
        <input ref={field} className="set-input wide" spellCheck={false} autoCapitalize="off" aria-label={t('Another address for {name}', { name: environment.name })} value={address} placeholder="https://mac-mini.tail1234.ts.net" onChange={(e) => setAddress(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && address.trim() && void add()} />
        <button disabled={busy || !address.trim()} onClick={() => void add()}>{t('Add address')}</button>
      </div>
      {note && <p className="faint">{note}</p>}
      {environment.signedIn && <p className="faint">{environment.signedIn.email ? t('Added by signing in as {email} on {date}.', { email: environment.signedIn.email, date: day(environment.signedIn.at) }) : t('Added by signing in on {date}.', { date: day(environment.signedIn.at) })}</p>}
      <p className="faint">{t('This computer’s key goes to an address only after whatever answers there has shown it is {name}. Plain http works only on the home network; anywhere else, Tailscale included, the address needs https.', { name: environment.name })}</p>
    </div>
  )
}

export function AddEnvironment({ add, busy, focus = true }: { add: (input: { address: string; code: string; name: string }) => void; busy: boolean; focus?: boolean }) {
  const [address, setAddress] = useState('')
  const [code, setCode] = useState('')
  const [name, setName] = useState('')
  const plain = { spellCheck: false, autoCapitalize: 'off', className: 'set-input wide' } as const
  return (
    <>
      <Row
        title={t('Address of the other computer')}
        description={t('On that computer, open Settings, go to Profile & devices, switch on “Let other devices connect” and choose “Pair a device”. It shows its address and a code.')}
        control={<input {...plain} autoFocus={focus} aria-label={t('Address of the other computer')} value={address} placeholder="192.168.1.20:4317" onChange={(e) => setAddress(e.target.value)} />}
      />
      <Row title={t('Pairing code')} description={t('Works once, for ten minutes. It is checked on both computers and never sent between them.')} control={<input {...plain} aria-label={t('Pairing code')} value={code} placeholder="ABCD-EFGH-JKMN" onChange={(e) => setCode(e.target.value)} />} />
      <Row title={t('Name')} description={t('What to call it here.')} control={<input {...plain} aria-label={t('Name')} value={name} placeholder={t('Optional, such as “Mac mini”')} onChange={(e) => setName(e.target.value)} />} />
      <Row title="" control={<button className="primary" disabled={busy || !address.trim() || !code.trim()} onClick={() => add({ address, code, name })}>{busy ? t('Pairing…') : t('Pair and add')}</button>} />
    </>
  )
}

interface AccessInfo {
  on: boolean
  port: number
  /** On the local network. */
  addresses: string[]
  computers: PairedComputer[]
}

const clock = (time: number) => new Date(time).toLocaleTimeString(locale(), { hour: 'numeric', minute: '2-digit' })

/** A pairing code with the addresses it is used at, and both as a picture for a phone to scan. Under it, what is to be known about it. */
function PairingCode({ code, port, addresses, children }: { code: string; port: number; addresses: string[]; children: ReactNode }) {
  return (
    <div className="set-below set-links">
      <div className="set-link-row">
        <span className="faint">{t('Code')}</span>
        <code className="pair-code">{code}</code>
        <CopyButton text={code} />
      </div>
      {addresses.map((ip) => (
        <div key={ip} className="set-link-row">
          <span className="faint">{t('Address')}</span>
          <code>{ip}:{port}</code>
          <CopyButton text={`${ip}:${port}`} />
        </div>
      ))}
      {!addresses.length && <p className="faint">{t('This computer is not connected to a network right now.')}</p>}
      {addresses[0] && (
        <div className="pair-qr">
          <Qr text={pairingLink(`${addresses[0]}:${port}`, code)} label={t('Pairing code as a QR code')} />
          <p className="faint">{t('On a phone, open the OpenKumi app and choose “Scan the code”. It carries the address and the code, so there is nothing to type.')}</p>
        </div>
      )}
      <p className="faint">{children}</p>
    </div>
  )
}

const day = (time: number) => new Date(time).toLocaleDateString(locale(), { day: 'numeric', month: 'short', year: 'numeric' })

// ---- Profile & devices: the person picked at the top, and the computers and phones that use their bots.

/**
 * Whose bots these are, by the name they have on the computer that runs them, and the devices
 * that use them. People are renamed and removed at that computer, by the app that runs everyone's
 * servers there (apps/desktop/src/people.ts); their devices are paired by their own server.
 */
function ProfilePage() {
  const app = useDesktop()
  const { local } = app
  const about = useStore((s) => s.about)
  const loaded = useStore((s) => s.loaded)
  const showing = useShowing()
  const here = !!app.connection?.local
  // Their name on this computer, which is also their folder's.
  const person = here ? (app.connection?.person ?? about.person) : about.person
  const first = here && person === local.first
  const manage = here && !!person && local.startedHere && !!desktop.people
  const [renaming, setRenaming] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const hasChannels = useHasChannels()
  const people = usePeople()
  const displayName = people.find((p) => p.name === about.person)?.display ?? ''
  /** Asks the app to change something. True when it worked. */
  const change = async (work: () => Promise<unknown>) => {
    setError('')
    setBusy(true)
    try {
      await work()
      return true
    } catch (e) {
      setError(reason(e))
      return false
    } finally {
      setBusy(false)
    }
  }
  return (
    <Page>
      {error && <div className="notice error">{error}</div>}
      <Section title={t('Profile')}>
        <Row
          id="person"
          title={
            renaming && person ? (
              <Field label={t('Name of {person}', { person })} value={person} onCommit={(to) => void change(() => desktop.people!.rename(person, typedName(to).replace(/-+$/, ''))).then(() => setRenaming(false))} />
            ) : (
              <><Avatar name={showing.name} size={22} />{showing.name}</>
            )
          }
          description={
            here ? (
              <>{person && <><span className="mono">{person}</span> · </>}{t('bots on this computer · port {port}', { port: about.port })}</>
            ) : (
              t('Bots on {where}, which this app is paired with', { where: showing.where })
            )
          }
          status={here && person && !local.startedHere ? t('OpenKumi was started outside this app on this computer, so people are added, renamed and removed there: “openkumi people” in a terminal.') : undefined}
          control={manage && !renaming && <button disabled={busy} onClick={() => setRenaming(true)}>{t('Rename')}</button>}
        />
        {/* The name channels show this person by; a server from before channels has none. */}
        {hasChannels && (
          <Row
            id="display-name"
            title={t('Display name')}
            description={person ? richText('Shown to the others here in channels. Your folder keeps its name: {folder}', { folder: <span className="mono">people/{person}</span> }) : t('Shown to the others here in channels')}
            control={<Field label={t('Display name')} value={displayName} placeholder={shownName(person ?? '')} onCommit={(name) => setDisplayName(name)} />}
          />
        )}
      </Section>
      {loaded && <Devices name={showing.name} />}
      {manage && !first && (
        <Section title={t('Remove')}>
          <Row
            id="remove-person"
            title={t('Remove {name} from this computer', { name: showing.name })}
            description={t('Their server stops, and the computers and phones paired with it lose it. What it held is kept in their folder on this computer. The app goes back to {name}’s bots.', { name: shownName(local.first ?? '') || t('the first person') })}
            control={<button className="danger" disabled={busy} onClick={() => void change(() => desktop.people!.remove(person!))}>{t('Remove')}</button>}
          />
        </Section>
      )}
    </Page>
  )
}

/** The computers and phones that use the bots shown, one at a time, each with a key of its own. `name` is whose bots they are. */
function Devices({ name }: { name: string }) {
  const lan = useSetting('lan')
  const about = useStore((s) => s.about)
  const connected = useStore((s) => s.connected)
  const [info, setInfo] = useState<AccessInfo | null>(null)
  const [pairing, setPairing] = useState<{ code: string; expiresAt: number } | null>(null)
  const [error, setError] = useState('')
  const local = !!useDesktop().connection?.local
  const on = about.lanForced || lan.value
  const load = () => api<AccessInfo>('GET', '/api/access').then(setInfo).catch((e) => setError(e.message))

  // Asked again after the server has switched over (the connection drops and comes back).
  useEffect(() => {
    if (connected) void load()
  }, [connected, lan.value])
  // While a code is waiting to be used, the list is watched for the device that uses it.
  useEffect(() => {
    if (!pairing) return
    const known = info?.computers.length ?? 0
    const watch = setInterval(async () => {
      const now = await api<AccessInfo>('GET', '/api/access').catch(() => null)
      if (now && now.computers.length > known) (setInfo(now), setPairing(null))
      else if (Date.now() > pairing.expiresAt) setPairing(null)
    }, 2000)
    return () => clearInterval(watch)
  }, [pairing])

  // Only at the computer that runs the bots: an app elsewhere would cut itself off.
  const toggle = (next: boolean) => lan.set(next)
  const run = (work: () => Promise<unknown>) => (setError(''), void work().catch((e) => setError(e.message)))
  const revoke = (computer: PairedComputer) => {
    if (!confirm(t('Stop letting “{name}” in? It is disconnected at once and has to be paired again to come back.', { name: computer.name }))) return
    run(async () => {
      await api('DELETE', `/api/computers/${computer.id}`)
      await load()
    })
  }

  return (
    <>
      {error && <div className="notice error">{error}</div>}
      <Section title={t('Devices')}>
        <Row
          id="lan"
          title={t('Let other devices connect')}
          description={t('{name}’s other computers and phone can use these bots once they are paired: on the same network, or from anywhere through an https address you put in front of this computer (Tailscale can give it one). On the local network the connection is not encrypted, so use it only on networks you trust.', { name })}
          status={
            about.lanForced
              ? t('OpenKumi was started with --lan, which keeps this on. Start it without that to control it here.')
              : !local
                ? t('Only the app on the computer that runs these bots switches this. This app needs it on to reach them.')
                : undefined
          }
          reset={about.lanForced || !local ? undefined : lan.reset && (() => toggle(false))}
          control={local ? <Switch label={t('Let other devices connect')} checked={on} disabled={about.lanForced} onChange={toggle} /> : <span className="set-fact">{on ? t('On') : t('Off')}</span>}
        />
        {on && info && (
          <>
            <Row
              id="pair"
              title={t('Pair a device')}
              description={
                local
                  ? t('Makes a code that lets one of {name}’s computers or phones in. On a phone, open OpenKumi and scan the picture. On a computer, open the OpenKumi app, choose “Connect to another computer” under the name at the top of Settings, and enter this computer’s address and the code.', { name })
                  : t('Devices are paired, and removed, in the app on the computer that runs these bots.')
              }
              control={local && <button onClick={() => run(async () => setPairing(await api('POST', '/api/pairing')))}>{pairing ? t('New code') : t('Pair a device')}</button>}
            >
              {pairing && (
                <PairingCode code={pairing.code} port={info.port} addresses={info.addresses}>
                  {t('The code works once, until {time}. Whatever is paired with it sees {name}’s bots, and nobody else’s. This closes by itself when the device has used it. Paired once, it learns this computer’s other addresses on the home network by itself. To reach it from anywhere else, add an https address there.', { time: clock(pairing.expiresAt), name })}
                </PairingCode>
              )}
            </Row>
            {info.computers.map((computer, i) => (
              <Row
                key={computer.id}
                id={i === 0 ? 'paired-computers' : undefined}
                title={<><Icon name="monitor" size={15} />{computer.name}</>}
                description={computer.via === 'sign-in' ? t('Signed in {paired} · last here {seen}', { paired: day(computer.pairedAt), seen: day(computer.lastSeenAt) }) : t('Paired {paired} · last here {seen}', { paired: day(computer.pairedAt), seen: day(computer.lastSeenAt) })}
                control={local && <button className="danger" onClick={() => revoke(computer)}>{t('Remove')}</button>}
              />
            ))}
            {!info.computers.length && <Row id="paired-computers" title={t('No devices are paired')} description={t('Only the app on this computer can use {name}’s bots.', { name })} />}
          </>
        )}
      </Section>
    </>
  )
}

// ---- Advanced

function Advanced() {
  const maxSteps = useSetting('maxSteps')
  const maxSubagents = useSetting('maxSubagents')
  const maxDepth = useSetting('maxDepth')
  const limit = useSetting('instructionsLimit')
  const history = useSetting('historyLimit')
  const debug = useSetting('debugEngines')
  const home = useStore((s) => s.home)
  // Each bot's conversation, and the earlier ones that were set aside.
  const chats = useStore((s) => s.threads.filter((t) => !t.parentId).length)
  const number = (bind: { value: number; set: (n: number) => void }, label: string) => (
    <Field label={label} type="number" className="set-input number" value={String(bind.value)} onCommit={(v) => bind.set(Number(v))} />
  )
  const deleteChats = () => {
    if (!confirm(t('Delete every conversation of every bot, {count} in all, the earlier ones included? Bots, their files and their memory are kept. This cannot be undone.', { count: chats }))) return
    api('DELETE', '/api/threads').catch((e) => alert(e.message))
  }
  return (
    <Page>
      <Section title={t('Limits')}>
        <Row id="max-steps" title={t('Steps per turn')} description={t('How many times a bot may call the model in one turn before it is stopped. Each tool call takes a step.')} reset={maxSteps.reset} control={number(maxSteps, t('Steps per turn'))} />
        <Row id="max-subagents" title={t('Subagents at once')} description={t('How many subagents of one conversation may run at the same time.')} reset={maxSubagents.reset} control={number(maxSubagents, t('Subagents at once'))} />
        <Row
          id="max-depth"
          title={t('Subagent levels')}
          description={t('Whether subagents may start subagents of their own, and how deep that goes.')}
          reset={maxDepth.reset}
          control={<Pick label={t('Subagent levels')} value={maxDepth.value} options={[[0, t('No subagents')], [1, t('One level')], [2, t('Two levels')], [3, t('Three levels')]]} onChange={maxDepth.set} />}
        />
        <Row
          id="instructions-limit"
          title={t('Size of a bot’s own instructions')}
          description={t('How many characters of a bot’s AGENTS.md are loaded into each conversation. Anything beyond is left out, and the bot is told to shorten the file.')}
          reset={limit.reset}
          control={number(limit, t('Characters of AGENTS.md loaded'))}
        />
        <Row
          id="history-limit"
          title={t('Length of a conversation')}
          description={t('How long a bot’s conversation may get, in tokens, before its older part is replaced by a summary for the bot. Lower it for a local model with a small context window. Nothing is deleted: you still see every message, and the bot can look them up. Bots on Claude Code, Codex or Grok are not affected, as those programs look after this themselves.')}
          reset={history.reset}
          control={number(history, t('Tokens of conversation sent to the model'))}
        />
      </Section>
      <Section title={t('Troubleshooting')}>
        <Row
          id="debug-engines"
          title={t('Log what the engines print')}
          description={t('Write everything those programs print to the output of the OpenKumi server, to work out why a turn went wrong.')}
          reset={debug.reset}
          control={<Switch label={t('Log what the engines print')} checked={debug.value} onChange={debug.set} />}
        />
      </Section>
      <Section title={t('Data')}>
        <Row
          id="data-folder"
          title={t('Data folder')}
          description={richText('Everything OpenKumi keeps is in {folder}: bots, conversations and these settings.', { folder: <code>{home}</code> })}
          control={onServer() && <button onClick={() => api('POST', '/api/reveal', {}).catch((e) => alert(e.message))}><Icon name="folder" size={14} /> {t('Open folder')}</button>}
        />
        <Row id="delete-chats" title={t('Delete all conversations')} description={t('Removes what was said with every bot, the earlier conversations included. Bots, their files and their memory are kept.')} control={<button className="danger" disabled={!chats} onClick={deleteChats}>{t('Delete all conversations')}</button>} />
      </Section>
    </Page>
  )
}

// ---- About

function AboutPage() {
  const about = useStore((s) => s.about)
  const home = useStore((s) => s.home)
  const fact = (title: string, value: ReactNode, id?: string) => <Row id={id} title={title} control={<span className="set-fact">{value}</span>} />
  return (
    <Page>
      <Section title="OpenKumi">
        {fact(t('Version'), <>{about.version} <span className="beta-badge">{t('Beta')}</span></>, 'version')}
        <Row
          id="beta"
          title={t('Beta')}
          description={t(BETA_NOTE)}
          control={<a className="button" href={ISSUES_URL} target="_blank" rel="noreferrer">{t('Report a problem')}</a>}
        />
        {fact(t('Runs with'), t('Node.js {version} on {platform}', { version: about.node.replace(/^v/, ''), platform: about.platform }))}
        {fact(t('Port'), <>{about.port} <span className="faint">{t('(set with OPENKUMI_PORT when starting OpenKumi)')}</span></>)}
        {fact(t('Data folder'), <code>{home}</code>)}
        {fact(t('License'), 'MIT')}
      </Section>
      <UpdatesSection />
    </Page>
  )
}
