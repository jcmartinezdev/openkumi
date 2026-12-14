import { useRef, useState, type ReactNode } from 'react'
import type { ArtifactCard as Card, ArtifactSummary } from '@openkumi/shared'
import { type RecordEditor, changeName, recordSummary, examples, frequency, useArtifact, useArtifactCard, useArtifactLabel, useArtifactPrompt, useLibrary, when } from '@openkumi/client/artifacts'
import { t } from '@openkumi/client/i18n'
import { Icon } from './Icon'
import { FaceHead } from './Mascot'
import { Dialog } from './Modals'
import { PageFrame } from './PageFrame'
import { Page } from './settingsUi'
import { download, navigate, openArtifact, useStore } from './store'
import './artifacts.css'

export function Artifacts({ path, openNav }: { path: string[]; openNav: () => void }) {
  const database = useStore(s => s.database)
  const [id, bot] = path
  const key = database + '/' + path.join('/')
  if (id && id !== 'new') return <Viewer key={key} id={id} draft={bot} openNav={openNav} />
  return <Library key={key} openNav={openNav} creating={id === 'new'} bot={bot} />
}

export function BotArtifacts({ bot }: { bot: string }) {
  return <Page><Library bot={bot} /></Page>
}

function Head({ title, back, openNav, children }: { title: string; back?: boolean; openNav: () => void; children?: ReactNode }) {
  return (
    <header>
      <button className="icon menu" aria-label={t('Menu')} onClick={openNav}><Icon name="menu" /></button>
      {back && <button className="icon" aria-label={t('Back')} onClick={() => openArtifact()}><Icon name="back" /></button>}
      <div className="heading"><span className="title">{title}</span></div>
      {children}
    </header>
  )
}

function Library({ bot, creating, openNav }: { bot?: string; creating?: boolean; openNav?: () => void }) {
  const { pages, searchable, query, setQuery, visible } = useLibrary(creating ? undefined : bot)
  const connected = useStore(s => s.connected)
  const [show, setShow] = useState(false)
  const button = !!pages?.length && <button className="primary" onClick={() => setShow(true)}><Icon name="plus" size={15} />{t('New artifact')}</button>
  const body = (
    <section className="artifact-library">
      {!openNav && button && <div className="artifact-tools">{button}</div>}
      {!pages ? <p>{t('Reconnecting…')}</p> : !pages.length || creating ? (
        <div className="artifact-start">
          <div className="artifact-emblem" aria-hidden="true"><Icon name="layers" size={32} /></div>
          <h1>{t('What would you like to build?')}</h1>
          <p>{t('Design a page with your bot in chat. It lives here and can refresh on a schedule.')}</p>
          <Prompt initial={bot} />
        </div>
      ) : (
        <>
          {!connected && <p role="status">{t('Reconnecting…')}</p>}
          {searchable && (
            <label className="artifact-search">
              <Icon name="search" size={16} />
              <input type="search" value={query} placeholder={t('Search artifacts or bots')} aria-label={t('Search artifacts or bots')} onChange={e => setQuery(e.target.value)} />
            </label>
          )}
          {!visible?.length && <p>{t('No matching artifacts')}</p>}
          <div className="artifact-grid">{visible?.map(page => (
            <button key={page.id} className="artifact-tile" onClick={() => openArtifact(page.id)}>
              <div className="artifact-line"><Owner id={page.botId} /><span className="grow" /><Icon name="chevron" size={15} /></div>
              <strong>{page.title}</strong>
              <span>{page.description}</span>
              <div className="artifact-line"><Status page={page} /><span>{when(page.refreshed)}</span></div>
            </button>
          ))}</div>
        </>
      )}
      {show && <Dialog title={t('New artifact')} close={() => setShow(false)}><Prompt initial={bot} /></Dialog>}
    </section>
  )
  if (!openNav) return body
  return (
    <div className="parts">
      <Head title={creating ? t('New artifact') : t('Live artifacts')} openNav={openNav} back={creating}>{!creating && button}</Head>
      <div className="artifact-scroll">{body}</div>
    </div>
  )
}

