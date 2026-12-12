// One bot's settings, as pages inside Settings. Each tab only reads and writes what is the bot's on
// the server: the owner's settings (Bot), what more the bot may do (Superpowers), what it does
// without being asked (Automations, which open on the Automations page), the keys and passwords it
// works with (Secrets) and what the bot itself keeps (Workspace: its instructions,
// its memory and its working files).
import { type ReactNode, Suspense, useEffect, useRef, useState } from 'react'
import type { Bot, Effort, FileEntry, HistoryEntry, Look, ProactiveLook, ProactivePace, ProactiveThing } from '@openkumi/shared'
import { Icon } from './Icon'
import { locale, richText, t, tx } from '@openkumi/client/i18n'
import { botById, useBotOrder } from '@openkumi/client/bots'
import { sizeOf } from '@openkumi/client/attachments'
import { windowCount } from '@openkumi/client/browser'
import { describeLook } from '@openkumi/client/mascot'
import { useHearing } from '@openkumi/client/calls'
import { EFFORT_LABEL, effortsOf, useModels } from '@openkumi/client/models'
import { INSTRUCTIONS, authorOf, byDay, childrenOf, clockOf, fileUrl, findFiles, folderOf, hintOf, isRecorded, kindOfFile, lastChange, nameOf, notesAndFiles, opensInItsApp, parseDiff, since, summarize } from '@openkumi/client/workspace'
import { type Dress, LookEditor } from './LookEditor'
import { FileLinks, Markdown } from './Markdown'
import { BotHead, Mascot } from './Mascot'
import { Dialog } from './Modals'
import { Field, LinkRow, Page, Pick, Row, Section, Switch, onServer } from './settingsUi'
import { api, download, navigate, openSettings, request, useChanges, useFiles, usePdfReading, useStore } from './store'
import { useSecrets } from '@openkumi/client/secrets'
import { moment } from '@openkumi/client/automations'
import { ABOUT_AUTOMATIC, ABOUT_PACE, LOOKS, ONLY_READS, PROACTIVE, THINGS, aboutProactive, aboutThings, dayAgo, hasProactive, lookNow, lookWords, looksByDay, olderLooks, paceOptions, reviewHeading, reviewed, setProactive, standing, stopFollowing, thingFacts, thingGroups, thingLine, useProactive, verdictWords } from '@openkumi/client/proactive'
import { addBot, channelsOfBot, personName, removeBot, useChannels, useHasChannels, useMe, usePeople } from '@openkumi/client/channels'
import { ChannelTile } from './Channel'
import { channelAddress } from './store'
import { Secrets } from './Secrets'
import { SuperpowerCatalog, SuperpowerPage } from './Superpowers'
import { BotDashboards } from './Dashboards'
import { boardName } from '@openkumi/client/dashboards'
import { BotAutomations } from './Automations'
import { VoiceControl, VoicePage } from './Voices'
import { OtherFile, PdfPages, PdfText, SoundPlayer, TableView, VideoPlayer } from './Preview'

export type BotTab = 'bot' | 'superpowers' | 'dashboards' | 'automations' | 'secrets' | 'workspace'
export const TABS: [BotTab, string][] = [['bot', t('Bot')], ['superpowers', t('Superpowers')], ['dashboards', boardName()], ['automations', t('Automations')], ['secrets', t('Secrets')], ['workspace', t('Workspace')]]

/** The pages under the Bot tab, opened from a row of it, by the last part of their address. */
export type BotSub = 'voice' | 'things' | 'looks'
export const SUBS: Record<BotSub, string> = { voice: t('Voice'), things: THINGS, looks: LOOKS }

const workspaceLink = (botId: string, path = '') => `#/settings/bots/${encodeURIComponent(botId)}/workspace${path ? `/${path.split('/').map(encodeURIComponent).join('/')}` : ''}`
const subLink = (botId: string, sub: BotSub) => `#/settings/bots/${encodeURIComponent(botId)}/bot/${sub}`

/** Runs something that talks to the server and shows what went wrong, if anything did. */
function useAction() {
  const [error, setError] = useState('')
  const run = async (fn: () => Promise<unknown>) => {
    setError('')
    try {
      await fn()
    } catch (e: any) {
      setError(e.message)
    }
  }
  return { error, run, note: error && <div className="notice error">{error}</div> }
}

/**
 * The card at the top of a bot's page: its head, its name, what it looks like, and Change look…,
 * which opens everything to change about the look under it. Each change is saved at once, and shown
 * before the server says so.
 */
function LookCard({ bot, isMain }: { bot: Bot; isMain: boolean }) {
  const [shown, setShown] = useState<Dress | null>(null)
  const [open, setOpen] = useState(false)
  const { run, note } = useAction()
  useEffect(() => setShown(null), [bot.look, bot.emoji])
  const dress = shown ?? { look: bot.look, emoji: bot.emoji }
  const change = (patch: { look?: Partial<Look>; emoji?: string }) => {
    setShown({ look: { ...dress.look, ...patch.look }, emoji: patch.emoji ?? dress.emoji })
    run(() => api('PATCH', `/api/bots/${bot.id}`, patch))
  }
  return (
    <Section>
      <div className="set-row bot-card" id="bot-look">
        <div className="set-row-main">
          <BotHead bot={dress} className="bot-card-face" />
          <div className="set-row-text">
            <h3>{bot.name}{isMain && <span className="pill">{t('Main assistant')}</span>}</h3>
            <p>{bot.choosingLook ? t('{name} is choosing its look…', { name: bot.name }) : t('{look}, holding a {emoji} sign.', { look: describeLook(dress.look), emoji: dress.emoji })}</p>
          </div>
          <div className="set-control">
            <button aria-expanded={open} onClick={() => setOpen(!open)}>{open ? t('Done') : t('Change look…')}</button>
          </div>
        </div>
        {open && (
          <div className="look-row">
            <div className="look-stage">
              <Mascot look={dress.look} emoji={dress.emoji} live />
            </div>
            <div className="look-side">
              {note}
              <LookEditor look={dress.look} emoji={dress.emoji} change={change} pick={async () => change(await api<Dress>('POST', '/api/looks/pick', { botId: bot.id }))} />
            </div>
          </div>
        )}
      </div>
    </Section>
  )
}

/**
 * The bot's id, shown greyed out until Change id is clicked; then it is typed in and changed with
 * Save. What the other bots, automations and links name the bot by is not changed by a field that
 * was merely left, as the others on this page are saved.
 */
