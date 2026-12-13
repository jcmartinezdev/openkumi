// The owner's agenda is read on demand. No task or calendar response is put in a model
// prompt, persisted in the briefing, or accepted from a model as permission to write.
import { createHash, randomUUID } from 'node:crypto'
import type { Agenda, AgendaItem, AgendaSource } from '@openkumi/shared'
import type { CallToolResult } from '@modelcontextprotocol/client'
import { listBots } from './bots.ts'
import { colourOf } from './apple/calendar.ts'
import { completeTodoist, connectionId, serviceTool, toolName } from './mcp.ts'
import { settings } from './settings.ts'
import { allowanceOf, enabledSuperpowers, powerSettings } from './superpowers.ts'

const keyFor = (...parts: string[]) => createHash('sha256').update(JSON.stringify(parts)).digest('hex').slice(0, 32)
const dayOf = (date: Date) => date.toLocaleDateString('en-CA')
const timeOf = (date: Date) => date.toTimeString().slice(0, 5)
interface Source extends AgendaSource { calendar?: string; busyOnly?: boolean; account?: string }

function choices() {
  const { briefing, hiddenBots } = settings()
  const sources: Source[] = []
  listBots().forEach(({ id: botId }, index) => {
    if ((index && hiddenBots.includes(botId)) || (briefing.bots && !briefing.bots.includes(botId))) return
    for (const service of enabledSuperpowers(botId)) {
      if (service === 'todoist') {
        sources.push({ key: keyFor(botId, service), botId, service, name: 'Todoist', account: connectionId(botId, service) })
      } else if (service === 'apple-calendar' || service === 'google-calendar') {
        const { calendars, busyOnly } = powerSettings(botId, service)
        for (const c of calendars ?? []) if (c.sees) sources.push({
          botId, service, calendar: c.id, busyOnly, name: c.name, key: keyFor(botId, service, c.id), ...colourOf(c),
        })
      }
    }
  })
  return sources
}

function data(result: CallToolResult) {
  if (result.isError) throw new Error('Todoist unavailable')
  if (result.structuredContent) return result.structuredContent as Record<string, unknown>
  const block = result.content.find(b => b.type === 'text')
  return JSON.parse(block?.text ?? '') as Record<string, unknown>
}

export function taskItem(task: Record<string, any>, source: string): AgendaItem | undefined {
  if (task.checked || task.completedAt || task.isDeleted || task.isUncompletable ||
    typeof task.id !== 'string' || !task.id || typeof task.content !== 'string' || !task.content.trim()) return
  const due = task.dueDate ?? task.due?.datetime ?? task.due?.date
  if (typeof due !== 'string' || !/^\d{4}-\d\d-\d\d/.test(due) || !Number.isFinite(Date.parse(due))) return
  const date = new Date(due)
  const priority = /^p[1-4]$/.test(task.priority) ? Number(task.priority[1])
    : [1, 2, 3, 4].includes(task.priority) ? 5 - task.priority : 4
  return { source, identity: keyFor('todoist', task.id), title: task.content.slice(0, 500), priority,
    ...(due.length === 10 ? { day: due } : { day: dayOf(date), time: timeOf(date) }) }
}

type Ticket = { botId: string; account: string; task: string; source: string; expires: number }
const tickets = new Map<string, Ticket>()
const enabled = (s: Source) => !settings().briefing.excluded?.includes(s.key)

async function tasks(source: Source, signal: AbortSignal) {
  const { key, botId, service, account } = source
  const tool = await serviceTool(botId, toolName(service, 'find-tasks-by-date'))
  if (!account || !tool?.readOnly) throw new Error('No Todoist access')
  const rows: AgendaItem[] = []
  const permission = allowanceOf(botId, service, 'complete')
  let cursor: string | undefined
  for (let page = 0; page < 10; page++) {
    signal.throwIfAborted()
    const result = data(await tool.call({ startDate: 'today', daysCount: 2, overdueOption: 'include-overdue', limit: 50, cursor }, signal))
    if (!Array.isArray(result.tasks)) throw new Error('Unknown Todoist response')
    for (const task of result.tasks) {
      const row = task && taskItem(task, key)
      if (!row) continue
      if (permission !== 'never') {
        row.ticket = randomUUID()
        row.ask = permission === 'ask'
        tickets.set(row.ticket, { botId, account, task: task.id, source: key, expires: Date.now() + 10 * 60_000 })
      }
      rows.push(row)
    }
    if (typeof result.nextCursor !== 'string' || !result.nextCursor) return rows
    cursor = result.nextCursor
  }
  throw new Error('Too many Todoist pages')
}

