// Dashboards on the computer: each as a card with its first number and recent readings; a dialog to
// start one (the bot, what to keep an eye on, or a starter); a screen that builds it as it will look;
// and the dashboard itself, with what can be done to it in its ⋯ menu. The logic is shared with the
// phone (packages/client/src/dashboards.tsx).
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import type { DashboardDetail, DashboardDraft, DashboardSource, DashboardSpec, DashboardSummary, Sample, Widget } from '@openkumi/shared'
import {
  CHARTS,
  EVERY,
  SOURCES,
  STARTERS,
  type Alert as AlertRule,
  type Builder,
  alertLine,
  boardName,
  chartName,
  complete,
  dismissWord,
  everyShort,
  frequency,
  fromStarter,
  incidentState,
  mark,
  modelUse,
  needWords,
  num,
  plot,
  short,
  shown,
  sourceAbout,
  sourceLines,
  sourceName,
  spark,
  starterAbout,
  starterTitle,
  useBoard,
  useDashboardCard,
  useDraft,
  draftItemOf,
  useBoards,
  useBuilder,
  useFeed,
  useReadiness,
  when,
  widgetLabel,
  widgetOf,
  type Need,
  type Points,
} from '@openkumi/client/dashboards'
import { locale, t } from '@openkumi/client/i18n'
import { api, openDashboard, openSettings, useStore, useSuperpowers } from './store'
import { Icon } from './Icon'
import { FaceHead } from './Mascot'
import { Dialog } from './Modals'
import { Page } from './settingsUi'
import { PageFrame } from './PageFrame'
import './dashboards.css'

/** What the start dialog chose, for the builder it opens to take up once. */
let pending: { bot: string; prompt?: string; starter?: string } | null = null

export function Dashboards({ path, openNav }: { path: string[]; openNav: () => void }) {
  const database = useStore((s) => s.database)
  const [first, second] = path
  const key = database + path.join('/')
  if (first === 'new' && second) return <BuilderPage key={key} bot={second} openNav={openNav} />
  if (first === 'edit' && second) return <EditPage key={key} id={second} openNav={openNav} />
  if (first === 'archived') return <ListPage key={key} openNav={openNav} archived bot={second} />
  if (draftItemOf(first)) return <DraftPage key={key} item={draftItemOf(first)!} openNav={openNav} />
  if (first) return <BoardPage key={key} id={first} openNav={openNav} />
  return <ListPage key={key} openNav={openNav} />
}

/** A bot's dashboards, in its settings. */
export function BotDashboards({ bot }: { bot: string }) {
  return (
    <Page>
      <div className="db-in-settings">
        <BoardList bot={bot} />
      </div>
    </Page>
  )
}

function Head({ title, back, openNav, children }: { title: string; back?: () => void; openNav: () => void; children?: ReactNode }) {
  return (
    <header>
      <button className="icon menu" aria-label={t('Menu')} onClick={openNav}>
        <Icon name="menu" size={18} />
      </button>
      {back && (
        <button className="icon" aria-label={t('Back')} title={t('Back')} onClick={back}>
          <Icon name="back" />
        </button>
      )}
      <div className="heading">
        <span className="title">{title}</span>
      </div>
      {children}
    </header>
  )
}

// ---- the list

function ListPage({ openNav, archived, bot }: { openNav: () => void; archived?: boolean; bot?: string }) {
  const boards = useBoards(bot)
  const [starting, setStarting] = useState(false)
  const live = (boards?.pinned.length ?? 0) + (boards?.others.length ?? 0)
  return (
    <div className="parts">
      <Head title={archived ? t('Archived dashboards') : boardName()} back={archived ? () => openDashboard() : undefined} openNav={openNav}>
        {!archived && live > 0 && (
          <button className="primary" onClick={() => setStarting(true)}>
            <Icon name="plus" size={14} /> {t('New dashboard')}
          </button>
        )}
      </Head>
      <div className="db-scroll">
        <section className="db-page">{archived ? <ArchivedList bot={bot} /> : <BoardList />}</section>
      </div>
      {starting && <StartDialog close={() => setStarting(false)} />}
    </div>
  )
}

function BoardList({ bot }: { bot?: string }) {
  const boards = useBoards(bot)
  const bots = useStore((s) => s.bots)
  const connected = useStore((s) => s.connected)
  const [starting, setStarting] = useState(false)
  const owner = bots.find((b) => b.id === bot)
  if (!boards) return <p className="db-quiet">{t('Dashboards unavailable')}</p>
  const live = boards.pinned.length + boards.others.length
  if (!live)
    return (
      <div className="db-start-page">
        {!connected && <p className="db-error">{t('Reconnecting…')}</p>}
        <h1>{owner ? t('What should {bot} keep an eye on?', { bot: owner.name }) : t('What should a bot keep an eye on?')}</h1>
        <p className="db-sub">{t('It reads the numbers on a schedule and draws them, with no model.')}</p>
        <StartForm initial={bot} />
        {boards.archived.length > 0 && <ArchivedLink n={boards.archived.length} bot={bot} />}
      </div>
    )
  return (
    <div className="db-list">
      {!connected && <p className="db-error">{t('Reconnecting…')}</p>}
      {bot && (
        <div className="db-list-head">
          <button className="primary" onClick={() => setStarting(true)}>
            <Icon name="plus" size={14} /> {t('New dashboard')}
          </button>
        </div>
      )}
      {boards.alerts.map((d) => (
        <button key={d.id} className="db-banner" onClick={() => openDashboard(d.id)}>
          <Icon name="bell" size={17} />
          <span>
            <b>{d.notice!.body}</b>
            <small>{d.title}</small>
          </span>
          <Icon name="chevron" size={14} />
        </button>
      ))}
      {boards.pinned.length > 0 && (
        <section>
          <h2 className="db-h">
            <Icon name="pin" size={13} /> {t('Pinned')}
          </h2>
          <div className="db-cards wide">{boards.pinned.map((d) => <BoardCard key={d.id} d={d} wide />)}</div>
        </section>
      )}
      {boards.others.length > 0 && (
        <section>
          {boards.pinned.length > 0 && <h2 className="db-h">{t('All')}</h2>}
          <div className="db-cards">{boards.others.map((d) => <BoardCard key={d.id} d={d} />)}</div>
        </section>
      )}
      {boards.archived.length > 0 && <ArchivedLink n={boards.archived.length} bot={bot} />}
      {starting && <StartDialog bot={bot} close={() => setStarting(false)} />}
    </div>
  )
}

function ArchivedLink({ n, bot }: { n: number; bot?: string }) {
  return (
    <button className="db-row-link" onClick={() => openDashboard('archived', bot)}>
      <Icon name="archive" size={16} />
      <span>{t('Archived')}</span>
      <small>{n}</small>
      <Icon name="chevron" size={14} />
    </button>
  )
}