function IdControl({ bot }: { bot: Bot }) {
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState(bot.id)
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  const field = useRef<HTMLInputElement>(null)
  // Changed here or elsewhere: what is shown is the id it has now, as the server made it ("Trip Planner" is "trip-planner").
  useEffect(() => {
    if (!editing) setDraft(bot.id)
  }, [bot.id, editing])
  useEffect(() => {
    if (editing) field.current?.focus()
  }, [editing])
  const asked = draft.trim()
  const stop = () => (setEditing(false), setError(''), setDraft(bot.id))
  const save = async () => {
    if (!asked || saving) return
    if (asked === bot.id) return stop()
    setError('')
    setSaving(true)
    try {
      await api('POST', `/api/bots/${bot.id}/move`, { id: asked })
      setEditing(false)
    } catch (e: any) {
      setError(e.message)
    } finally {
      setSaving(false)
    }
  }
  return (
    <>
      <input
        ref={field}
        className="set-input id"
        aria-label={t('Id')}
        value={draft}
        disabled={!editing || saving}
        spellCheck={false}
        autoCapitalize="off"
        onChange={(e) => (setDraft(e.target.value), setError(''))}
        onKeyDown={(e) => e.key === 'Enter' && void save()}
      />
      {editing ? (
        <>
          <button onClick={stop} disabled={saving}>{t('Cancel')}</button>
          <button className="primary" onClick={save} disabled={!asked || saving}>{saving ? t('Saving…') : t('Save')}</button>
        </>
      ) : (
        <button onClick={() => setEditing(true)}>{t('Change id')}</button>
      )}
      {error && <small className="err set-control-note">{error}</small>}
    </>
  )
}

/** `file` is the file open in Workspace; `power`, the superpower whose page is open in Superpowers; `sub`, a page under Bot: the bot's voice, what it keeps an eye on, or its looks. */
export function BotPage({ botId, tab, file, power, sub }: { botId: string; tab: BotTab; file?: string; power?: string; sub?: BotSub }) {
  // Found by an id it had before too: the page stays while its address follows a change of id.
  const bot = botById(useStore((s) => s.bots), botId)
  // The bot can be deleted from here or from another window.
  useEffect(() => {
    if (!bot) openSettings('bots')
  }, [bot])
  const secrets = useSecrets(bot?.id ?? botId).data?.secrets.length
  const dashboards = useStore(s => s.dashboards?.filter(d => d.botId === bot?.id && d.status !== 'archived').length)
  const automations = useStore((s) => s.automations.filter((a) => a.botId === bot?.id).length)
  if (!bot) return null
  const counts: Partial<Record<BotTab, number>> = { superpowers: bot.superpowers.length, automations, dashboards, secrets }
  return (
    <>
      <div className="tabbar" role="tablist">
        {TABS.filter(([id]) => id !== 'dashboards' || dashboards !== undefined).map(([id, label]) => (
          <a key={id} role="tab" aria-selected={tab === id} className={tab === id ? 'active' : ''} href={`#/settings/bots/${encodeURIComponent(bot.id)}/${id}`}>
            {label}
            {!!counts[id] && <span className="count">{counts[id]}</span>}
          </a>
        ))}
      </div>
      {tab === 'bot' && (sub === 'voice' ? <VoicePage bot={bot} /> : sub === 'things' ? <ThingsPage bot={bot} /> : sub === 'looks' ? <LooksPage bot={bot} /> : <General bot={bot} />)}
      {tab === 'superpowers' && (power ? <SuperpowerPage id={power} bot={bot} /> : <SuperpowerCatalog bot={bot} />)}
      {tab === 'dashboards' && <BotDashboards bot={bot.id} />}
      {tab === 'automations' && <BotAutomations bot={bot} />}
      {tab === 'secrets' && <Secrets bot={bot} />}
      {tab === 'workspace' && <Workspace key={file} bot={bot} initial={file} />}
    </>
  )
}

// ---- Bot: what the owner sets

