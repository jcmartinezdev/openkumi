// What a phone's widgets show (apps/mobile/modules/widgets), which ask for it on their own.
import type { WidgetState } from '@openkumi/shared'
import { listBots } from './bots.ts'
import * as db from './db.ts'
import { settings } from './settings.ts'

export function widgetState(): WidgetState {
  const all = listBots()
  const main = all[0]?.id ?? ''
  const { botSort, botOrder, hiddenBots } = settings()
  // "Last talked with first" would have a widget's bots change places all day: as they were made, then.
  const place = (id: string) => (botSort === 'manual' && botOrder.includes(id) ? botOrder.indexOf(id) : botOrder.length)
  const here = new Set(all.map((bot) => bot.id))
  return {
    main,
    bots: all
      .toSorted((a, b) => place(a.id) - place(b.id))
      .map(({ id, name, emoji, formerIds }) => ({ id, name, emoji, ...(formerIds?.length ? { formerIds } : {}), ...(id !== main && hiddenBots.includes(id) ? { hidden: true as const } : {}) })),
    artifacts: db
      .artifactSummaries()
      .filter((page) => here.has(page.botId))
      .sort((a, b) => b.edited - a.edited)
      .map(({ id, botId, title, every, refreshed, glance, error }) => ({ id, botId, title, every, refreshed, glance, ...(error ? { failed: true as const } : {}) })),
    automations: db.listAutomations().map(({ id, botId, title, lastRunAt, lastStatus }) => ({ id, botId, title, lastRunAt, lastStatus })),
  }
}
