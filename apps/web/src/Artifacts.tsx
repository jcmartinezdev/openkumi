import { useRef, useState, type ReactNode } from 'react'
import type { ArtifactCard as Card, ArtifactSummary } from '@openkumi/shared'
import { examples, frequency, useArtifact, useArtifactCard, useArtifactLabel, useArtifactPrompt, useLibrary, when } from '@openkumi/client/artifacts'
import { t } from '@openkumi/client/i18n'
import { Icon } from './Icon'
import { FaceHead } from './Mascot'
import { Dialog } from './Modals'
import { PageFrame } from './PageFrame'
import { Page } from './settingsUi'
import { navigate, openArtifact, useStore } from './store'
import './artifacts.css'

export function Artifacts({ path, openNav }: { path: string[]; openNav: () => void }) {
  const database = useStore(s => s.database)
  const [id, bot] = path
  const key = database + '/' + path.join('/')
  if (id && id !== 'new') return <Viewer key={key} id={id} openNav={openNav} />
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
            <Icon name={['clock', 'file', 'table'][i]} size={17} />{text}
          </button>
        ))}
      </div>}
    </div>
  )
}

function Viewer({ id, openNav }: { id: string; openNav: () => void }) {
  const { summary, html, refresh, connected, busy, error, retry } = useArtifact(id)
  const [changing, setChanging] = useState(false)
  return (
    <div className="parts">
      <Head title={summary?.title ?? t('Live artifacts')} back openNav={openNav}>
        {summary && <>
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
              {!!summary.next && <span>{t('Next refresh {time}', { time: when(summary.next) })}</span>}
            </div>
            {summary.error && <p className="artifact-error" role="alert">{t('Showing the last successful refresh.')} {summary.error}</p>}
            {html ? <PageFrame artifact title={summary.title} html={html} height={400} /> : !error && <p>{t('Loading…')}</p>}
            {changing && <Dialog title={t('Change “{title}”', { title: summary.title })} close={() => setChanging(false)}><Prompt target={summary} /></Dialog>}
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
      {id && <button onClick={() => openArtifact(id)}>{t('Open artifact')}<Icon name="chevron" size={13} /></button>}
    </div>
  )
}