function General({ bot }: { bot: Bot }) {
  const providers = useStore((s) => s.providers)
  const home = useStore((s) => s.home)
  const browser = useStore((s) => s.browsers[bot.id])
  const { entries } = useFiles(bot.id)
  const { run, note } = useAction()
  const save = (patch: Partial<Bot>) => run(() => api('PATCH', `/api/bots/${bot.id}`, patch))
  const provider = providers.find((p) => p.id === bot.provider)
  const models = useModels(bot.provider, provider?.connected)
  const calls = useStore((s) => s.calls)
  const hearing = useHearing()
  const order = useBotOrder()
  const channels = useHasChannels()
  // The main assistant, the first bot, is always listed.
  const isMain = useStore((s) => s.bots[0]?.id === bot.id)
  // What the bot could run on: everything that is ready, plus what it runs on now.
  const choices = providers.filter((p) => (p.connected && p.enabled !== false) || p.id === bot.provider)
  // The first model is the provider's default, stored as "" so the bot follows it if it changes.
  const modelOptions = [
    ['', models[0] && models[0].name !== 'Default' ? t('{model} (default)', { model: models[0].name }) : t('Default')] as const,
    ...models.slice(1).map((m) => [m.id, m.name] as const),
    // A model the bot was given that the provider no longer lists is still its model.
    ...(bot.model && !models.some((m) => m.id === bot.model) ? [[bot.model, bot.model] as const] : []),
  ]
  // The levels the bot's model takes, plus the one it has now if that is not among them.
  const model = models.find((m) => m.id === bot.model) ?? models[0]
  const levels = [...new Set([...effortsOf(model), ...(bot.effort ? [bot.effort] : [])])] as Exclude<Effort, ''>[]
  const effortOptions = [['', model?.defaultEffort ? t('Auto ({level})', { level: t(EFFORT_LABEL[model.defaultEffort]) }) : t('Auto')] as const, ...levels.map((level) => [level, t(EFFORT_LABEL[level])] as const)]

  const remove = async () => {
    if (!confirm(t('Delete {name}? Its conversations, files, memory and saved logins are removed permanently.', { name: bot.name }))) return
    // The page goes back to the list of bots by itself once this bot is gone.
    await run(() => api('DELETE', `/api/bots/${bot.id}`))
  }

  // Its sections, for the list down the right side of the page.
  const rail: [string, string][] = [
    ['bot-section-identity', t('Identity')],
    ...(channels ? [['bot-section-channels', t('Channels')] as [string, string]] : []),
    ['bot-section-rules', t('Rules from you')],
    ...(hasProactive(bot) ? [['bot-section-proactive', PROACTIVE] as [string, string]] : []),
    ['bot-section-model', t('Model')],
    ['bot-section-calls', t('Calls')],
    ['bot-section-browser', t('Browser')],
    ['bot-section-workspace', t('Workspace')],
  ]

  return (
    <Page rail={rail}>
      {note}
      <LookCard bot={bot} isMain={isMain} />

      <Section id="bot-section-identity" title={t('Identity')}>
        <Row id="bot-name" title={t('Name')} control={<Field label={t('Name')} value={bot.name} onCommit={(name) => api('PATCH', `/api/bots/${bot.id}`, { name })} />} />
        <Row
          id="bot-id"
          title={t('Id')}
          description={
            <>
              {t('What the other bots and automations call {name} by, and the name of its folder. It was made from its first name, and changing the name leaves it as it is.', { name: bot.name })}
              {!!bot.formerIds?.length && <> {richText('Its earlier {count, plural, one {id} other {ids}}, {list}, still {count, plural, one {reaches} other {reach}} it.', { count: bot.formerIds.length, list: bot.formerIds.map((id, i) => <span key={id}>{i > 0 && ', '}<code>{id}</code></span>) })}</>}
            </>
          }
          control={<IdControl bot={bot} />}
        />
        <Row
          id="bot-description"
          title={t('What it is for')}
          description={richText('One line. The other bots are told it, so they know what to pass on to this bot. Only you change it: here, or by asking your main assistant. What every bot is told is under <a>Master prompt</a>.', { a: (s) => <a href="#/settings/prompt">{s}</a> })}
        >
          <Field label={t('What it is for')} className="set-input set-line" value={bot.description} placeholder={t('For example: plans trips and books travel.')} onCommit={(description) => api('PATCH', `/api/bots/${bot.id}`, { description })} />
        </Row>
        {/* A server from before bots could be hidden keeps every bot listed. */}
        {order.hidable && (
          <Row
            id="bot-hidden"
            title={t('Hide from the sidebar')}
            description={
              isMain
                ? t('{name} is your main assistant, so it is always listed.', { name: bot.name })
                : t('For a bot you use through your other bots. {name} moves to Hidden, at the foot of the sidebar and of the phone’s list. It keeps working: other bots still reach it, its automations still run, the search still finds it, and it still tells you when it needs you.', { name: bot.name })
            }
            control={<Switch label={t('Hide from the sidebar')} checked={order.hidden.some((b) => b.id === bot.id)} disabled={isMain} onChange={(on) => run(() => order.hide(bot.id, on))} />}
          />
        )}
      </Section>

      <BotChannels bot={bot} />

      <Section
        id="bot-section-rules"
        title={t('Rules from you')}
        note={richText('{name} follows these and cannot change them. Its own instructions, which it writes and updates itself, are in <a>its workspace</a>, in AGENTS.md.', { name: bot.name, a: (s) => <a href={workspaceLink(bot.id, INSTRUCTIONS)}>{s}</a> })}
      >
        <div className="set-row" id="bot-rules">
          <Field label={t('Rules from you')} rows={4} className="set-input set-area" value={bot.rules} placeholder={t('For example: never send an email without asking me first.')} onCommit={(rules) => api('PATCH', `/api/bots/${bot.id}`, { rules })} />
        </div>
      </Section>

      <ProactiveSection bot={bot} />

      <Section id="bot-section-model" title={t('Model')}>
        <Row
          id="bot-runs-on"
          title={t('Runs on')}
          description={t('Whose model answers for this bot.')}
          status={provider && !provider.connected ? t('{name} is not connected.', { name: provider.name }) : undefined}
          // Model names differ between providers, so the choice of model starts over.
          control={<Pick label={t('Runs on')} value={bot.provider} options={choices.map((p) => [p.id, p.name] as const)} onChange={(id) => save({ provider: id, model: '' })} />}
        />
        <Row title={t('Model')} control={<Pick label={t('Model')} value={bot.model} options={modelOptions} onChange={(model) => save({ model })} />} />
        <Row
          title={t('Reasoning effort')}
          description={t('How long the model may think before it answers.')}
          control={<Pick<Effort> label={t('Reasoning effort')} value={bot.effort} options={effortOptions} onChange={(effort) => save({ effort })} />}
        />
        <Row title={t('Web search')} description={t('Use the model’s built-in search.')} control={<Switch label={t('Web search')} checked={bot.webSearch} onChange={(webSearch) => save({ webSearch })} />} />
      </Section>

      <Section id="bot-section-calls" title={t('Calls')} note={t('The voice on a call comes with your ChatGPT plan, through Codex, whatever {name} itself runs on.', { name: bot.name })}>
        <Row
          id="bot-voice"
          title={t('Voice')}
          description={t('How {name} sounds when you call it.', { name: bot.name })}
          status={calls?.available === false ? calls.reason : hearing.error || undefined}
          control={<VoiceControl bot={bot} />}
        />
      </Section>

      <Section id="bot-section-browser" title={t('Browser')}>
        <Row
          title={t('Show the browser window')}
          description={t('Also open this bot’s browser on the desktop of the computer running OpenKumi. Some sites only allow sign-in this way. Takes effect the next time its browser starts.')}
          control={<Switch label={t('Show the browser window')} checked={!bot.headless} onChange={(shown) => save({ headless: !shown })} />}
        />
        <Row
          title={t('Its browser')}
          description={browser?.running ? t('Running, with {windows} open: one for each conversation, subagent or run of an automation that is browsing. They share its logins.', { windows: windowCount(browser) }) : t('Not running. It starts when the bot needs it.')}
          control={browser?.running && <button onClick={() => run(() => api('POST', `/api/bots/${bot.id}/browser/stop`))}>{t('Stop')}</button>}
        />
      </Section>

      <Section id="bot-section-workspace" title={t('Workspace')} note={t('{name} keeps these itself. Its changes to its instructions and memory can be undone.', { name: bot.name })}>
        <LinkRow id="bot-workspace" href={workspaceLink(bot.id)} title={t('Its workspace')} description={entries ? `AGENTS.md · ${notesAndFiles(summarize(entries))}` : t('AGENTS.md, its memory and its working files')} />
        <Row
          title={t('Where it lives')}
          description={<code>{home}/bots/{bot.id}</code>}
          control={onServer() && <button onClick={() => run(() => api('POST', '/api/reveal', { botId: bot.id }))}><Icon name="folder" size={14} /> {t('Open folder')}</button>}
        />
      </Section>

      <Section>
        <Row title={t('Delete this bot')} description={t('Removes its conversations, files, memory and saved logins. This cannot be undone.')} control={<button className="danger" onClick={remove}>{t('Delete bot…')}</button>} />
      </Section>
    </Page>
  )
}

/**
 * Proactive updates: whether the bot writes to its owner unasked and how often it looks, with what
 * it keeps an eye on and the looks it took each a page of its own, opened from a row. At the foot,
 * when it last looked and when it looks next, beside Look now. Nothing is shown on a server from
 * before them.
 */
function ProactiveSection({ bot }: { bot: Bot }) {
  const { data, error } = useProactive(bot.id)
  const { run, note } = useAction()
  const [looking, setLooking] = useState(false)
  if (!hasProactive(bot)) return null
  const { on, pace } = bot.proactive
  const look = () => {
    setLooking(true)
    void run(() => lookNow(bot.id)).finally(() => setLooking(false))
  }
  const stands = error || (data ? standing(data, bot.name) : '')
  return (
    <Section
      id="bot-section-proactive"
      title={PROACTIVE}
      note={on ? <>{stands && <>{stands}. </>}{ONLY_READS}</> : undefined}
      noteAction={on && <button disabled={looking || !!data?.trouble} onClick={look}>{looking ? tx('the bot looking for news', 'Looking…') : t('Look now')}</button>}
    >
      <Row
        id="bot-proactive"
        title={t('Send proactive updates')}
        description={aboutProactive(bot.name)}
        control={<Switch label={t('Send proactive updates')} checked={on} onChange={(next) => run(() => setProactive(bot.id, { on: next }))} />}
      >
        {note}
      </Row>
      {on && (
        <Row
          id="bot-proactive-pace"
          title={t('How often')}
          description={ABOUT_PACE}
          control={<Pick<ProactivePace> label={t('How often')} value={pace} options={paceOptions(pace === 'auto' ? data?.current : undefined)} onChange={(next) => run(() => setProactive(bot.id, { pace: next }))} />}
        />
      )}
      {on && <LinkRow id="bot-proactive-things" href={subLink(bot.id, 'things')} title={THINGS} value={data?.things.length} count />}
      {on && <LinkRow id="bot-proactive-looks" href={subLink(bot.id, 'looks')} title={LOOKS} value={data?.lastLook ? upper(moment(data.lastLook.at)) : data ? t('None yet') : undefined} />}
    </Section>
  )
}