function ArchivedList({ bot }: { bot?: string }) {
  const boards = useBoards(bot)
  const bots = useStore((s) => s.bots)
  const connected = useStore((s) => s.connected)
  const [error, setError] = useState('')
  if (!boards) return null
  if (!boards.archived.length) return <p className="db-quiet">{t('No archived dashboards')}</p>
  return (
    <div className="db-list">
      {error && <p className="db-error">{error}</p>}
      <div className="db-group">
        {boards.archived.map((d) => {
          const owner = bots.find((b) => b.id === d.botId)
          return (
            <div key={d.id} className="db-line">
              {owner && <FaceHead bot={owner} size={28} />}
              <button className="db-line-main" onClick={() => openDashboard(d.id)}>
                <b>{d.title}</b>
                <small>{t('Archived {time}', { time: when(d.updated) })}</small>
              </button>
              <button
                disabled={!connected}
                onClick={() => api('PATCH', '/api/dashboards/' + encodeURIComponent(d.id), { revision: d.revision, action: 'paused' }).catch((e) => setError(e.message))}
              >
                {t('Restore')}
              </button>
            </div>
          )
        })}
      </div>
      <p className="db-quiet">{t('Restored dashboards come back paused.')}</p>
    </div>
  )
}

/** A dashboard in the list: its first number and the last few readings, whose bot, and what is worth saying. */
function BoardCard({ d, wide }: { d: DashboardSummary; wide?: boolean }) {
  const bot = useStore((s) => s.bots.find((b) => b.id === d.botId))
  const h = d.headline
  const m = mark(d)
  const stale = d.stale || h?.error
  return (
    <button className={`db-card ${wide ? 'wide' : ''} ${stale ? 'stale' : ''}`} onClick={() => openDashboard(d.id)}>
      <span className="db-card-top">
        {wide && bot && <FaceHead bot={bot} size={22} />}
        <span className={wide ? 'db-card-name' : 'db-card-title'}>{d.title}</span>
        {m && (wide || m.tone !== 'quiet') && <Chip text={m.text} tone={m.tone} />}
      </span>
      <span className="db-value">
        {h?.value === undefined ? '—' : wide ? num(h.value) : short(h.value)}
        {wide && h && <small>{h.title}</small>}
      </span>
      {h && h.recent.length > 1 && h.chart !== 'number' ? <Spark values={h.recent} bars={h.chart === 'bars'} height={wide ? 52 : 36} /> : <span className="db-spark-none" />}
      <span className="db-card-foot">
        {!wide && bot && <FaceHead bot={bot} size={16} />}
        <span className={d.stale && !wide ? 'db-error' : ''}>
          {d.stale && !wide ? t('Check access') : [bot?.name, when(h?.at), wide && d.widgets && d.widgets > 1 ? t('+{n} more', { n: d.widgets - 1 }) : ''].filter(Boolean).join(' · ')}
        </span>
      </span>
    </button>
  )
}

// ---- starting one

function StartDialog({ bot, close }: { bot?: string; close: () => void }) {
  return (
    <Dialog title={t('New dashboard')} close={close} wide>
      <div className="form">
        <StartForm initial={bot} after={close} />
      </div>
    </Dialog>
  )
}

/**
 * The start of a dashboard: the bot, what to keep an eye on (which the bot's model drafts), and the
 * starters, each saying whether it is ready for that bot.
 */
function StartForm({ initial, after, onStart }: { initial?: string; after?: () => void; onStart?: (start: NonNullable<typeof pending>) => void }) {
  const bots = useStore((s) => s.bots)
  const connected = useStore((s) => s.connected)
  const [bot, setBot] = useState(initial && bots.some((b) => b.id === initial) ? initial : (bots[0]?.id ?? ''))
  const name = bots.find((b) => b.id === bot)?.name ?? ''
  const { need } = useReadiness(bot)
  const [prompt, setPrompt] = useState('')
  const go = (start: { prompt?: string; starter?: string }) => {
    after?.()
    if (onStart) return onStart({ bot, ...start })
    pending = { bot, ...start }
    openDashboard('new', bot)
  }
  return (
    <div className="db-start">
      <BotChip bot={bot} choose={setBot} />
      <textarea
        aria-label={t('What should {bot} keep an eye on?', { bot: name })}
        value={prompt}
        rows={3}
        maxLength={1200}
        onChange={(e) => setPrompt(e.target.value)}
        onKeyDown={(e) => e.key === 'Enter' && (e.metaKey || e.ctrlKey) && prompt.trim() && connected && go({ prompt })}
        placeholder={t('What should {bot} keep an eye on? For example: “Track automation runs and tell me when they reach 10.”', { bot: name })}
      />
      <div className="db-ask">
        <button className="primary" disabled={!connected || !prompt.trim()} onClick={() => go({ prompt })}>
          <Icon name="sparkles" size={14} /> {t('Draft it')}
        </button>
        <small>{t('{bot}’s model drafts it once. You check every source before saving.', { bot: name })}</small>
      </div>
      <h3 className="db-h">{t('Or start from')}</h3>
      <div className="db-starters">
        {STARTERS.map((s) => {
          const n: Need = s.id === 'activity' ? 'ready' : need(s.source)
          return (
            <button key={s.id} className="db-starter" onClick={() => go({ starter: s.id })}>
              <SourceMark source={s.source} />
              <span className="grow">
                <b>{starterTitle(s)}</b>
                <small>{starterAbout(s)}</small>
              </span>
              <Chip text={needWords(n, s.source)} tone={n === 'ready' ? 'ok' : 'quiet'} />
            </button>
          )
        })}
        <button className="db-starter" onClick={() => go({})}>
          <span className="db-mark plain">
            <Icon name="plus" size={15} />
          </span>
          <span className="grow">
            <b>{t('Start empty')}</b>
          </span>
          <Icon name="chevron" size={14} />
        </button>
      </div>
    </div>
  )
}

