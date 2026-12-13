import type { DashboardDraft } from '@openkumi/shared'
import { boardName, DashboardScreen, plot, useDashboardCard, type DashboardUI } from '@openkumi/client/dashboards'
import { locale, t } from '@openkumi/client/i18n'
import { openDashboard, openSettings, useRoute, useStore } from './store'
import { Icon } from './Icon'
import { FaceHead } from './Mascot'
import './dashboards.css'

const ui: DashboardUI = {
  Box: ({ kind, children }) => <div className={'db-' + (kind ?? 'stack')}>{children}</div>,
  Text: ({ tone, children }) =>
    tone === 'title' ? (
      <h1>{children}</h1>
    ) : (
      <span role={tone === 'error' ? 'alert' : undefined} className={'db-' + (tone ?? 'text')}>
        {children}
      </span>
    ),
  Button: ({ on, kind, disabled, children }) => (
    <button type="button" className={'db-button ' + (kind ?? '')} disabled={disabled} onClick={on}>
      {children}
    </button>
  ),
  Input: ({ label, value, set, hint, multi }) => (
    <label className="db-input">
      {label}
      {multi ? (
        <textarea rows={4} value={value} onChange={(e) => set(e.target.value)} placeholder={hint} />
      ) : (
        <input value={value} onChange={(e) => set(e.target.value)} placeholder={hint} />
      )}
    </label>
  ),
  Face: ({ id }) => {
    const bot = useStore((s) => s.bots.find((b) => b.id === id))
    return bot ? <FaceHead bot={bot} size={32} /> : null
  },
  Chart: ({ points, bars, name, every }) => {
    const dots = plot(points, bars, every)
    const stamp = (at: number) => new Date(at).toLocaleString(locale(), { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })
    if (!dots.length) return null
    const values = dots.map((p) => p.point.value!)
    const description = `${name} · ${stamp(points[0].at)} – ${stamp(points.at(-1)!.at)} · ${Math.min(...values)} – ${Math.max(...values)}`
    return (
      <div className="db-plot">
        <svg viewBox="0 0 320 100" role="img" aria-label={description}>
          {[6, 50, 94].map((y) => (
            <path key={y} d={`M0 ${y}H320`} stroke="var(--border-strong)" strokeDasharray="3 4" />
          ))}
          {dots.map(({ x, y, base, gap, point }, i) => {
            const prev = dots[i - 1]
            return (
              <g key={point.at}>
                {bars ? (
                  <rect x={x - 3} y={Math.min(y, base)} height={Math.max(1, Math.abs(y - base))} width={6} rx="1.5" fill="currentColor" />
                ) : (
                  <>
                    {prev && !gap && <line x1={prev.x} y1={prev.y} x2={x} y2={y} stroke="currentColor" strokeWidth="2" />}
                    <circle cx={x} cy={y} r={i === dots.length - 1 || gap ? 3 : 1.6} fill="currentColor" />
                  </>
                )}
                <title>{stamp(point.at) + ' · ' + point.value}</title>
              </g>
            )
          })}
        </svg>
        <div className="db-axis">
          <span>{stamp(points[0].at)}</span>
          <span>{stamp(points.at(-1)!.at)}</span>
        </div>
      </div>
    )
  },
  link: (url) => window.open(url, '_blank', 'noopener'),
  connect: (bot, keys) => openSettings('bots', bot, keys ? 'secrets' : 'superpowers'),
}
export function DashboardCard({ item, draft }: { item: number; draft: DashboardDraft }) {
  const card = useDashboardCard(item, draft)
  return (
    <div className="msg report-card dashboard-card" data-item={item}>
      <span className="rc-tile"><Icon name="table" size={18} /></span>
      <div className="rc-main">
        <strong>{card.title}</strong>
        {card.detail && <span className="db-small">{card.detail}</span>}
      </div>
      {card.metrics.length > 0 && (
        <div className="dashboard-readings">
          {card.metrics.map((m) => (
            <div key={m.id}><span className="db-small">{m.title}</span><strong>{m.value}</strong></div>
          ))}
        </div>
      )}
      <button className="primary" onClick={() => openDashboard(card.id)}>{card.action}</button>
    </div>
  )
}

export function Dashboards({ path, openNav }: { path: string[]; openNav: () => void }) {
  const database = useStore((s) => s.database)
  return (
    <div className="parts">
      <header>
        <button className="icon menu" aria-label={t('Menu')} onClick={openNav}>
          <Icon name="menu" size={18} />
        </button>
        {path.length > 0 && (
          <button className="icon" aria-label={t('Back')} onClick={() => openDashboard()}>
            <Icon name="back" />
          </button>
        )}
        <div className="heading">
          <span className="title">{boardName()}</span>
        </div>
      </header>
      <div className="db-scroll" key={database + path.join('/')}>
        <section className="db-page">
          <DashboardScreen ui={ui} id={path[0]} bot={path[1]} go={openDashboard} />
        </section>
      </div>
    </div>
  )
}
export function BotDashboards({ bot }: { bot: string }) {
  return (
    <section className="db-page">
      <DashboardScreen key={bot} ui={ui} bot={bot} go={openDashboard} />
    </section>
  )
}
export function DashboardShortcut({ close }: { close: () => void }) {
  const boards = useStore((s) => s.dashboards)
  const path = useRoute().dashboards
  if (!boards) return null
  const alerts = boards.filter((b) => b.notice).length
  return (
    <div className="db-nav">
      <button
        aria-current={path ? 'page' : undefined}
        onClick={() => {
          close()
          openDashboard()
        }}
      >
        <Icon name="table" size={16} />
        {boardName()}
        {alerts > 0 && <b>{alerts}</b>}
      </button>
      {boards
        .filter((d) => d.pinned && d.status !== 'archived')
        .map((d) => (
          <button
            key={d.id}
            aria-current={path?.[0] === d.id ? 'page' : undefined}
            onClick={() => {
              close()
              openDashboard(d.id)
            }}
          >
            <span>{d.title}</span>
          </button>
        ))}
    </div>
  )
}
