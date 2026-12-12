import type { Bot } from '@openkumi/shared'
import { choicesFor, membersOf, starterById, templateById, type TemplateRequest } from '@openkumi/shared/templates'
import { stateNow } from './store'

export interface Entry {
  id: string
  name: string
  purpose: string
  choice: string
  include: boolean
  schedule?: { time: string; days: string; prompt: string }
  made?: Pick<Bot, 'id' | 'createdAt'>
}

export interface Draft {
  id: string
  entries: Entry[]
  stage: 'preview' | 'customize' | 'review' | 'connect'
}

export function startDraft(request: TemplateRequest, bots: Bot[]): Draft {
  const members = membersOf(starterById(request.id)!)
  const entries = members.map(({ id, name, instructions }) => {
    const taken = (value: string) => bots.some((bot) => bot.name === value)
    let next = name
    for (let i = 2; taken(next); i++) next = name + ' ' + i
    const choice = (request.id === id && request.choice) || Object.keys(choicesFor(id))[0] || ''
    const include = members.length === 1 || !bots.some((bot) => bot.templateId === id)
    return { id, name: next, choice, include, purpose: instructions }
  })
  return { id: request.id, entries, stage: 'preview' }
}

// A bot may have been created by another pack (or on another computer) while this was saved.
// Keep edited text, but require a new decision about any copies that would be made.
export function resumeDraft(saved: Draft, request: TemplateRequest, bots: Bot[]): Draft {
  let stage = saved.stage
  const entries = saved.entries.map((entry) => {
    if (entry.made) return entry
    const choice = request.id === entry.id && request.choice ? request.choice : entry.choice
    const duplicate = entry.include && bots.some((bot) => bot.templateId === entry.id)
    if (duplicate) stage = 'preview'
    return { ...entry, choice, include: duplicate ? saved.entries.length === 1 : entry.include }
  })
  return { ...saved, stage, entries }
}

export function suggestions(entry: Entry) {
  const powers = templateById(entry.id)!.powers
  return entry.id === 'chef' && entry.choice !== 'chat' ? [entry.choice, ...powers] : powers
}

export function botInput(entry: Entry) {
  const { id, emoji, look, line } = templateById(entry.id)!
  const destination = choicesFor(id)[entry.choice]
  let note = ''
  if (id === 'coder' && entry.choice === 'read') note = 'I prefer read-only access. Do not start, message or stop T3 Code threads.'
  if (id === 'chef') note = entry.choice === 'chat' ? 'Keep shopping lists in chat.'
    : `Offer to put shopping lists in ${destination} if connected. Otherwise give me a list in chat.`
  return {
    templateId: id, name: entry.name.trim(), emoji, look, description: line,
    purpose: [entry.purpose.trim(), note].filter(Boolean).join('\n\n'),
  }
}

// A draft belongs to this desktop and this environment. No credentials or permissions are saved.
// The database follows a person across port changes. A port can be reused by someone else.
const key = (database: string) => 'openkumi.templateDrafts.' + database
export function draftsFor(database: string): Draft[] {
  if (!database) return []
  try {
    const saved: Draft[] = JSON.parse(localStorage.getItem(key(database)) ?? '[]')
    return saved.filter((draft) => {
      const item = starterById(draft.id)
      if (!item || !['preview', 'customize', 'review', 'connect'].includes(draft.stage)) return false
      const members = membersOf(item)
      return members.length === draft.entries.length && draft.entries.every((e, i) =>
        e.id === members[i].id && typeof e.name === 'string' && typeof e.purpose === 'string' &&
        typeof e.include === 'boolean' && (e.choice === '' || Object.hasOwn(choicesFor(e.id), e.choice)) &&
        (!e.schedule || (typeof e.schedule.time === 'string' && typeof e.schedule.days === 'string' && typeof e.schedule.prompt === 'string')) &&
        (!e.made || (typeof e.made.id === 'string' && typeof e.made.createdAt === 'number')))
    })
  } catch {
    return []
  }
}

export function saveDraft(database: string, id: string, draft?: Draft) {
  if (!database || stateNow().database !== database) return false
  const rest = draftsFor(database).filter((d) => d.id !== id)
  try {
    if (draft) rest.unshift(draft)
    if (rest.length) localStorage.setItem(key(database), JSON.stringify(rest))
    else localStorage.removeItem(key(database))
    return true
  } catch {
    return false
  }
}