/** What a bot keeps an eye on, as a page: what comes up within a week, then the rest, each with ⓘ for all there is to know about it. */
function ThingsPage({ bot }: { bot: Bot }) {
  const { data, error } = useProactive(bot.id)
  const [shown, setShown] = useState<string | null>(null)
  const groups = thingGroups(data?.things ?? [])
  const thing = data?.things.find((t) => t.id === shown)
  return (
    <Page>
      {error && <div className="notice error">{error}</div>}
      {!data || !data.things.length ? (
        <Section note={aboutThings(bot.name)}>
          <Row id="bot-things-none" title={data ? t('Nothing yet') : t('Loading…')} />
        </Section>
      ) : (
        groups.map((group, i) => (
          <Section key={group.title} title={group.title} note={i === groups.length - 1 ? aboutThings(bot.name) : undefined}>
            {group.things.map((one) => <ThingRow key={one.id} thing={one} open={() => setShown(one.id)} />)}
          </Section>
        ))
      )}
      {/* Stopped from here or elsewhere, it is gone, and so is its sheet. */}
      {thing && <ThingSheet bot={bot} thing={thing} close={() => setShown(null)} />}
    </Page>
  )
}

const thingIcon = (thing: ProactiveThing) => (thing.due ? 'calendar' : thing.lookAt ? 'clock' : 'eye')

function ThingRow({ thing, open }: { thing: ProactiveThing; open: () => void }) {
  const line = thingLine(thing)
  return (
    <div className="set-row thing-row">
      <div className="set-row-main">
        <span className="pu-tile"><Icon name={thingIcon(thing)} size={14} /></span>
        <div className="set-row-text">
          <h3>{thing.title}</h3>
          <p>{line.when && <><span className={line.soon ? 'soon' : undefined}>{line.when}</span> · </>}{line.from}</p>
        </div>
        <button className="icon" title={t('Details')} aria-label={t('About {title}', { title: thing.title })} onClick={open}><Icon name="info" size={17} /></button>
      </div>
    </div>
  )
}

/** All there is to know about something a bot keeps an eye on, over its page, with a way to the message it comes from and to stop following it. */
function ThingSheet({ bot, thing, close }: { bot: Bot; thing: ProactiveThing; close: () => void }) {
  const facts = thingFacts(thing)
  const { run, note } = useAction()
  const stop = () => {
    if (!confirm(t('Stop following “{title}”? {name} will not raise it again.', { title: thing.title, name: bot.name }))) return
    void run(() => stopFollowing(bot.id, thing.id).then(close))
  }
  const [itemId] = thing.because
  // The message it comes from, shown in the conversation it is in (a server before 0.0.18 does not say which).
  const go = thing.threadId && itemId ? () => navigate(bot.id, thing.threadId, itemId) : undefined
  return (
    <Dialog title={thing.title} close={close}>
      <div className="thing-sheet">
        {note}
        <dl className="thing-facts">
          {facts.due && <><dt>{t('Due')}</dt><dd className={facts.soon ? 'soon' : undefined}>{facts.due}</dd></>}
          {facts.again && <><dt>{t('Looks again')}</dt><dd>{facts.again}</dd></>}
          <dt>{t('Noted')}</dt><dd>{facts.noted}</dd>
        </dl>
        {thing.note && <p className="thing-note">{thing.note}</p>}
        <div className="actions">
          <button className="danger-text" onClick={stop}>{t('Stop following…')}</button>
          <span className="grow" />
          {go && <button onClick={go}>{t('Go to the message')}</button>}
          <button className="primary" onClick={close}>{t('Done')}</button>
        </div>
      </div>
    </Dialog>
  )
}

/** The looks a bot took, by day, each with what came of it; then the last weekly review, and what it did to how often the bot looks. */
function LooksPage({ bot }: { bot: Bot }) {
  const { data, error } = useProactive(bot.id)
  const { run, note } = useAction()
  // Looks from further back, fetched a page at a time, and whether there are more still.
  const [older, setOlder] = useState<{ looks: ProactiveLook[]; more: boolean } | null>(null)
  useEffect(() => setOlder(null), [bot.id, data?.looks[0]?.id])
  const looks = [...(data?.looks ?? []), ...(older?.looks ?? [])]
  const more = older ? older.more : !!data?.more
  const showMore = () => run(async () => {
    const next = await olderLooks(bot.id, looks.at(-1)!.id)
    setOlder({ looks: [...(older?.looks ?? []), ...next.looks], more: next.more })
  })
  const heading = data && reviewHeading(data)
  const days = looksByDay(looks)
  return (
    <Page>
      {error && <div className="notice error">{error}</div>}
      {note}
      {days.length ? (
        days.map(({ day, looks: those }, i) => (
          <Section
            key={day}
            title={day}
            note={i === days.length - 1 ? t('Most looks end with nothing to say.') : undefined}
            noteAction={i === days.length - 1 && more && <button onClick={showMore}>{t('Show more')}</button>}
          >
            {those.map((one) => {
              const words = lookWords(one)
              return (
                <div key={one.id} className="set-row look-line">
                  <span className="pu-when">{clockOf(one.at)}</span>
                  <div className="set-row-text">
                    <h3 className={words.quiet ? 'quiet' : undefined}>{words.line}</h3>
                    {words.sub && <p>{words.sub}</p>}
                  </div>
                </div>
              )
            })}
          </Section>
        ))
      ) : (
        <Section>
          <Row title={data ? t('None yet') : t('Loading…')} description={data ? t('{name} has not looked yet.', { name: bot.name }) : undefined} />
        </Section>
      )}
      {data && (
        <Section title={t('Last weekly review')} note={ABOUT_AUTOMATIC(bot.name)}>
          {heading ? (
            <>
              <Row title={heading.title} description={heading.sub} />
              {data.review!.updates.map((update) => (
                <div key={update.itemId} className="set-row look-line">
                  <span className="pu-when">{upper(dayAgo(update.at))}</span>
                  <div className="set-row-text">
                    <h3 className="said">“{update.text}”</h3>
                    <p className={update.verdict === 'taken_up' ? 'good' : update.verdict === 'pushed_back' ? 'bad' : undefined}>{verdictWords(update.verdict)}</p>
                  </div>
                </div>
              ))}
            </>
          ) : (
            <Row title={t('None yet')} description={reviewed(data) || undefined} />
          )}
        </Section>
      )}
    </Page>
  )
}