function Owner({ id }: { id: string }) {
  const bot = useStore(s => s.bots.find(b => b.id === id))
  return bot && <span className="artifact-owner"><FaceHead bot={bot} size={24} />{bot.name}</span>
}

function Status({ page }: { page: ArtifactSummary }) {
  return (
    <span className={'artifact-status' + (page.error ? ' stale' : page.every ? ' live' : '')}>
      {page.error ? t('Refresh failed') : frequency(page.every)}
    </span>
  )
}

function Prompt({ initial, target }: { initial?: string; target?: ArtifactSummary }) {
  const prompt = useArtifactPrompt(navigate, target, initial)
  const input = useRef<HTMLTextAreaElement>(null)
  const placeholder = target ? t('What should change?') : t('Describe a live artifact…')
  return (
    <div className="artifact-prompt">
      <form onSubmit={e => { e.preventDefault(); void prompt.send() }}>
        <textarea
          ref={input} autoFocus rows={3} value={prompt.text} disabled={prompt.sending}
          aria-label={placeholder} placeholder={placeholder} onChange={e => prompt.setText(e.target.value)}
          onKeyDown={e => {
            if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault()
              void prompt.send()
            }
          }}
        />
        <div className="artifact-tools">
          {prompt.bot && (target || initial || prompt.bots.length === 1 ? <Owner id={prompt.bot.id} /> : (
            <label className="artifact-picker">
              <Owner id={prompt.bot.id} /><Icon name="chevron" size={13} />
              <select aria-label={t('Bot')} value={prompt.bot.id} onChange={e => prompt.pick(e.target.value)} disabled={prompt.sending}>
                {prompt.bots.map(bot => <option key={bot.id} value={bot.id}>{bot.name}</option>)}
              </select>
            </label>
          ))}
          <span className="grow" />
          <button className="primary" type="submit" disabled={!prompt.ready}>{t('Ask in chat')}<Icon name="up" size={15} /></button>
        </div>
      </form>
      {prompt.error && <p className="artifact-error" role="alert">{prompt.error}</p>}
      {!target && <div className="artifact-examples">
        {examples().map((text, i) => (
          <button key={text} onClick={() => { prompt.setText(text); input.current?.focus() }}>
            <Icon name={i === 0 ? 'clock' : i === 1 ? 'file' : 'table'} size={17} />{text}
          </button>
        ))}
      </div>}
    </div>
  )
}

