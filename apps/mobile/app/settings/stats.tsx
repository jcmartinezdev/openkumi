// Stats on the phone: how you and your bots work together (Team View, what it opens on), and what
// their models used (Usage). Both look over the same stretch of time, held here, as on the
// computer's Stats (apps/web/src/Stats.tsx).
import { useEffect, useState } from 'react'
import { RANGES, type Range, useUsage } from '@openkumi/client/usage'
import { useTeam } from '@openkumi/client/team'
import { t } from '@openkumi/client/i18n'
import { useSession } from '../../src/session'
import { Segments, SettingsPage } from '../../src/SettingsUi'
import { TeamView } from '../../src/TeamView'
import { UsageView } from '../../src/UsageView'

/** The side and the time last looked at, for as long as the app runs. */
let rememberedRange: Range = 30
let rememberedSide: 'team' | 'usage' = 'team'

export default function StatsScreen() {
  const { server } = useSession()
  const [side, setSide] = useState(rememberedSide)
  const [range, setRange] = useState<Range>(rememberedRange)
  // The plans are only asked about on Usage: asking starts each provider's program.
  const usage = useUsage(range, side === 'usage')
  const team = useTeam(range)
  // The page fetches again by itself when a bot has finished; only a pull shows the spinner.
  const [pulled, setPulled] = useState(false)
  const busy = side === 'usage' ? usage.busy : team.busy
  useEffect(() => {
    if (!busy) setPulled(false)
  }, [busy])

  return (
    <SettingsPage title={t('Stats')} subtitle={server?.name} refresh={{ busy: pulled && busy, run: () => (setPulled(true), side === 'usage' ? usage.refresh() : team.refresh()) }}>
      <Segments label={t('What Stats shows')} value={side} options={[['team', t('Team View')], ['usage', t('Usage')]] as const} onChange={(picked) => setSide((rememberedSide = picked))} />
      <Segments
        label={t('Time shown')}
        value={String(range)}
        options={RANGES.map(([days, label]) => [String(days), label] as const)}
        onChange={(days) => setRange((rememberedRange = Number(days) as Range))}
      />
      {side === 'team' ? <TeamView fetched={team} usage={usage.usage} range={range} /> : <UsageView fetched={usage} name={server?.name ?? t('the server')} />}
    </SettingsPage>
  )
}