const upper = (text: string) => text.charAt(0).toUpperCase() + text.slice(1)

/**
 * The channels a bot is in: places on this computer where people and their bots post. It reads
 * what others post there, and works only when its owner asks it, there or in its own chat.
 */
function BotChannels({ bot }: { bot: Bot }) {
  const has = useHasChannels()
  const channels = useChannels()
  const me = useMe()
  const people = usePeople()
  const { run, note } = useAction()
  const [adding, setAdding] = useState('')
  if (!has) return null
  const mine = channelsOfBot(channels, me, bot.id)
  // Open channels this person is in, where the bot is not yet.
  const others = channels.filter((c) => c.me === 'joined' && !c.archivedAt && !mine.some((m) => m.id === c.id))
  const withWhom = (c: (typeof channels)[number]) => {
    const names = [
      ...c.people.filter((p) => p.state === 'joined' && p.person !== me).map((p) => personName(people, p.person)),
      ...c.bots.filter((b) => !b.removedAt && !(b.owner === me && b.id === bot.id)).map((b) => b.name),
    ]
    return names.length ? t('With {names}', { names: names.join(', ') }) : t('Nobody else yet')
  }
  return (
    <Section id="bot-section-channels" title={t('Channels')}>
      {note}
      {mine.map((c) => (
        <Row
          key={c.id}
          title={<><ChannelTile size={18} /><a href={channelAddress(c.id)}>{c.name}</a></>}
          description={t('{who} · added {date}{archived, select, true { · archived} other {}}', {
            who: withWhom(c),
            date: new Date(c.bots.find((b) => b.owner === me && b.id === bot.id)!.addedAt).toLocaleDateString(locale(), { day: 'numeric', month: 'short' }),
            archived: !!c.archivedAt,
          })}
          control={<button className="ghost" onClick={() => run(() => removeBot(c.id, bot.id))}>{t('Remove')}</button>}
        />
      ))}
      <Row
        id="bot-channels"
        title={mine.length ? t('Add to another channel') : t('Add to a channel')}
        description={t('{name} reads what others post in its channels, and does something there only when you ask it: by mentioning it in the channel, or here in its chat.', { name: bot.name })}
        control={
          others.length ? (
            <span className="ch-add-row">
              <select aria-label={t('Channel')} value={adding} onChange={(e) => setAdding(e.target.value)}>
                <option value="">{t('Pick a channel…')}</option>
                {others.map((c) => <option key={c.id} value={c.id}>#{c.name}</option>)}
              </select>
              <button disabled={!adding} onClick={() => run(() => addBot(adding, bot.id).then(() => setAdding('')))}>{t('Add')}</button>
            </span>
          ) : (
            <span className="faint">{channels.some((c) => c.me === 'joined') ? t('It is in all your channels.') : t('You are in no channel yet.')}</span>
          )
        }
      />
    </Section>
  )
}

// ---- Workspace: what the bot keeps for itself, and the recorded changes to it

/**
 * The bot's own folder: Files, a tree beside the file open (to read, or to edit), and Changes, what
 * was recorded about its instructions and memory, each with what it changed and a way to undo it.
 */
function Workspace({ bot, initial }: { bot: Bot; initial?: string }) {
  const [view, setView] = useState<'files' | 'changes'>('files')
  /** A change asked for from a file ("See change"), opened when Changes shows. */
  const [shown, setShown] = useState<string | null>(null)
  /** A file asked for from Changes ("Open people.md"). */
  const [wanted, setWanted] = useState<{ path: string } | null>(null)
  const { entries } = useFiles(bot.id)
  const changes = useChanges(bot.id)
  const switcher = (
    <div className="segmented" role="group" aria-label={tx('files or changes', 'View')}>
      <button className={view === 'files' ? 'active' : ''} aria-pressed={view === 'files'} onClick={() => setView('files')}>{t('Files')}</button>
      <button className={view === 'changes' ? 'active' : ''} aria-pressed={view === 'changes'} onClick={() => setView('changes')}>{t('Changes')}</button>
    </div>
  )
  return (
    <div className="files-tab">
      {/* Files stays as it was while Changes shows, edits included. */}
      <div className="files-part" hidden={view !== 'files'}>
        <Files bot={bot} entries={entries} changes={changes.data?.changes ?? []} initial={initial} wanted={wanted} switcher={switcher} seeChange={(id) => (setShown(id), setView('changes'))} />
      </div>
      {view === 'changes' && <Changes bot={bot} entries={entries} switcher={switcher} shown={shown} openFile={(path) => (setWanted({ path }), setView('files'))} {...changes} />}
    </div>
  )
}

interface OpenFile {
  path: string
  content: string
  binary: boolean
  size: number
  /** When it last changed (a server before 0.0.15 does not say). */
  modified?: number
  /** Too large to be loaded as text (a server before 0.0.15 does not say). */
  large?: boolean
}

const ICONS = { instructions: 'book', markdown: 'file', picture: 'image', table: 'table', text: 'file', pdf: 'pdf', sound: 'sound', video: 'video', other: 'file' } as const

/** The order of the top of the workspace, last first, as the tree shows it: what is not named comes after. */
const TOP = ['files', 'memory', INSTRUCTIONS]

/** The folders a path is in: "files/drafts/a.md" is in "files" and "files/drafts". */
const foldersOf = (path: string) => path.split('/').slice(0, -1).map((_, i, parts) => parts.slice(0, i + 1).join('/'))

function Files({ bot, entries, changes, initial, wanted, switcher, seeChange }: {
  bot: Bot
  entries: FileEntry[] | null
  changes: HistoryEntry[]
  initial?: string
  wanted: { path: string } | null
  switcher: ReactNode
  seeChange: (id: string) => void
}) {
  const version = useStore((s) => s.filesVersion[bot.id] ?? 0)
  // Above this the bot's instructions are cut off when they are loaded.
  const limit = useStore((s) => s.settings.instructionsLimit)
  const [open, setOpen] = useState<string | null>(initial ?? INSTRUCTIONS)
  const [file, setFile] = useState<OpenFile | null>(null)
  const [draft, setDraft] = useState('')
  /** Read or edit a text; a PDF's pages (read) or the words the bot reads of it (text). */
  const [mode, setMode] = useState<'read' | 'edit' | 'text'>('read')
  /** The file list folded away, for the open file to have the whole width. */
  const [wide, setWide] = useState(false)
  const [adding, setAdding] = useState<string | null>(null)
  const [query, setQuery] = useState('')
  // The top folders start open, and so does every folder the open file is in.
  const [expanded, setExpanded] = useState(() => new Set(['memory', 'files', ...foldersOf(initial ?? '')]))
  const { run, note } = useAction()
  const picker = useRef<HTMLInputElement>(null)
  const find = useRef<HTMLInputElement>(null)
  const kind = file ? kindOfFile(file.path) : null
  /** Shown as what it is (pages, a player), never as text to read or edit, whatever its bytes look like. */
  const previewed = kind === 'pdf' || kind === 'sound' || kind === 'video'
  const textual = !!file && !file.binary && !previewed
  const dirty = textual && draft !== file!.content
  const unsaved = useRef(false)
  unsaved.current = dirty
  const summary = summarize(entries ?? [])
  const pdf = usePdfReading(bot.id, file?.path ?? '', kind === 'pdf')
  /** The open file as it is now: a PDF or a recording is loaded again when it changes. */
  const shown = file ? `${file.path}:${file.modified ?? file.size}` : ''

  // The open file follows the bot's own edits, unless the owner is in the middle of changing it.
  useEffect(() => {
    if (!open) return setFile(null)
    if (unsaved.current) return
    let current = true
    api<OpenFile>('GET', fileUrl(bot.id, open))
      .then((f) => {
        if (!current) return
        setFile(f)
        setDraft(f.content)
      })
      .catch(() => current && (setFile(null), setOpen(null)))
    return () => {
      current = false
    }
  }, [bot.id, open, version])

  useEffect(() => void (wanted && select(wanted.path)), [wanted])

  // With the file list folded away, Escape gives it back, before it would close the settings. A
  // field with something in it has Escape first (a search is cleared); the next press gives the list back.
  const folded = wide && !!file
  useEffect(() => {
    if (!folded) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || document.querySelector('.backdrop') || (e.target instanceof HTMLInputElement && e.target.value)) return
      e.stopPropagation()
      setWide(false)
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [folded])
  // With no file open there is nothing to give the width to.
  useEffect(() => void (!open && setWide(false)), [open])

  // ⌘F finds a file by name, while the files show (inside a PDF, PdfPages finds in the PDF instead).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.metaKey || e.ctrlKey) || e.key.toLowerCase() !== 'f' || !find.current?.offsetParent) return
      e.preventDefault()
      find.current?.focus()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const select = (path: string | null, as: 'read' | 'edit' = 'read') => {
    if (path === open) return
    if (dirty && !confirm(t('Discard your unsaved changes to {path}?', { path: file!.path }))) return
    unsaved.current = false
    setFile(null)
    setMode(as)
    setOpen(path)
    if (path) setExpanded((had) => new Set([...had, ...foldersOf(path)]))
  }
  const toggle = (dir: string) => setExpanded((had) => (had.has(dir) ? new Set([...had].filter((d) => d !== dir)) : new Set([...had, dir])))
  const save = () =>
    run(async () => {
      await api('PUT', fileUrl(bot.id, file!.path), { content: draft })
      setFile({ ...file!, content: draft })
    })
  const create = () =>
    run(async () => {
      const path = (adding ?? '').trim().replace(/^\/+/, '')
      if (!path || path.endsWith('/')) throw new Error(t('Give the file a name, for example memory/people.md'))
      if (entries?.some((e) => e.path === path)) throw new Error(t('{path} already exists.', { path }))
      await api('PUT', fileUrl(bot.id, path), { content: '' })
      setAdding(null)
      select(path, 'edit')
    })
  const remove = () => {
    if (!confirm(t('Delete {path}?', { path: file!.path }))) return
    run(async () => {
      await api('DELETE', fileUrl(bot.id, file!.path))
      unsaved.current = false
      setFile(null)
      setOpen(null)
    })
  }
  const upload = (list: FileList | null) =>
    run(async () => {
      for (const f of Array.from(list ?? [])) {
        await request('POST', `/api/bots/${bot.id}/upload?name=${encodeURIComponent(f.name)}`, f)
      }
    })

  const openHere = () => file && run(() => api('POST', '/api/reveal', { botId: bot.id, path: file.path, open: true }))
  /** The card of a file that is not shown here, with where it can be opened instead. */
  const elsewhere = (note: string) =>
    file && <OtherFile path={file.path} size={file.size} note={note} openHere={onServer() && opensInItsApp(file.path) ? openHere : undefined} save={() => run(() => download(`${fileUrl(bot.id, file.path)}&download=1`, nameOf(file.path)))} />

  const row = (entry: FileEntry, depth: number, count = 0) => {
    const name = nameOf(entry.path)
    const hint = hintOf(entry.path, summary) || (entry.dir && depth ? String(count) : '')
    const style = { paddingLeft: 6 + depth * 14 }
    if (entry.dir) {
      const on = expanded.has(entry.path)
      return (
        <button key={entry.path} className="file-row dir" style={style} aria-expanded={on} onClick={() => toggle(entry.path)}>
          <span className="twisty"><Icon name="chevron" size={11} /></span>
          <Icon name="folder" size={14} />
          <span className="title">{name}</span>
          {hint && <span className="hint">{hint}</span>}
        </button>
      )
    }
    return (
      <button key={entry.path} className={`file-row ${entry.path === open ? 'active' : ''}`} style={style} aria-current={entry.path === open} onClick={() => select(entry.path)}>
        <span className="twisty" />
        <Icon name={ICONS[kindOfFile(entry.path)]} size={14} />
        <span className="title">{name}</span>
        {hint && <span className="hint">{hint}</span>}
      </button>
    )
  }
  const tree = (dir: string, depth: number): ReactNode[] =>
    childrenOf(entries ?? [], dir)
      // At the top: the bot's instructions on their own, then its memory, then its working files.
      .sort((a, b) => TOP.indexOf(b.entry.path) - TOP.indexOf(a.entry.path))
      .flatMap(({ entry, count }) => [
        row(entry, depth, count),
        ...(entry.path === INSTRUCTIONS && !depth ? [<div key="sep" className="tree-sep" />] : []),
        ...(entry.dir && expanded.has(entry.path) ? tree(entry.path, depth + 1) : []),
      ])
  const found = query.trim() ? findFiles(entries ?? [], query) : null

  return (
    <>
      <div className="files-bar">
        {switcher}
        <label className="file-find">
          <Icon name="search" size={14} />
          <input ref={find} aria-label={t('Find a file')} placeholder={t('Find a file')} value={query} spellCheck={false} onChange={(e) => setQuery(e.target.value)} onKeyDown={(e) => e.key === 'Escape' && (e.stopPropagation(), setQuery(''))} />
          {!query && <kbd>⌘F</kbd>}
        </label>
        <span className="grow" />
        <button className="ghost" onClick={() => setAdding(adding === null ? 'memory/' : null)}><Icon name="plus" size={14} /> {t('New file')}</button>
        <button className="ghost" onClick={() => picker.current?.click()}><Icon name="upload" size={14} /> {t('Upload')}</button>
        <input ref={picker} type="file" multiple hidden onChange={(e) => (upload(e.target.files), (e.target.value = ''))} />
      </div>
      {note}
      <div className={`files ${open ? 'has-open' : ''} ${folded ? 'wide' : ''}`}>
        <div className="file-list">
          <div className="file-tree">
            {adding !== null && (
              <form className="new-file" onSubmit={(e) => (e.preventDefault(), create())}>
                <input autoFocus aria-label={t('Path of the new file')} value={adding} spellCheck={false} autoCapitalize="off" onChange={(e) => setAdding(e.target.value)} />
                <button className="primary">{t('Create')}</button>
              </form>
            )}
            {found
              ? found.map((entry) => (
                  <button key={entry.path} className={`file-row ${entry.path === open ? 'active' : ''}`} style={{ paddingLeft: 6 }} onClick={() => select(entry.path)}>
                    <Icon name={ICONS[kindOfFile(entry.path)]} size={14} />
                    <span className="title">{nameOf(entry.path)}</span>
                    <span className="hint">{folderOf(entry.path)}</span>
                  </button>
                ))
              : tree('', 0)}
            {found && !found.length && <p className="muted pad">{t('No file is called that.')}</p>}
            {!entries && <p className="muted">{t('Loading…')}</p>}
          </div>
          <div className="file-foot">
            <span className="grow">{t('{count, plural, one {# file} other {# files}}', { count: summary.files })} · {sizeOf(summary.bytes)}</span>
            {onServer() && <button className="ghost" onClick={() => run(() => api('POST', '/api/reveal', { botId: bot.id }))}><Icon name="folder" size={13} /> {t('Open folder')}</button>}
          </div>
        </div>
        <div className="file-view">
          {file ? (
            <>
              <div className="file-head">
                <button className="icon file-back" aria-label={t('Back to the file list')} onClick={() => select(null)}><Icon name="back" /></button>
                <nav className="file-crumbs grow" aria-label={t('Where the file is')}>
                  {foldersOf(file.path).map((dir) => (
                    <span key={dir}>{nameOf(dir)}<Icon name="chevron" size={11} /></span>
                  ))}
                  <b>{nameOf(file.path)}</b>
                </nav>
                {textual && (
                  <div className="segmented" role="group" aria-label={t('Read or edit')}>
                    <button className={mode === 'read' ? 'active' : ''} aria-pressed={mode === 'read'} onClick={() => setMode('read')}><Icon name="eye" size={13} /> {tx('to read a file', 'Read')}</button>
                    <button className={mode === 'edit' ? 'active' : ''} aria-pressed={mode === 'edit'} onClick={() => setMode('edit')}><Icon name="compose" size={13} /> {t('Edit')}</button>
                  </div>
                )}
                {kind === 'pdf' && (
                  <div className="segmented" role="group" aria-label={t('Pages or text')}>
                    <button className={mode !== 'text' ? 'active' : ''} aria-pressed={mode !== 'text'} onClick={() => setMode('read')}><Icon name="file" size={13} /> {t('Pages')}</button>
                    <button className={mode === 'text' ? 'active' : ''} aria-pressed={mode === 'text'} disabled={pdf.reading?.scanned} title={pdf.reading?.scanned ? t('No words in this PDF') : t('The words {name} reads of this PDF', { name: bot.name })} onClick={() => setMode('text')}><Icon name="bot" size={13} /> {t('Text')}</button>
                  </div>
                )}
                {(textual || kind === 'pdf') && <span className="divider" />}
                <button className={`icon ${wide ? 'on' : ''}`} title={wide ? t('Show the file list (Esc)') : t('Use the whole width')} aria-label={wide ? t('Show the file list') : t('Use the whole width')} aria-pressed={wide} onClick={() => setWide(!wide)}><Icon name={wide ? 'shrink' : 'expand'} size={15} /></button>
                <button className="icon" title={t('Download')} aria-label={t('Download')} onClick={() => run(() => download(`${fileUrl(bot.id, file.path)}&download=1`, nameOf(file.path)))}><Icon name="download" size={15} /></button>
                <details className="set-menu">
                  <summary className="icon" title={t('More')} aria-label={t('More for {name}', { name: nameOf(file.path) })}><Icon name="more" /></summary>
                  <div className="set-menu-items wide" onClick={(e) => (e.target as HTMLElement).closest('button') && e.currentTarget.closest('details')!.removeAttribute('open')}>
                    {onServer() && opensInItsApp(file.path) && <button onClick={openHere}><Icon name="external" size={14} /> {t('Open on this Mac')}</button>}
                    {onServer() && <button onClick={() => run(() => api('POST', '/api/reveal', { botId: bot.id, path: file.path }))}><Icon name="folder" size={14} /> {t('Show in Finder')}</button>}
                    {onServer() && <hr />}
                    <button className="danger" onClick={remove}><Icon name="trash" size={14} /> {t('Delete file')}</button>
                  </div>
                </details>
                {(mode === 'edit' || dirty) && textual && <button className="primary" disabled={!dirty} onClick={save}>{dirty ? t('Save') : t('Saved')}</button>}
              </div>
              <FileMeta bot={bot} path={file.path} size={file.size} pages={pdf.reading?.pages} entries={entries} changes={changes} seeChange={seeChange} />
              {file.path === INSTRUCTIONS && (
                <p className="faint">
                  {t('The bot’s own instructions, loaded into every conversation. It keeps this file up to date itself; you can edit it too.')}
                  {draft.length > limit && <span className="err"> {t('It is {length} characters long; only the first {limit} are loaded.', { length: draft.length.toLocaleString(locale()), limit: limit.toLocaleString(locale()) })}</span>}
                </p>
              )}
              {kind === 'pdf' && pdf.reading?.scanned && (
                <div className="pv-note">
                  <Icon name="info" size={15} />
                  <div>
                    {t('No words in this PDF: its {count, plural, one {page is a scanned picture} other {pages are scanned pictures}}.', { count: pdf.reading.pages })}
                    <span> {t('When {name} opens it, it gets no text from it, and nothing on {count, plural, one {the page} other {its pages}} can be found or selected.', { name: bot.name, count: pdf.reading.pages })}</span>
                  </div>
                </div>
              )}
              {kind === 'pdf' ? (
                mode === 'text' ? (
                  <PdfText reading={pdf.reading} error={pdf.error} botName={bot.name} />
                ) : (
                  <Suspense fallback={<p className="muted pv-message">{t('Loading…')}</p>}>
                    <PdfPages key={shown} url={`${fileUrl(bot.id, file.path)}&download=1`} />
                  </Suspense>
                )
              ) : kind === 'sound' ? (
                <SoundPlayer key={shown} url={`${fileUrl(bot.id, file.path)}&download=1`} name={file.path} size={file.size} tooLarge={elsewhere(t('This recording is too large to play here.'))} />
              ) : kind === 'video' ? (
                <VideoPlayer key={shown} url={`${fileUrl(bot.id, file.path)}&download=1`} name={file.path} size={file.size} tooLarge={elsewhere(t('This video is too large to play here.'))} />
              ) : file.binary ? (
                kind === 'picture' ? (
                  <Picture url={`${fileUrl(bot.id, file.path)}&download=1`} name={nameOf(file.path)} />
                ) : (
                  // Text that is too long to load comes as no text at all.
                  elsewhere((file.large ?? !(kind === 'other' || kind === 'text')) ? t('This file is too large to show here.') : t('OpenKumi can’t show this kind of file yet.'))
                )
              ) : mode === 'edit' ? (
                <textarea className="editor" aria-label={t('Contents of {path}', { path: file.path })} value={draft} spellCheck={false} autoFocus={!draft} onChange={(e) => setDraft(e.target.value)} />
              ) : kindOfFile(file.path) === 'markdown' || kindOfFile(file.path) === 'instructions' ? (
                <div className="file-read">
                  <FileLinks.Provider value={(path) => select(path)}>
                    <Markdown text={draft} />
                  </FileLinks.Provider>
                  {!draft.trim() && <p className="muted">{t('This file is empty. Edit it to write something.')}</p>}
                </div>
              ) : kind === 'table' ? (
                <TableView text={draft} tabs={/\.tsv$/i.test(file.path)} />
              ) : (
                <pre className="file-read plain">{draft}</pre>
              )}
            </>
          ) : (
            <p className="muted file-empty">{open ? t('Loading…') : t('Choose a file to read or edit it.')}</p>
          )}
        </div>
      </div>
    </>
  )
}

/**
 * What is known of a file: for the instructions and memory, who changed it last and when, from
 * the recorded changes; for a working file, only when it changed, since those are not recorded.
 */
function FileMeta({ bot, path, size, pages, entries, changes, seeChange }: { bot: Bot; path: string; size: number; pages?: number; entries: FileEntry[] | null; changes: HistoryEntry[]; seeChange: (id: string) => void }) {
  const modified = entries?.find((e) => e.path === path)?.modified
  const counted = pages ? ` · ${t('{count, plural, one {# page} other {# pages}}', { count: pages })}` : ''
  if (!isRecorded(path)) {
    return (
      <p className="file-meta">
        {t('Working file')}{modified ? ` · ${t('changed {when}', { when: since(modified) })}` : ''} · {sizeOf(size)}{counted} · {t('Changes to working files are not recorded.')}
      </p>
    )
  }
  const last = lastChange(changes, path)
  return (
    <p className="file-meta">
      {last ? <>{t('{who} changed this {when}', { who: authorOf(last, bot.name), when: since(last.time) })} · </> : modified ? <>{t('Changed {when}', { when: since(modified) })} · </> : null}
      {sizeOf(size)}{counted}
      {last && <> · <button className="link" onClick={() => seeChange(last.id)}>{t('See change')}</button></>}
    </p>
  )
}

/** A picture from the workspace, fetched with the access code, as the window cannot ask for it by address. */
function Picture({ url, name }: { url: string; name: string }) {
  const [src, setSrc] = useState<string | null>(null)
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    let made = ''
    let current = true
    request('GET', url)
      .then((res) => res.blob())
      .then((blob) => current && setSrc((made = URL.createObjectURL(blob))), () => current && setFailed(true))
    return () => {
      current = false
      if (made) URL.revokeObjectURL(made)
    }
  }, [url])
  if (failed) return <p className="muted">{t('This picture could not be loaded. Download it to open it.')}</p>
  return <div className="file-picture">{src ? <img src={src} alt={name} /> : <p className="muted">{t('Loading…')}</p>}</div>
}