function Viewer({ id, draft, openNav }: { id: string; draft?: string; openNav: () => void }) {
  const { summary, html, reread, run, question, report, connected, busy, error, retry, editor } = useArtifact(id, draft)
  const [changing, setChanging] = useState(false)
  const [asking, setAsking] = useState(false)
  const refresh = () => question ? setAsking(true) : reread()
  return (
    <div className="parts">
      <Head title={summary?.title ?? t('Live artifacts')} back openNav={openNav}>
        {summary && <>
          {editor.enabled && <button className="records-trigger" onClick={() => editor.open('list')}><Icon name="table" />{t('Records')} <span>{editor.count}</span></button>}
          <button disabled={!connected || busy} aria-label={t('Refresh now')} title={t('Refresh now')} onClick={refresh}>
            <Icon name="reload" size={15} /><span className="artifact-refresh">{busy ? t('Checking…') : t('Refresh now')}</span>
          </button>
          <button className="primary" disabled={!connected} onClick={() => setChanging(true)}><Icon name="message" size={15} />{t('Change')}</button>
        </>}
      </Head>
      <div className="artifact-scroll">
        <section className="artifact-viewer">
          {error && <p className="artifact-error" role="alert">{error} {summary && connected && <button onClick={retry}>{t('Retry')}</button>}</p>}
          {summary && <>
            <div className="artifact-line" role="status">
              <Owner id={summary.botId} />
              <Status page={summary} />
              <span>{t('Refreshed {time}', { time: when(summary.refreshed) })}</span>
              {!!summary.next && !report?.only && <span>{t('Next refresh {time}', { time: when(summary.next) })}</span>}
              {report && <span>{t('Report saved {time}', { time: when(report.saved) })}</span>}
              {report?.working ? <span>{t('Running “{automation}”…', { automation: report.working.title })}</span>
                : !!report?.next && <span>{t('Next report {time}', { time: when(report.next) })}</span>}
            </div>
            {summary.error && <p className="artifact-error" role="alert">{t('Showing the last successful refresh.')} {summary.error}</p>}
            {html ? <PageFrame artifact onRecord={editor.request} title={summary.title} html={html} height={400} /> : !error && <p>{t('Loading…')}</p>}
            {editor.enabled && editor.panel && <Records editor={editor} />}
            {changing && <Dialog title={t('Change “{title}”', { title: summary.title })} close={() => setChanging(false)}><Prompt target={summary} /></Dialog>}
            {asking && question && <Dialog title={question.title} close={() => setAsking(false)}>
              <div className="form">
                <div>{question.text}</div>
                <div className="actions">
                  <button onClick={() => setAsking(false)}>{t('Cancel')}</button>
                  <span className="grow" />
                  <button className={question.runs.length ? '' : 'primary'} disabled={!connected || busy} onClick={() => { setAsking(false); void reread() }}>{question.reread}</button>
                  {question.runs.map(r => (
                    <button key={r.id} className="primary" disabled={!connected || busy} onClick={() => { setAsking(false); void run(r.id) }}>{r.label}</button>
                  ))}
                </div>
              </div>
            </Dialog>}
          </>}
        </section>
      </div>
    </div>
  )
}

export function ArtifactLabel({ id }: { id: string }) {
  const label = useArtifactLabel(id)
  return <div className="via"><Icon name="layers" size={12} />{label}</div>
}

export function ArtifactCard({ item, card }: { item: number; card: Card }) {
  const { title, label, id } = useArtifactCard(card)
  return (
    <div className="msg report-card artifact-card" data-item={item}>
      <span className="rc-tile"><Icon name="layers" size={18} /></span>
      <div className="rc-main"><strong>{title}</strong><span>{label}</span></div>
      {id && <button onClick={() => openArtifact(id, card.draft ? String(item) : '')}>{card.draft ? t('Review draft') : t('Open artifact')}<Icon name="chevron" size={13} /></button>}
    </div>
  )
}