export async function finishTask(ticket: unknown, confirmed: boolean) {
  const found = typeof ticket === 'string' && tickets.get(ticket)
  if (!found || found.expires <= Date.now() || !choices().some(s => s.key === found.source && s.account === found.account && enabled(s)))
    throw new Error('Task expired. Refresh Today.')
  // Simultaneous taps on two devices must not advance a repeating task twice.
  for (const [id, other] of tickets) if (found.task === other.task) tickets.delete(id)
  const result = data(await completeTodoist(found.botId, found.account, found.task, confirmed))
  if (!Array.isArray(result.completed) || !result.completed.includes(found.task)) throw new Error('Todoist did not confirm completion.')
  return { ok: true }
}

export function eventItem(event: { start: { date?: string; at?: string }; end: { date?: string; at?: string }; uid?: string; title?: string; location?: string },
  source: string, start: Date, end: Date): AgendaItem | undefined {
  const day = dayOf(start)
  const identity = event.uid ? keyFor('calendar', event.uid, event.start.date ?? event.start.at ?? '') : undefined
  const row = { day, source, identity, title: event.title?.slice(0, 500) ?? '', location: event.location?.slice(0, 300) }
  if (event.start.date) return event.start.date <= day && (event.end.date ?? event.start.date) >= day ? row : undefined
  const from = new Date(event.start.at!), until = new Date(event.end.at ?? event.start.at!)
  if (!(from < end && (until > start || from >= start))) return
  return { ...row, time: timeOf(from < start ? start : from), end: until >= end ? '24:00' : timeOf(until) }
}

export async function agenda(now = new Date()): Promise<Agenda> {
  const start = new Date(now)
  start.setHours(0, 0, 0, 0)
  const tomorrow = new Date(start)
  tomorrow.setDate(start.getDate() + 1)
  if (now.getHours() >= 18 && settings().briefing.tomorrow !== false) start.setTime(tomorrow.getTime())
  const end = new Date(start)
  end.setDate(start.getDate() + 1)
  for (const [id, entry] of tickets) if (entry.expires <= Date.now()) tickets.delete(id)
  const sources = choices()
  const response: Agenda = {
    day: dayOf(now), tomorrow: dayOf(tomorrow), items: [], unavailable: [],
    sources: sources.map(({ calendar, busyOnly, account, ...source }) => source),
  }
  const signal = AbortSignal.timeout(18_000)
  const pages = await Promise.all(sources.filter(enabled).map(async s => {
    try {
      if (s.service === 'todoist') return await tasks(s, signal)
      const tool = await serviceTool(s.botId, toolName(s.service, 'find_events'))
      if (!s.calendar || !tool?.readOnly || !tool.agenda) throw new Error('Calendar unavailable')
      const events = await tool.agenda(s.calendar, start, end, signal)
      return events.flatMap(e => eventItem(e, s.key, start, end) ?? [])
    } catch {
      response.unavailable.push(s.key)
      return []
    }
  }))
  if (JSON.stringify(sources) !== JSON.stringify(choices())) throw new Error('Sources changed')
  // A calendar can be visible through multiple bots. Prefer a readable event over an
  // identical busy interval, without assigning a hidden event a cross-calendar ID.
  const byKey = new Map(sources.filter(enabled).map(s => [s.key, s]))
  const slots = new Set<string>()
  const busy: AgendaItem[] = []
  for (const row of pages.flat()) {
    const source = byKey.get(row.source)
    if (!source) continue // access can change while a service is answering
    if (source.calendar) {
      const slot = keyFor(source.service, source.calendar, row.day, row.time ?? '', row.end ?? '')
      if (!row.title) {
        busy.push({ ...row, identity: slot })
        continue
      }
      slots.add(slot)
    }
    response.items.push(row)
  }
  for (const row of busy) if (!slots.has(row.identity!)) response.items.push(row)
  return response
}