/** A change, file by file: added, removed and unchanged lines. */
function Diff({ text }: { text: string }) {
  const sign = { add: '+', del: '−', same: ' ', gap: '' }
  return (
    <pre className="diff">
      {parseDiff(text).map(({ file, lines }) => (
        <span key={file} className="diff-file">
          <span className="file">{file}</span>
          {lines.map((line, i) => (
            <span key={i} className={line.kind}>
              {line.kind !== 'gap' && <span className="sign">{sign[line.kind]}</span>}
              {line.text + '\n'}
            </span>
          ))}
        </span>
      ))}
    </pre>
  )
}

function Changes({ bot, entries, switcher, shown, openFile, data, error: failed, showOlder }: {
  bot: Bot
  entries: FileEntry[] | null
  switcher: ReactNode
  shown: string | null
  openFile: (path: string) => void
} & ReturnType<typeof useChanges>) {
  const [openId, setOpenId] = useState<string | null>(shown)
  const [diff, setDiff] = useState<string | null>(null)
  const [error, setError] = useState('')

  useEffect(() => {
    if (!openId) return
    let current = true
    setDiff(null)
    setError('')
    api<{ diff: string }>('GET', `/api/bots/${bot.id}/history/${openId}`).then((d) => current && setDiff(d.diff), (e) => current && setError(e.message))
    return () => {
      current = false
    }
  }, [bot.id, openId])

  const undo = async (entry: HistoryEntry) => {
    if (!confirm(t('Undo “{message}”? Later changes are kept.', { message: entry.message }))) return
    setError('')
    try {
      await api('POST', `/api/bots/${bot.id}/history/${entry.id}/undo`)
      setOpenId(null)
    } catch (e: any) {
      setError(e.message)
    }
  }

  const body = !data ? (
    <p className="muted pad">{failed || t('Loading…')}</p>
  ) : !data.available ? (
    <p className="muted pad">{t('History needs git, which was not found on this computer. Install git and restart OpenKumi to record changes.')}</p>
  ) : (
    <div className="history">
      {error && <div className="notice error">{error}</div>}
      {data.problem && <div className="notice error">{t('Changes are not being recorded right now: {problem}', { problem: data.problem })}</div>}
      {byDay(data.changes).map(({ day, changes }) => (
        <div key={day}>
          <div className="change-day">{day}</div>
          {changes.map((entry) => {
            const only = entry.files.length === 1 && entries?.some((e) => e.path === entry.files[0]) ? entry.files[0] : null
            return (
              <div key={entry.id} className={`change ${openId === entry.id ? 'open' : ''}`}>
                <button className="change-head" aria-expanded={openId === entry.id} onClick={() => setOpenId(openId === entry.id ? null : entry.id)}>
                  <span className={`pill ${entry.author === 'bot' ? 'warn' : ''}`}>{authorOf(entry, bot.name)}</span>
                  <span className="grow title">{entry.message}</span>
                  <span className="time">{clockOf(entry.time)}</span>
                  <span className="twisty"><Icon name="chevron" size={12} /></span>
                </button>
                {openId === entry.id && (
                  <div className="change-body">
                    {diff === null ? <p className="muted">{t('Loading…')}</p> : <Diff text={diff} />}
                    <div className="change-actions">
                      {entry.author !== 'system' && <button onClick={() => undo(entry)}><Icon name="undo" size={14} /> {t('Undo this change…')}</button>}
                      {only && <button className="ghost" onClick={() => openFile(only)}><Icon name="file" size={14} /> {t('Open {name}', { name: nameOf(only) })}</button>}
                    </div>
                  </div>
                )}
              </div>
            )
          })}
        </div>
      ))}
      {data.more && <button className="ghost change-more" onClick={showOlder}>{t('Show older changes')}</button>}
      {!data.changes.length && <p className="muted pad">{t('Nothing has changed yet.')}</p>}
      <p className="faint pad">{t('Changes to its instructions and memory are recorded here, and each can be undone. Changes to working files are not recorded.')}</p>
    </div>
  )
  return (
    <>
      <div className="files-bar">{switcher}</div>
      {body}
    </>
  )
}