function Records({ editor: e }: { editor: RecordEditor }) {
  const { collection, entry, panel, open } = e
  const listing = panel === 'list' || panel === 'history' || panel === 'backup'
  const deleting = panel === 'erase' || panel === 'remove'
  const close = () => open()
  const back = () => open(panel === 'remove' ? 'edit' : 'list')
  const saveFile = (type: 'json' | 'csv') => {
    const file = e.file(type)
    void download(file.path, file.name).catch(err => e.fail(err.message))
  }
  return (
    <Dialog title={e.title} close={close} wide={listing}>
      <div className="form record-panel">
        <div className="record-caption"><Icon name="lock" size={14} />{e.pageTitle} · {collection.label}</div>
        {listing && <>
          <div className="record-tools">
            {e.books.length > 1 && <select aria-label={t('Collection')} value={collection.name} onChange={ev => e.choose(ev.target.value)}>
              {e.books.map(c => <option key={c.name} value={c.name}>{c.label}</option>)}
            </select>}
            <button aria-pressed={panel === 'history'} onClick={() => open(panel === 'list' ? 'history' : 'list')}><Icon name="clock" />{panel === 'list' ? t('History') : t('Records')}</button>
            <span className="grow" />
            {panel !== 'backup' && <button className="primary" onClick={e.add}><Icon name="plus" />{t('New entry')}</button>}
          </div>
          {panel === 'history' && e.backups.length > 0 && <div className="record-tools">
            {t('Backups')}{e.backups.map(date => <button key={date} disabled={!e.connected || e.busy} onClick={() => e.recover(date)}>{date}</button>)}
          </div>}
          {panel === 'backup' && <div>{e.date} · {t('Choose an entry to review and restore.')}</div>}
          {panel !== 'history' ? <>
            <input type="search" placeholder={t('Search entries')} aria-label={t('Search entries')} value={e.query} onChange={ev => e.search(ev.target.value)} />
            <div className="record-rows">
              {e.rows.map(r => <button key={r.id} onClick={() => panel === 'backup' ? e.restore(r) : e.edit(r)}>
                <span>{recordSummary(r)}</span><Icon name="chevron" size={15} />
              </button>)}
              {!e.rows.length && <div className="record-empty">{e.query ? t('No matching entries') : t('No entries yet')}</div>}
              {e.more && <button onClick={e.more}>{t('Show more')}</button>}
            </div>
          </> : <div className="record-rows">
            {e.changes.map((c, i) => <div key={i}>
              <span><b>{changeName(c)}</b> · {when(c.at)}<br />{recordSummary(c.before ?? c.after!)}{c.before && c.after ? ' → ' + recordSummary(c.after) : ''}</span>
              {c.before && <button onClick={() => e.restore(c.before!)}>{t('Restore')}</button>}
            </div>)}
            {!e.changes.length && <div className="record-empty">{t('No changes yet')}</div>}
          </div>}
        </>}
        {panel === 'edit' && entry && collection.fields.map(f => {
          const value = entry.values[f.name] ?? ''
          return <label key={f.name}>
            {f.label}{f.optional && ' · ' + t('Optional')}
            {f.type === 'boolean' ? <input className="switch" type="checkbox" checked={value === true} onChange={ev => e.set(f.name, ev.target.checked)} />
              : f.type === 'choice' ? <select value={String(value)} onChange={ev => e.set(f.name, ev.target.value)}>
                <option value="">{t('Choose…')}</option>
                {f.options?.map(o => <option key={o}>{o}</option>)}
              </select> : <input type={f.type === 'date' ? 'date' : 'text'} inputMode={f.type === 'number' ? 'decimal' : 'text'} maxLength={2048}
                value={String(value)} onChange={ev => e.set(f.name, ev.target.value)} />}
          </label>
        })}
        {panel === 'export' && <>
          <div>{t('Export all entries in this collection. The file will be unencrypted.')}</div>
          <div className="record-tools">{(['csv', 'json'] as const).map(f => <button key={f} onClick={() => saveFile(f)}><Icon name="download" />{f.toUpperCase()}</button>)}</div>
        </>}
        {panel === 'erase' && <div>{t('This permanently deletes the artifact, all its entries, history and local backups.')}</div>}
        {e.removing && <div>{recordSummary(e.removing)}</div>}
        {e.error && <div role="alert" className="artifact-error">{e.error}</div>}
        <div className="actions">
          {panel === 'backup' ? <button onClick={() => open('history')}>{t('Back')}</button> : listing ? <>
            <button onClick={() => open('export')}><Icon name="download" />{t('Export')}</button>
            <span className="grow" />
            {panel === 'list' && <button className="record-danger" onClick={() => open('erase')}>{t('Delete artifact')}</button>}
          </> : <>
            {panel === 'edit' && !entry?.restoring && entry?.id && <button className="record-danger" onClick={() => open('remove')}><Icon name="trash" />{t('Delete')}</button>}
            <span className="grow" />
            <button disabled={e.busy} onClick={panel === 'edit' ? close : back}>{panel === 'export' ? t('Back') : t('Cancel')}</button>
            {panel !== 'export' && <button className={deleting ? 'record-destructive' : 'primary'} onClick={e.save} disabled={deleting ? !e.connected || e.busy || !!e.error : !e.ready}>
              {deleting ? t('Delete') : t('Save entry')}
            </button>}
          </>}
        </div>
      </div>
    </Dialog>
  )
}
