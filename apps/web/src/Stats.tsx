// Stats, in the conversation's place: how you and your bots work together (Team View, what it
// opens on), and what their models used (Usage). Both look over the same stretch of time, and which
// side is showing is part of the address (store.ts), so the sidebar's chart opens the team.
import { type ReactNode, useState } from 'react'
import { RANGES, type Range } from '@openkumi/client/usage'
import { t } from '@openkumi/client/i18n'
import { Icon } from './Icon'
import { type StatsTab, statsAddress } from './store'
import { TeamView } from './TeamView'
import { Usage } from './Usage'

/** The stretch of time last picked, kept on this computer; Usage kept it under this name before there was Stats. */
function savedRange(): Range {
  try {
    const kept = Number(localStorage.getItem('openkumi.usageRange'))
    return RANGES.some(([days]) => days === kept) ? (kept as Range) : 30
  } catch {
    return 30
  }
}

export function Stats({ tab, openNav }: { tab: StatsTab; openNav: () => void }) {
  const [range, setRange] = useState<Range>(savedRange)
  const pick = (days: Range) => {
    setRange(days)
    try {
      localStorage.setItem('openkumi.usageRange', String(days))
    } catch {}
  }
  const sides: [StatsTab, string][] = [['team', t('Team View')], ['usage', t('Usage')]]
  const head = (extra: ReactNode) => (
    <header className="stats-head">
      <button className="icon menu" aria-label={t('Menu')} onClick={openNav}><Icon name="menu" size={18} /></button>
      <div className="heading">
        <span className="title">{t('Stats')}</span>
        <div className="segmented" role="group" aria-label={t('What Stats shows')}>
          {sides.map(([side, label]) => (
            <button key={side} className={side === tab ? 'active' : ''} aria-pressed={side === tab} onClick={() => void (location.hash = statsAddress(side))}>{label}</button>
          ))}
        </div>
      </div>
      <div className="segmented" role="group" aria-label={t('Time shown')}>
        {RANGES.map(([days, label]) => (
          <button key={days} className={days === range ? 'active' : ''} aria-pressed={days === range} onClick={() => pick(days)}>{t(label)}</button>
        ))}
      </div>
      {extra}
    </header>
  )
  return tab === 'team' ? <TeamView range={range} head={head} /> : <Usage range={range} head={head} />
}