/** The bot a dashboard is for: pressed, a menu of the bots. A dashboard reads with its bot's sign-ins and keys. */
function BotChip({ bot, choose }: { bot: string; choose: (id: string) => void }) {
  const bots = useStore((s) => s.bots)
  const current = bots.find((b) => b.id === bot)
  const [open, setOpen] = useState(false)
  const box = useRef<HTMLDivElement>(null)
  useDismiss(box, open, () => setOpen(false))
  return (
    <div className="db-botchip-box" ref={box}>
      <button className="db-botchip" aria-haspopup="menu" aria-expanded={open} aria-label={t('For {name}', { name: current?.name ?? '' })} onClick={() => setOpen(!open)}>
        {current && <FaceHead bot={current} size={24} />}
        <span>{current?.name}</span>
        <Icon name="chevron" size={13} />
      </button>
      {open && (
        <div className="sort-menu db-bot-menu" role="menu" aria-label={t('Which bot?')}>
          <h4>{t('A dashboard reads with its bot’s sign-ins and keys.')}</h4>
          {bots.map((b) => (
            <button key={b.id} role="menuitemradio" aria-checked={b.id === bot} className="sort-item" onClick={() => (choose(b.id), setOpen(false))}>
              <FaceHead bot={b} size={24} />
              <span className="grow">
                {b.name}
                <small>{b.description}</small>
              </span>
              {b.id === bot && <Icon name="check" size={14} />}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

function useDismiss(box: React.RefObject<HTMLElement | null>, open: boolean, close: () => void) {
  useEffect(() => {
    if (!open) return
    const away = (e: MouseEvent) => !box.current?.contains(e.target as Node) && close()
    const key = (e: KeyboardEvent) => e.key === 'Escape' && (e.stopPropagation(), close())
    document.addEventListener('mousedown', away)
    window.addEventListener('keydown', key, true)
    return () => {
      document.removeEventListener('mousedown', away)
      window.removeEventListener('keydown', key, true)
    }
  }, [open, close, box])
}

// ---- building one

/** A new dashboard: what the start chose, or, come straight here (from a bot's conversation), the start itself. */
function BuilderPage({ bot, openNav }: { bot: string; openNav: () => void }) {
  const [start, setStart] = useState(() => {
    const taken = pending?.bot === bot ? pending : null
    pending = null
    return taken
  })
  const name = useStore((s) => s.bots.find((b) => b.id === bot)?.name ?? '')
  if (!start || start.bot !== bot)
    return (
      <div className="parts">
        <Head title={t('New dashboard')} back={() => openDashboard()} openNav={openNav} />
        <div className="db-scroll">
          <section className="db-page">
            <div className="db-start-page">
              <h1>{t('What should {bot} keep an eye on?', { bot: name })}</h1>
              <p className="db-sub">{t('It reads the numbers on a schedule and draws them, with no model.')}</p>
              <StartForm initial={bot} onStart={(chosen) => (chosen.bot === bot ? setStart(chosen) : ((pending = chosen), openDashboard('new', chosen.bot)))} />
            </div>
          </section>
        </div>
      </div>
    )
  return <Editor key={JSON.stringify(start)} bot={bot} starter={start.starter} prompt={start.prompt} openNav={openNav} />
}

/** A bot's draft from its chat card: set up and saved like a new one, under the id the card keeps. */
function DraftPage({ item, openNav }: { item: number; openNav: () => void }) {
  const { draft, saved, error, board, apply } = useDraft(item)
  // Saved already, here or on another device: the card's draft is that dashboard now.
  useEffect(() => {
    if (saved) openDashboard(saved.id)
  }, [saved])
  if (!draft || saved)
    return (
      <div className="parts">
        <Head title={t('New dashboard')} back={() => openDashboard()} openNav={openNav} />
        <div className="db-scroll">
          <section className="db-page">
            <p className={error ? 'db-error' : 'db-quiet'}>{error || t('Loading…')}</p>
          </section>
        </div>
      </div>
    )
  return <Editor key={board?.id} bot={draft.botId} draft={draft} board={board} apply={apply} openNav={openNav} />
}

/** A dashboard a bot proposed in its chat: its numbers as the report had them, and Review, or Open once saved. */
export function DashboardCard({ item, draft }: { item: number; draft: DashboardDraft }) {
  const card = useDashboardCard(item, draft)
  return (
    <div className="msg report-card dashboard-card" data-item={item}>
      <span className="rc-tile">
        <Icon name="table" size={18} />
      </span>
      <div className="rc-main">
        <strong>{card.title}</strong>
        {card.detail && <span className="db-small">{card.detail}</span>}
      </div>
      {card.metrics.length > 0 && (
        <div className="dashboard-readings">
          {card.metrics.map((m) => (
            <div key={m.id}>
              <span className="db-small">{m.title}</span>
              <strong>{m.value}</strong>
            </div>
          ))}
        </div>
      )}
      <button className="primary" onClick={() => openDashboard(card.id)}>
        {card.action}
      </button>
    </div>
  )
}

function EditPage({ id, openNav }: { id: string; openNav: () => void }) {
  const board = useBoard(id)
  if (!board.d)
    return (
      <div className="parts">
        <Head title={t('Edit dashboard')} back={() => openDashboard(id)} openNav={openNav} />
        <div className="db-scroll">
          <section className="db-page">
            <p className={board.error ? 'db-error' : 'db-quiet'}>{board.error || t('Loading…')}</p>
          </section>
        </div>
      </div>
    )
  return <Editor bot={board.d.botId} board={board.d} openNav={openNav} />
}

type Open = { kind: 'add' } | { kind: 'widget'; w: Widget; fresh: boolean } | { kind: 'alert' } | undefined

function Editor({ bot, board, starter, prompt, draft, apply, openNav }: { bot: string; apply?: () => void; board?: DashboardDetail; starter?: string; prompt?: string; draft?: { spec: DashboardSpec; item: number }; openNav: () => void }) {
  const owner = useStore((s) => s.bots.find((b) => b.id === bot))
  const name = owner?.name ?? ''
  const connected = useStore((s) => s.connected)
  const readiness = useReadiness(bot)
  const [first] = useState(() => (starter ? fromStarter(starter, readiness.keysFor) : undefined))
  const b = useBuilder({ bot, board, start: { spec: first?.spec ?? draft?.spec }, draftItem: draft?.item })
  const [open, setOpen] = useState<Open>(() => {
    const w = first?.open && first.spec.widgets.find((x) => x.id === first.open)
    return w ? { kind: 'widget', w, fresh: false } : undefined
  })
  const asked = useRef(false)
  useEffect(() => {
    if (prompt && !asked.current && connected) {
      asked.current = true
      void b.draft(prompt)
    }
  }, [prompt, connected, b])
  const leave = () => (board ? openDashboard(board.id) : openDashboard())
  const save = async () => {
    const saved = await b.save()
    if (saved) openDashboard(board ? board.id : saved)
  }
  const unset = b.spec.widgets.filter((w) => !complete(w)).length
  return (
    <div className="parts">
      <Head title={board ? t('Edit dashboard') : t('New dashboard')} back={leave} openNav={openNav}>
        <button onClick={leave}>{t('Cancel')}</button>
        <button className="primary" disabled={!b.ready || !!b.busy || !connected} onClick={() => void save()}>
          {b.busy === 'save' ? t('Saving…') : t('Save')}
        </button>
      </Head>
      <div className="db-scroll">
        <section className="db-page db-builder">
          {!connected && <p className="db-error">{t('Reconnecting…')}</p>}
          {b.busy === 'draft' ? (
            <div className="db-tint">
              <span className="db-spinner" />
              <span>{t('{bot} is drafting your dashboard…', { bot: name })}</span>
            </div>
          ) : (
            b.drafted && (
              <div className="db-tint">
                <Icon name="sparkles" size={16} />
                <span>
                  {t('{bot} drafted this from “{prompt}”. Check each source; nothing is read with a model.', { bot: name, prompt: b.drafted.prompt })}{' '}
                  <button className="db-link" onClick={b.undo}>
                    {t('Undo')}
                  </button>
                </span>
              </div>
            )
          )}
          <span className="db-status">
            {owner && <FaceHead bot={owner} size={22} />}
            <span>{name}</span>
          </span>
          {/* Nothing to change while the bot drafts: its draft would take the place of what was changed. */}
          {b.busy !== 'draft' && (<>
          <input
            className="db-title-input"
            aria-label={t('Dashboard name')}
            value={b.spec.title}
            maxLength={80}
            placeholder={b.spec.widgets[0]?.title || t('Untitled dashboard')}
            onChange={(e) => b.setTitle(e.target.value)}
          />
          {apply && b.spec === draft?.spec && (
            <button className="db-row-link" onClick={apply}>{t('Review design on existing dashboard')}</button>
          )}
          {draft && board && <p className="db-quiet">{t('Saving updates this dashboard and keeps its history and alerts.')}</p>}
          {b.spec.view && (
            <>
              <div className="db-status">
                <strong>{t('Custom view')}</strong>
                <button className="db-link" onClick={b.removeDesign}>{t('Remove design')}</button>
              </div>
              {b.spec.view.table && <p className="db-quiet">{t('Filter data')} · {b.spec.view.table.field} · {b.spec.view.table.columns.join(', ')}</p>}
              {b.html && <PageFrame dashboard title={b.spec.title} html={b.html} height={320} />}
            </>
          )}
          <div className="db-tiles">
            {b.spec.widgets.map((w) => {
              const r = b.readings[w.id]
              return (
                <Tile
                  key={w.id}
                  w={w}
                  unset={!complete(w)}
                  reading={r?.reading}
                  sample={r?.sample}
                  error={r?.error}
                  wide={w.source === 'linear'}
                  foot={complete(w) ? frequency(w.every) : sourceName(w.source)}
                  onClick={() => setOpen({ kind: 'widget', w, fresh: false })}
                />
              )
            })}
            {b.spec.widgets.length < 8 && (
              <button className="db-add" onClick={() => setOpen({ kind: 'add' })}>
                <Icon name="plus" size={15} /> {t('Add widget')}
              </button>
            )}
          </div>
          {unset > 0 && <p className="db-quiet">{t('{count, plural, one {# widget needs setting up before saving.} other {# widgets need setting up before saving.}}', { count: unset })}</p>}
          {b.spec.widgets.length > 0 && (
            <div className="db-group">
              <button className="db-line db-line-button" disabled={!b.numeric.length} onClick={() => setOpen({ kind: 'alert' })}>
                <Icon name="bell" size={17} />
                <span className="db-line-main">
                  <b>{b.alert ? alertLine(b.spec) : t('No alert')}</b>
                  <small>
                    {b.alert
                      ? b.alert.investigate
                        ? t('{bot}’s model looks into each crossing', { bot: name })
                        : t('Tells you once per crossing · no model')
                      : t('Tell me when a number crosses a line')}
                  </small>
                </span>
                <Icon name="chevron" size={14} />
              </button>
              <label className="db-line">
                <span className="db-line-main">
                  <b>{t('{bot} comments after each refresh', { bot: name })}</b>
                  <small>{t('Uses {bot}’s model every time', { bot: name })}</small>
                </span>
                <input type="checkbox" role="switch" className="switch" checked={b.spec.commentary} onChange={(e) => b.setCommentary(e.target.checked)} />
              </label>
            </div>
          )}
          {b.spec.widgets.length > 0 && (
            <p className="db-quiet">
              {modelUse(b.spec)} · {t('Saving reads every source once more.')}
            </p>
          )}
          </>)}
          {b.error && <p className="db-error">{b.error}</p>}
        </section>
      </div>
      {open?.kind === 'add' && (
        <AddDialog
          bot={bot}
          name={name}
          b={b}
          close={() => setOpen(undefined)}
          pick={(source) => {
            const w = widgetOf(source, readiness.keysFor(source))
            if (source === 'runs' || source === 'tokens') return (b.add(w), setOpen(undefined))
            setOpen({ kind: 'widget', w, fresh: true })
          }}
        />
      )}
      {open?.kind === 'widget' && (
        <WidgetDialog
          bot={bot}
          name={name}
          w={open.w}
          fresh={open.fresh}
          unsaved={!board?.spec.widgets.some((x) => x.id === open.w.id)}
          index={b.spec.widgets.findIndex((x) => x.id === open.w.id)}
          count={b.spec.widgets.length}
          close={() => setOpen(undefined)}
          done={(w) => (open.fresh ? b.add(w) : b.update(w), setOpen(undefined))}
          move={(by) => {
            const at = b.spec.widgets.findIndex((x) => x.id === open.w.id)
            b.move(at, at + by)
          }}
          removesDesign={b.spec.view?.ids.includes(open.w.id)}
          remove={() => (b.remove(open.w.id), setOpen(undefined))}
        />
      )}
      {open?.kind === 'alert' && <AlertDialog spec={b.spec} numeric={b.numeric} name={name} rule={b.alert} close={() => setOpen(undefined)} done={(a) => (b.setAlert(a), setOpen(undefined))} />}
    </div>
  )
}

function AddDialog({ bot, name, b, close, pick }: { bot: string; name: string; b: Builder; close: () => void; pick: (s: DashboardSource) => void }) {
  const { need } = useReadiness(bot)
  const has = (s: DashboardSource) => b.spec.widgets.some((w) => w.source === s)
  const ready = SOURCES.filter((s) => need(s) === 'ready' || need(s) === 'link')
  const later = SOURCES.filter((s) => !ready.includes(s))
  const setUp = (s: DashboardSource) => {
    close()
    openSettings('bots', bot, s === 'sentry' || (s === 'linear' && need('linear') === 'key') ? 'secrets' : 'superpowers')
  }
  return (
    <Dialog title={t('Add a widget')} close={close} wide>
      <div className="form">
        <h3 className="db-h">{t('Ready for {bot}', { bot: name })}</h3>
        <div className="db-group">
          {ready.map((s) => {
            const added = (s === 'runs' || s === 'tokens') && has(s)
            return (
              <button key={s} className="db-line db-line-button" disabled={added} onClick={() => pick(s)}>
                <SourceMark source={s} />
                <span className="db-line-main">
                  <b>{sourceName(s)}</b>
                  <small>{sourceAbout(s)}</small>
                </span>
                {added ? <Chip text={t('Added')} tone="fresh" /> : <Icon name={s === 'runs' || s === 'tokens' ? 'plus' : 'chevron'} size={14} />}
              </button>
            )
          })}
        </div>
        {later.length > 0 && (
          <>
            <h3 className="db-h">{t('Set up first')}</h3>
            <div className="db-group">
              {later.map((s) => (
                <button key={s} className="db-line db-line-button" onClick={() => setUp(s)}>
                  <SourceMark source={s} />
                  <span className="db-line-main">
                    <b>{sourceName(s)}</b>
                    <small>{sourceAbout(s)}</small>
                  </span>
                  <Chip text={needWords(need(s), s)} />
                </button>
              ))}
            </div>
            <p className="db-quiet">{t('Keys stay in {bot}’s vault. A dashboard names the key, never its value.', { bot: name })}</p>
          </>
        )}
      </div>
    </Dialog>
  )
}

function WidgetDialog({ bot, name, w: given, fresh, unsaved, index, count, close, done, move, removesDesign, remove }: {
  bot: string
  name: string
  w: Widget
  fresh: boolean
  /** Not on the dashboard as it was saved: a new one, or one of a starter. */
  unsaved: boolean
  index: number
  count: number
  close: () => void
  done: (w: Widget) => void
  move: (by: number) => void
  removesDesign?: boolean
  remove: () => void
}) {
  const [w, set] = useState(given)
  const patch = (p: Partial<Widget>) => set((x) => ({ ...x, ...p }))
  const { keys, keysFor, linearConnected } = useReadiness(bot)
  // A new widget made before the bot's keys came (a starter's) takes the first that fits once they come.
  // A saved widget keeps how it was read, and a key the owner chose stays.
  const offered = keysFor(w.source)[0]
  useEffect(() => {
    if (unsaved && offered && (w.source === 'sentry' || w.source === 'linear')) set((x) => (x.account ? x : { ...x, account: offered }))
  }, [offered, unsaved])
  const feed = useFeed(w.source === 'json' ? w.target : '')
  const fallback = w.source === 'json' || w.source === 'report' ? w.field.replace(/^kpi:/, '') : sourceName(w.source)
  // A new Linear widget is read with a key or the superpower: one of them has to be there.
  const ok = complete({ ...w, title: w.title || fallback }) && !(unsaved && w.source === 'linear' && !w.account && !linearConnected)
  const finish = () => done({ ...w, title: w.title.trim() || fallback })
  const vault = () => (close(), openSettings('bots', bot, 'secrets'))
  return (
    <Dialog title={sourceName(w.source)} close={close} wide>
      <div className="form">
        {(w.source === 'runs' || w.source === 'tokens') && <p className="db-quiet">{widgetLabel(w)}</p>}
        {w.source === 'report' && (
          <>
            <label>
              {t('Report file')}
              <input className="db-mono" value={w.target} placeholder="files/reports/weekly/YYYY-MM-DD.json" spellCheck={false} onChange={(e) => patch({ target: e.target.value.trim() })} />
              <small className="db-hint">{t('Use YYYY-MM-DD.json for the latest dated file. Checks read the file without running the automation.')}</small>
            </label>
            <label>
              {t('Field')}
              <input className="db-mono" value={w.field} placeholder="totals.visitors" spellCheck={false} onChange={(e) => patch({ field: e.target.value.trim() })} />
              <small className="db-hint">{t('Use a field path such as totals.visitors or a KPI label such as kpi:Visitors.')}</small>
            </label>
          </>
        )}
        {w.source === 'json' && (
          <>
            <label>
              {t('Address')}
              <input className="db-mono" value={w.target} placeholder="https://example.org/data.json" spellCheck={false} onChange={(e) => patch({ target: e.target.value.trim() })} />
              <small className="db-hint">{t('A public https address with no sign-in, query or # in it. It is read from {bot}’s computer.', { bot: name })}</small>
            </label>
            {feed.loading && <span className="db-spinner" />}
            {feed.error && <p className="db-error">{feed.error}</p>}
            {feed.feed && (
              <div className="db-field-pick">
                <span className="db-label">{t('Numbers in this feed')}</span>
                <div className="db-group" role="radiogroup" aria-label={t('Numbers in this feed')}>
                  {feed.feed.numbers.length ? (
                    feed.feed.numbers.map((n) => (
                      <button
                        key={n.path}
                        role="radio"
                        aria-checked={w.field === n.path}
                        className="db-line db-line-button"
                        onClick={() => patch({ field: n.path, title: !w.title || w.title === w.field ? n.path : w.title })}
                      >
                        <span className={`db-radio ${w.field === n.path ? 'on' : ''}`} />
                        <span className="db-line-main db-mono">{n.path}</span>
                        <b className="db-num">{num(n.value)}</b>
                      </button>
                    ))
                  ) : (
                    <p className="db-quiet">{t('No numbers in this feed')}</p>
                  )}
                </div>
                <small className="db-hint">{feed.feed.more ? t('Read once, just now. {n} more not listed.', { n: feed.feed.more }) : t('Read once, just now.')}</small>
              </div>
            )}
            <label>
              {t('Field')}
              <input className="db-mono" value={w.field} placeholder="prices.0.amount" spellCheck={false} onChange={(e) => patch({ field: e.target.value.trim() })} />
              <small className="db-hint">{t('Picked from the numbers above, or written with dots.')}</small>
            </label>
          </>
        )}
        {w.source === 'posthog' && (
          <>
            <label>
              {t('Event')}
              <input value={w.field} placeholder="signed_up" spellCheck={false} onChange={(e) => patch({ field: e.target.value })} />
            </label>
            {w.account && (
              <label>
                {t('Project ID')}
                <input value={w.target} inputMode="numeric" onChange={(e) => patch({ target: e.target.value })} />
              </label>
            )}
            <small className="db-hint">{w.account ? t('Read with the key “{key}”.', { key: w.account }) : t('Read through {bot}’s PostHog superpower, in the project PostHog has open for it.', { bot: name })}</small>
            {w.account && (
              <button className="db-link" onClick={() => patch({ account: '', target: '' })}>
                {t('Read through {bot}’s PostHog superpower instead', { bot: name })}
              </button>
            )}
          </>
        )}
        {w.source === 'sentry' && (
          <>
            <div className="db-field-pick">
              <span className="db-label">{t('Key')}</span>
              <div className="db-group">
                {keys('sentry').map((k) => (
                  <button key={k} role="radio" aria-checked={w.account === k} className="db-line db-line-button" onClick={() => patch({ account: k })}>
                    <span className={`db-radio ${w.account === k ? 'on' : ''}`} />
                    <span className="db-line-main">{k}</span>
                  </button>
                ))}
                <button className="db-line db-line-button" onClick={vault}>
                  <Icon name="key" size={15} />
                  <span className="db-line-main">{t('Manage keys')}</span>
                  <Icon name="chevron" size={14} />
                </button>
              </div>
            </div>
            <label>
              {t('Organization slug')}
              <input value={w.field} placeholder="my-company" spellCheck={false} onChange={(e) => patch({ field: e.target.value })} />
            </label>
            <label>
              {t('Project ID')}
              <input value={w.target} placeholder="4501234" inputMode="numeric" onChange={(e) => patch({ target: e.target.value })} />
            </label>
          </>
        )}
        {w.source === 'linear' && (
          <>
            <div className="db-field-pick">
              <span className="db-label">{t('Read with')}</span>
              <div className="db-group">
                <button role="radio" aria-checked={!w.account} disabled={!linearConnected} className="db-line db-line-button" onClick={() => patch({ account: '' })}>
                  <span className={`db-radio ${!w.account ? 'on' : ''}`} />
                  <span className="db-line-main">
                    <b>{t('{bot}’s Linear superpower', { bot: name })}</b>
                    <small>{linearConnected ? t('Recent issues, closed ones too') : t('Not signed in')}</small>
                  </span>
                </button>
                {keys('linear').map((k) => (
                  <button key={k} role="radio" aria-checked={w.account === k} className="db-line db-line-button" onClick={() => patch({ account: k })}>
                    <span className={`db-radio ${w.account === k ? 'on' : ''}`} />
                    <span className="db-line-main">
                      <b>{k}</b>
                      <small>{t('Open issues only')}</small>
                    </span>
                  </button>
                ))}
              </div>
            </div>
            <label>
              {w.account ? t('Team UUID') : t('Team')}
              <input value={w.target} spellCheck={false} onChange={(e) => patch({ target: e.target.value })} />
            </label>
          </>
        )}
        <label>
          {t('Title')}
          <input value={w.title} maxLength={64} placeholder={fallback || t('Title')} onChange={(e) => patch({ title: e.target.value })} />
        </label>
        {w.source !== 'linear' && (
          <div className="db-field-pick">
            <span className="db-label">{t('Show as')}</span>
            <Segmented value={w.chart} options={CHARTS.map((c) => [c, chartName(c)] as const)} onChange={(chart) => patch({ chart })} label={t('Show as')} />
          </div>
        )}
        <div className="db-field-pick">
          <span className="db-label">{t('Check every')}</span>
          <Segmented value={w.every} options={EVERY.map((e) => [e, everyShort(e)] as const)} onChange={(every) => patch({ every })} label={t('Check every')} />
          <small className="db-hint">{t('Daily checks are at 09:00 on the computer that runs your bots.')}</small>
        </div>
        <div className="actions db-actions">
          {!fresh && (
            <>
              <button className="ghost" disabled={index <= 0} onClick={() => move(-1)} title={t('Move up')} aria-label={t('Move up')}>
                <Icon name="up" size={14} />
              </button>
              <button className="ghost db-down" disabled={index >= count - 1} onClick={() => move(1)} title={t('Move down')} aria-label={t('Move down')}>
                <Icon name="up" size={14} />
              </button>
              <button className="ghost danger" onClick={remove}>
                {removesDesign ? t('Remove widget and design') : t('Remove widget')}
              </button>
            </>
          )}
          <span className="grow" />
          <button onClick={close}>{t('Cancel')}</button>
          <button className="primary" disabled={!ok} onClick={finish}>
            {fresh ? t('Add') : t('Done')}
          </button>
        </div>
      </div>
    </Dialog>
  )
}

function AlertDialog({ spec, numeric, name, rule, close, done }: { spec: DashboardSpec; numeric: Widget[]; name: string; rule?: AlertRule; close: () => void; done: (a: AlertRule | undefined) => void }) {
  const [a, set] = useState<AlertRule>(rule ?? { widget: numeric[0]?.id ?? '', below: false, threshold: 10, investigate: false })
  const [threshold, setThreshold] = useState(String(rule?.threshold ?? 10))
  const value = Number(threshold.replace(',', '.'))
  const valid = !!numeric.find((w) => w.id === a.widget) && threshold.trim() !== '' && Number.isFinite(value)
  const hasLinear = spec.widgets.some((w) => w.source === 'linear' && w.account)
  return (
    <Dialog title={t('Alert')} close={close} wide>
      <div className="form">
        <div className="db-sentence">
          <span>{t('Tell me when')}</span>
          <select aria-label={t('Widget')} value={a.widget} onChange={(e) => set({ ...a, widget: e.target.value })}>
            {numeric.map((w) => (
              <option key={w.id} value={w.id}>
                {w.title}
              </option>
            ))}
          </select>
          <Segmented value={a.below ? 'below' : 'above'} options={[['above', t('At or above')], ['below', t('Below')]] as const} onChange={(v) => set({ ...a, below: v === 'below' })} label={t('Above or below')} />
          <input aria-label={t('Threshold')} className="db-threshold" value={threshold} inputMode="decimal" onChange={(e) => setThreshold(e.target.value)} />
        </div>
        <div className="db-field-pick">
          <span className="db-label">{t('When it crosses')}</span>
          <div className="db-group" role="radiogroup" aria-label={t('When it crosses')}>
            <button role="radio" aria-checked={!a.investigate} className="db-line db-line-button" onClick={() => set({ ...a, investigate: false })}>
              <span className={`db-radio ${!a.investigate ? 'on' : ''}`} />
              <span className="db-line-main">
                <b>{t('Just tell me')}</b>
                <small>{t('A notification, once per crossing. No model.')}</small>
              </span>
            </button>
            <button role="radio" aria-checked={a.investigate} className="db-line db-line-button" onClick={() => set({ ...a, investigate: true })}>
              <span className={`db-radio ${a.investigate ? 'on' : ''}`} />
              <span className="db-line-main">
                <b>{t('Tell me, and ask {bot} why', { bot: name })}</b>
                <small>
                  {hasLinear
                    ? t('{bot}’s model reads the numbers each time, and can draft a Linear issue for you to approve.', { bot: name })
                    : t('{bot}’s model reads the numbers each time.', { bot: name })}
                </small>
              </span>
            </button>
          </div>
          <small className="db-hint">{t('After telling you, it waits for the number to come back before it can tell you again.')}</small>
        </div>
        <div className="actions db-actions">
          {rule && (
            <button className="ghost danger" onClick={() => done(undefined)}>
              {t('Remove alert')}
            </button>
          )}
          <span className="grow" />
          <button onClick={close}>{t('Cancel')}</button>
          <button className="primary" disabled={!valid} onClick={() => done({ ...a, threshold: value })}>
            {t('Done')}
          </button>
        </div>
      </div>
    </Dialog>
  )
}

// ---- a dashboard

const RANGES = [1, 7, 30] as const

function BoardPage({ id, openNav }: { id: string; openNav: () => void }) {
  const board = useBoard(id)
  const { d, summary, busy } = board
  const bot = useStore((s) => s.bots.find((b) => b.id === (d ?? summary)?.botId))
  const [view, setView] = useState<'custom' | 'widgets'>('custom')
  const [range, setRange] = useState<(typeof RANGES)[number]>(1)
  const [menu, setMenu] = useState(false)
  const [dialog, setDialog] = useState<'sources' | 'activity' | 'review' | 'archive'>()
  const menuBox = useRef<HTMLDivElement>(null)
  useDismiss(menuBox, menu, () => setMenu(false))
  if (!d || !summary)
    return (
      <div className="parts">
        <Head title={summary?.title ?? boardName()} back={() => openDashboard()} openNav={openNav} />
        <div className="db-scroll">
          <section className="db-page">
            <p className={board.error ? 'db-error' : 'db-quiet'}>{board.error || t('Loading…')}</p>
          </section>
        </div>
      </div>
    )
  const active = d.status === 'active'
  const archived = d.status === 'archived'
  const { incident, canInvestigate } = incidentState(d)
  const lastRead = Math.max(0, ...Object.values(d.readings).map((r) => r.latest?.at ?? 0))
  const item = (label: string, icon: Parameters<typeof Icon>[0]['name'], run: () => void, danger?: boolean) => (
    <button role="menuitem" className={`sort-item ${danger ? 'danger' : ''}`} onClick={() => (setMenu(false), run())}>
      <span className="grow">{label}</span>
      <Icon name={icon} size={14} />
    </button>
  )
  return (
    <div className="parts">
      <Head title={d.title} back={() => openDashboard()} openNav={openNav}>
        {active && (
          <button disabled={busy} onClick={board.refresh} title={t('Refresh now')}>
            <Icon name="reload" size={14} /> {busy ? t('Checking…') : t('Refresh')}
          </button>
        )}
        <div className="db-menu-box" ref={menuBox}>
          <button className="icon" aria-haspopup="menu" aria-expanded={menu} aria-label={t('More')} title={t('More')} onClick={() => setMenu(!menu)}>
            <Icon name="more" size={17} />
          </button>
          {menu && (
            <div className="sort-menu" role="menu" aria-label={d.title}>
              {!archived && item(t('Edit'), 'sliders', () => openDashboard('edit', d.id))}
              {!archived && item(d.pinned ? t('Unpin') : t('Pin'), 'pin', board.pin)}
              {!archived && (active ? item(t('Pause checks'), 'pause', board.pause) : item(t('Resume'), 'play', board.resume))}
              {archived ? item(t('Restore'), 'undo', board.restore) : item(t('Archive'), 'archive', () => setDialog('archive'), true)}
            </div>
          )}
        </div>
      </Head>
      <div className="db-scroll">
        <section className="db-page db-board">
          {board.error && <p className="db-error">{board.error}</p>}
          <div className="db-status">
            {bot && <FaceHead bot={bot} size={22} />}
            <span>{bot?.name}</span>
            {archived ? <Chip text={t('Archived')} /> : !active ? <Chip text={t('Paused')} /> : null}
            {d.stale && <Chip text={t('Check access')} tone="error" />}
            {alertLine(d.spec) && <Chip text={alertLine(d.spec)} tone="alert" />}
            <Chip text={modelUse(d.spec)} tone={d.spec.commentary || d.mode === 'investigate' ? 'quiet' : 'ok'} />
            <span className="db-faint">{t('Read at {time}', { time: when(lastRead) })}</span>
          </div>
          {incident && (
            <div className="db-incident">
              <div className="db-incident-head">
                <Icon name="bell" size={17} />
                <span>
                  <b>{incident.body}</b>
                  <small>{when(incident.at)}</small>
                </span>
              </div>
              {incident.report && <p>{incident.report}</p>}
              {incident.action && <p className="db-quiet">{incident.action}</p>}
              <div className="db-incident-actions">
                {canInvestigate && (
                  <button disabled={busy} onClick={board.investigate}>
                    {t('Investigate with model')}
                  </button>
                )}
                {incident.issueUrl && <button onClick={() => window.open(incident.issueUrl, '_blank', 'noopener')}>{t('Open in Linear')}</button>}
                {incident.draft && <button onClick={() => setDialog('review')}>{t('Review issue')}</button>}
                {d.notice && (
                  <button disabled={busy} onClick={board.dismiss}>
                    {dismissWord()}
                  </button>
                )}
              </div>
            </div>
          )}
          {d.tableError && <p className="db-error">{d.tableError}</p>}
          {board.html && (
            <Segmented value={view} options={[['custom', t('Custom view')], ['widgets', t('Widgets & history')]]} onChange={setView} label={t('Dashboard view')} />
          )}
          {board.html && view === 'custom' ? (
            <PageFrame dashboard title={d.title} html={board.html} height={320} />
          ) : (
            <>
              <Segmented value={range} options={RANGES.map((n) => [n, n === 1 ? '24h' : n === 7 ? t('7 days') : t('30 days')] as const)} onChange={setRange} label={t('Range')} />
              <div className="db-tiles big">
                {d.spec.widgets.map((w) => {
                  const r = d.readings[w.id]
                  const points = d.history[w.id]?.filter((p) => p.at >= Date.now() - range * 86400000)
                  return (
                    <Tile key={w.id} w={w} sample={r?.latest} error={r?.error ? t('Stale · {reason}', { reason: r.error }) : undefined} wide={w.source === 'linear'} big foot={`${frequency(w.every)} · ${t('read {time}', { time: when(r?.latest?.at) })}`}>
                      {w.chart !== 'number' &&
                        w.source !== 'linear' &&
                        points &&
                        (points.length > 1 ? <History points={points} bars={w.chart === 'bars'} every={w.every} name={w.title} /> : <small className="db-faint">{t('History starts with the first reading.')}</small>)}
                    </Tile>
                  )
                })}
              </div>
            </>
          )}
          {d.comment && (
            <div className="db-comment">
              <span className="db-label">{t('Bot commentary')}</span>
              <p>{d.comment}</p>
            </div>
          )}
          <div className="db-group">
            <button className="db-line db-line-button" onClick={() => setDialog('sources')}>
              <span className="db-line-main">
                <b>{t('Sources')}</b>
                <small className={d.stale ? 'db-error' : ''}>{d.stale ? t('One or more could not be read') : t('Read at {time}', { time: when(lastRead) })}</small>
              </span>
              <Icon name="chevron" size={14} />
            </button>
            <button className="db-line db-line-button" onClick={() => setDialog('activity')}>
              <span className="db-line-main">
                <b>{t('Activity & usage')}</b>
                <small>{t('{reads} reads · {runs} model runs · {tokens} tokens', { reads: d.reads, runs: d.modelRuns, tokens: num(d.tokens) })}</small>
              </span>
              <Icon name="chevron" size={14} />
            </button>
          </div>
        </section>
      </div>
      {dialog === 'archive' && (
        <Dialog title={t('Archive this dashboard and stop all checks?')} close={() => setDialog(undefined)}>
          <div className="form">
            <p className="db-quiet">{t('Restored dashboards come back paused.')}</p>
            <div className="actions db-actions">
              <span className="grow" />
              <button onClick={() => setDialog(undefined)}>{t('Cancel')}</button>
              <button className="primary db-danger" disabled={busy} onClick={() => void board.archive().then(() => openDashboard())}>
                {t('Archive')}
              </button>
            </div>
          </div>
        </Dialog>
      )}
      {dialog === 'sources' && (
        <Dialog title={t('Sources')} close={() => setDialog(undefined)} wide>
          <div className="form">
            {d.spec.widgets.map((w) => {
              const lines = sourceLines(d, w)
              return (
                <div key={w.id} className="db-source">
                  <b>
                    {w.title} · {sourceName(w.source)}
                  </b>
                  <span>{lines.what}</span>
                  <small>{lines.times}</small>
                  {lines.next && <small>{lines.next}</small>}
                  {lines.error && <small className="db-error">{lines.error}</small>}
                  {(w.account || w.source === 'linear' || w.source === 'posthog') && (
                    <button className="db-link" onClick={() => (setDialog(undefined), openSettings('bots', d.botId, w.account ? 'secrets' : 'superpowers'))}>
                      {t('Account access')}
                    </button>
                  )}
                </div>
              )
            })}
          </div>
        </Dialog>
      )}
      {dialog === 'activity' && (
        <Dialog title={t('Activity & usage')} close={() => setDialog(undefined)} wide>
          <div className="form">
            <div className="db-counts">
              <span>
                <b>{num(d.reads)}</b> {t('Source reads')}
              </span>
              <span>
                <b>{num(d.modelRuns)}</b> {t('Model runs')}
              </span>
              <span>
                <b>{num(d.tokens)}</b> {t('Tokens')}
              </span>
            </div>
            <div className="db-group">
              {d.activity.map((a, i) => (
                <div className="db-line" key={i}>
                  <span className="db-line-main">{a.text}</span>
                  <small className="db-faint">{when(a.at)}</small>
                </div>
              ))}
            </div>
          </div>
        </Dialog>
      )}
      {dialog === 'review' && incident?.draft && <ReviewDialog d={d} board={board} close={() => setDialog(undefined)} />}
    </div>
  )
}

function ReviewDialog({ d, board, close }: { d: DashboardDetail; board: ReturnType<typeof useBoard>; close: () => void }) {
  const draft = d.incident!.draft!
  const [issue, setIssue] = useState({ title: draft.title, description: draft.description, draftId: draft.draftId, incident: d.incident!.id, revision: d.revision })
  const { canApprove, linear } = incidentState(d)
  const send = (approve: boolean) => void board.review(issue, approve).then(close)
  return (
    <Dialog title={t('Review issue')} close={close} wide>
      <div className="form">
        <p className="db-quiet">{['Linear', linear?.account, linear?.target].filter(Boolean).join(' · ')}</p>
        <label>
          {t('Title')}
          <input value={issue.title} onChange={(e) => setIssue({ ...issue, title: e.target.value })} />
        </label>
        <label>
          {t('Description')}
          <textarea rows={6} value={issue.description} onChange={(e) => setIssue({ ...issue, description: e.target.value })} />
        </label>
        <div className="actions db-actions">
          <button className="ghost danger" disabled={board.busy} onClick={() => send(false)}>
            {t('Decline')}
          </button>
          <span className="grow" />
          <button className="primary" disabled={board.busy || !canApprove} onClick={() => send(true)}>
            {t('Create issue in Linear')}
          </button>
        </div>
      </div>
    </Dialog>
  )
}

// ---- parts

function Chip({ text, tone = 'quiet' }: { text: string; tone?: 'ok' | 'alert' | 'error' | 'quiet' | 'fresh' }) {
  return <span className={`db-chip ${tone}`}>{text}</span>
}

const OWN: Partial<Record<DashboardSource, Parameters<typeof Icon>[0]['name']>> = { runs: 'clock', tokens: 'bolt', json: 'globe' }
/** A source's mark: the app's own icon, or one of OpenKumi's in a tile of its own. */
function SourceMark({ source }: { source: DashboardSource }) {
  const power = useSuperpowers().superpowers.find((p) => p.id === source)
  const own = OWN[source]
  if (!own && power?.icon) return <img className="db-mark" src={`data:image/svg+xml;charset=utf-8,${encodeURIComponent(power.icon)}`} alt="" draggable={false} />
  return (
    <span className={`db-mark ${source === 'json' ? 'web' : 'own'}`}>
      <Icon name={own ?? 'chart'} size={15} />
    </span>
  )
}

function Segmented<T extends string | number>({ value, options, onChange, label }: { value: T; options: readonly (readonly [T, string])[]; onChange: (v: T) => void; label: string }) {
  return (
    <div className="segmented db-segmented" role="radiogroup" aria-label={label}>
      {options.map(([v, text]) => (
        <button key={String(v)} role="radio" aria-checked={v === value} className={v === value ? 'active' : ''} onClick={() => onChange(v)}>
          {text}
        </button>
      ))}
    </div>
  )
}

/** A widget as a dashboard draws it: its title, its latest value, a chart below and how it is read. */
function Tile({ w, sample, error, reading, unset, wide, big, children, foot, onClick }: {
  w: Widget
  sample?: Sample
  error?: string
  reading?: boolean
  unset?: boolean
  wide?: boolean
  big?: boolean
  children?: ReactNode
  foot?: string
  onClick?: () => void
}) {
  const body = (
    <>
      <span className="db-card-top">
        <span className="db-card-title">{w.title || sourceName(w.source)}</span>
        {onClick && <Icon name="sliders" size={13} />}
      </span>
      {unset ? (
        <span className="db-setup">{t('Set up')}</span>
      ) : reading ? (
        <span className="db-spinner" />
      ) : sample?.rows ? (
        <span className="db-issues">
          {!sample.rows.length && <span className="db-quiet">{t('No issues')}</span>}
          {sample.rows.slice(0, big ? 20 : 4).map((row) => (
            <span key={row.key} className="db-issue">
              <b>{row.key}</b>
              <span>{row.title}</span>
              {big && <small>{row.state}</small>}
            </span>
          ))}
          {sample.more && big && <small className="db-faint">{t('More issues in Linear')}</small>}
        </span>
      ) : (
        <span className={`db-value ${error ? 'faint' : ''}`}>{sample ? (sample.report?.unit ? shown(sample) : big ? num(sample.value) : short(sample.value)) : '—'}</span>
      )}
      {error && <span className="db-error">{error}</span>}
      {children}
      {sample?.report && (
        <span className="db-card-foot">
          {sample.report.file} · {when(sample.report.modified)}
        </span>
      )}
      {foot && <span className="db-card-foot">{foot}</span>}
    </>
  )
  const cls = `db-card db-tile ${wide ? 'wide' : ''}`
  return onClick ? (
    <button className={cls} onClick={onClick}>
      {body}
    </button>
  ) : (
    <div className={cls}>{body}</div>
  )
}

/** A small chart of the last few readings: a line with its last point marked, or bars from zero. */
function Spark({ values, bars, height }: { values: number[]; bars?: boolean; height: number }) {
  const w = 300
  const shape = useMemo(() => {
    if (bars) {
      const hi = Math.max(...values, 0) || 1
      const gap = 2
      const bw = (w - gap * (values.length - 1)) / values.length
      return values.map((v, i) => {
        const h = v > 0 ? Math.max(3, ((height - 1) * v) / hi) : 1
        return <rect key={i} x={i * (bw + gap)} y={height - h} width={bw} height={h} rx={v > 0 ? 1.5 : 0} className={v > 0 ? 'db-bar' : 'db-bar zero'} />
      })
    }
    const ys = spark(values)
    const pts = ys.map((y, i) => [3 + ((w - 6) * i) / (values.length - 1), 3 + (height - 6) * (1 - y)])
    return <polyline points={pts.map((p) => p.join(',')).join(' ')} className="db-line-path" vectorEffect="non-scaling-stroke" />
  }, [values, bars, height])
  // The line's last point, drawn apart from the line so it stays round however wide the chart is.
  const end = !bars && { left: `${((3 + (w - 6)) / w) * 100}%`, top: 3 + (height - 6) * (1 - spark(values)[values.length - 1]) }
  return (
    <span className="db-spark" style={{ height }} aria-hidden="true">
      <svg viewBox={`0 0 ${w} ${height}`} preserveAspectRatio="none">
        <line x1="0" x2={w} y1={height - 0.5} y2={height - 0.5} className="db-guide" vectorEffect="non-scaling-stroke" />
        {shape}
      </svg>
      {end && <i className="db-end" style={end} />}
    </span>
  )
}

/** A widget's history over the range chosen, with gaps where nothing was read. */
function History({ points, bars, every, name }: { points: Points; bars: boolean; every: number; name: string }) {
  const dots = plot(points, bars, every)
  const stamp = (at: number) => new Date(at).toLocaleString(locale(), { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })
  if (!dots.length) return null
  const values = dots.map((p) => p.point.value!)
  const description = `${name} · ${stamp(points[0].at)} – ${stamp(points.at(-1)!.at)} · ${Math.min(...values)} – ${Math.max(...values)}`
  let line = ''
  for (const p of dots) line += `${p.gap ? 'M' : 'L'}${p.x.toFixed(1)} ${p.y.toFixed(1)}`
  const last = dots[dots.length - 1]
  return (
    <div className="db-plot">
      <div className="db-plot-area">
      <svg viewBox="0 0 320 100" preserveAspectRatio="none" role="img" aria-label={description}>
        {[6, 50, 94].map((y) => (
          <path key={y} d={`M0 ${y}H320`} className="db-guide" vectorEffect="non-scaling-stroke" />
        ))}
        {bars ? (
          dots.map(({ x, y, base, point }) => (
            <rect key={point.at} x={x - 2.5} y={Math.min(y, base)} height={Math.max(1, Math.abs(y - base))} width={5} rx="1.5" className="db-bar">
              <title>{stamp(point.at) + ' · ' + point.value}</title>
            </rect>
          ))
        ) : (
          <path d={line} className="db-line-path" vectorEffect="non-scaling-stroke" />
        )}
      </svg>
      {!bars && <i className="db-end" style={{ left: `${(last.x / 320) * 100}%`, top: `${last.y}%` }} />}
      </div>
      <div className="db-axis">
        <span>{stamp(points[0].at)}</span>
        <span>{stamp(points.at(-1)!.at)}</span>
      </div>
    </div>
  )
}
