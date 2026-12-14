// The server reads data, never the bot's HTML. Each name selects a scalar or specific
// columns, so the page only gets the fields used in the design.
import fs from 'node:fs'
import path from 'node:path'
import type { ArtifactSnapshot, ArtifactValue } from '@openkumi/shared'
import { localMetric } from './db.ts'
import { connectionId, superpowerOfTool } from './mcp.ts'
import { getPublic, publicUrl, readTool, stable } from './watch.ts'
import { resolve } from './workspace.ts'

export const kinds = ['tokens', 'runs', 'report', 'json', 'tool'] as const
export interface Source {
  name: string
  kind: typeof kinds[number]
  target?: string
  args?: Record<string, unknown>
  field?: string
  columns?: string[]
  binding?: string
}

// Only fixed messages may escape a read, never private files, URLs or provider errors.
export class SourceError extends Error {}
function invalid(message: string): never {
  throw new SourceError(message)
}
export function field(value: unknown, limit: number, label: string) {
  if (typeof value !== 'string' || !value.trim() || value.length > limit) return invalid(`Check ${label} (1–${limit} characters).`)
  return value.trim()
}

function connection(botId: string, name: string) {
  const id = superpowerOfTool(botId, name)
  if (!id) return invalid('Enable the connected service for this bot.')
  return connectionId(botId, id)
}

export function cleanSources(botId: string, raw: Source[]): Source[] {
  if (!Array.isArray(raw) || raw.length > 12) return invalid('Use up to twelve named sources.')
  const names = new Set<string>()
  return raw.map((input) => {
    const name = field(input?.name, 48, 'the source name')
    if (!/^[a-zA-Z_][\w]*$/.test(name) || name in Object.prototype || names.has(name))
      return invalid('Use a unique identifier for each source name.')
    names.add(name)
    const { kind } = input
    if (!kinds.includes(kind)) return invalid('Choose a supported source.')
    const source: Source = { name, kind }
    if (kind === 'tokens' || kind === 'runs') return source
    const target = field(input.target, 700, 'the source target')
    if (kind === 'report') {
      if (!target.startsWith('files/') || !target.endsWith('.json') || /[\\:\0]/.test(target) || target.split('/').some((p) => !p || p.startsWith('.')))
        return invalid('Choose a JSON file under files/ in this bot’s workspace.')
      source.target = target
    } else if (kind === 'json') {
      const url = publicUrl(target)
      if (url.search || url.hash) return invalid('Use a public HTTPS address without a query, fragment or credentials.')
      source.target = url.href
    } else {
      source.target = target
      source.binding = connection(botId, target)
      const args = input.args ?? {}
      if (typeof args !== 'object' || Array.isArray(args) || JSON.stringify(args).length > 4000)
        return invalid('Give tool arguments as a small JSON object.')
      // Different key order must not cause another read or reset history.
      source.args = JSON.parse(stable(args))
    }
    if (input.field) {
      source.field = field(input.field, 160, 'the field path')
      if (!/^[\w.-]+$/.test(source.field)) return invalid('Use dot-separated field names.')
    }
    if (input.columns !== undefined) {
      const { columns } = input
      if (!Array.isArray(columns) || !columns.length || columns.length > 20 || new Set(columns).size !== columns.length ||
          columns.some(c => typeof c !== 'string' || !c.trim() || c.length > 80 || c in Object.prototype))
        return invalid('Select 1–20 distinct column names.')
      source.columns = columns
    }
    return source
  })
}

/** The literal YYYY-MM-DD.json follows a dated series in one folder. Never read arbitrary globs. */
function reportFile(botId: string, target: string) {
  const dir = path.dirname(target)
  const folder = resolve(botId, dir)
  // Workspace links may point at another folder of this same bot. Only read the file as named under files/.
  if (fs.realpathSync(folder.abs) !== path.join(fs.realpathSync(resolve(botId, '').abs), dir))
    return invalid('Choose a report folder without symbolic links.')
  let file = path.basename(target)
  if (file === 'YYYY-MM-DD.json') {
    const latest = fs.readdirSync(folder.abs).filter((name) => {
      if (!/^\d{4}-\d{2}-\d{2}\.json$/.test(name)) return false
      const day = name.slice(0, 10)
      const at = Date.parse(day)
      return Number.isFinite(at) && new Date(at).toISOString().startsWith(day)
    }).sort().at(-1)
    if (!latest) return invalid('No dated JSON reports found in that folder.')
    file = latest
  }
  const { abs } = resolve(botId, path.join(dir, file))
  const stat = fs.lstatSync(abs)
  if (!stat.isFile() || stat.size > 2_000_000) return invalid('Choose a regular JSON report up to 2 MB.')
  return { abs, file, modified: stat.mtimeMs }
}

function readReport(botId: string, target: string) {
  try {
    const { abs, file, modified } = reportFile(botId, target)
    return { data: JSON.parse(fs.readFileSync(abs, 'utf8')) as unknown, report: { file, modified } }
  } catch (e) {
    if (e instanceof SourceError) throw e
    return invalid('Could not read the JSON report. Check the file and its contents.')
  }
}

/** Which file a report source would read now, and when it was written, without reading it. Empty when there is none. */
export function reportStamp(botId: string, target: string) {
  try {
    const { file, modified } = reportFile(botId, target)
    return { stamp: file + '@' + modified, modified }
  } catch {
    return { stamp: '', modified: 0 }
  }
}

const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

/**
 * Whether an automation's prompt names where a report is written: its folder for a dated series
 * (files/reports/live, or reports/live/, for files/reports/live/YYYY-MM-DD.json), else the file.
 * A folder named like it (files/reports/live-old) is another one. A bot's automation can only
 * write in that bot's own workspace.
 */
export function namesReport(prompt: string, target: string) {
  const [, ...rest] = target.split('/')
  const dated = path.basename(target) === 'YYYY-MM-DD.json'
  const inside = dated ? rest.slice(0, -1).join('/') : rest.join('/')
  // A dated series right in files/ is only named by the dated file itself.
  const name = escape(inside)
  const end = '(?![\\w-]|\\.\\w)'
  // Without files/ in front, a folder is only one with its slash after: "weekly" alone is a word.
  const named = !inside ? 'files/(?:YYYY|<|\\{|\\d{4}-)' : dated ? `(?:files/${name}${end}|${name}/)` : `(?:files/)?${name}${end}`
  return new RegExp('(?:^|[^\\w./-])' + named).test(prompt)
}

function scalar(value: unknown): ArtifactValue {
  if (value === null || typeof value === 'string' || typeof value === 'boolean' || (typeof value === 'number' && Number.isFinite(value))) return value
  return invalid('Select a single value or give columns for an array of records.')
}

function select(value: unknown, { field, columns }: Source) {
  if (field) for (const key of field.split('.')) {
    if (!value || typeof value !== 'object' || !Object.hasOwn(value, key)) return invalid('The selected field is missing.')
    value = (value as Record<string, unknown>)[key]
  }
  if (!columns) return scalar(value)
  if (!Array.isArray(value) || value.length > 1000) return invalid('Select an array of at most 1,000 records.')
  return value.map(row => Object.fromEntries(columns.map(key => {
    if (!row || typeof row !== 'object' || !Object.hasOwn(row, key)) return invalid('A selected column is missing.')
    return [key, scalar(row[key])]
  })))
}

interface Reading {
  data: unknown
  report?: { file: string; modified: number }
}
async function read(botId: string, source: Source, signal: AbortSignal): Promise<Reading> {
  const { kind, target } = source
  switch (kind) {
    case 'tokens':
    case 'runs':
      return { data: localMetric(botId, kind, Date.now()) }
    case 'report':
      return readReport(botId, target!)
    case 'tool':
      // Re-resolves the tool and checks read-only permissions on every single call.
      if (connection(botId, target!) !== source.binding) return invalid('Connection changed. Ask the bot to reconnect this source.')
      return readTool(botId, target!, source.args!, signal)
    case 'json': {
      const result = await getPublic(target!, signal)
      if (result.status !== 200) return invalid(`Public feed returned HTTP ${result.status}.`)
      return { data: JSON.parse(result.body) }
    }
  }
}

/** All fields from a file or query see the very same response. Commit the entire snapshot or none of it. */
export async function collect(botId: string, sources: Source[], stop: AbortSignal) {
  const reads = new Map<string, Reading>()
  const data: ArtifactSnapshot['data'] = {}
  const reports: ArtifactSnapshot['reports'] = {}
  const signal = AbortSignal.any([stop, AbortSignal.timeout(45_000)])
  for (const source of sources) {
    const { name, kind, target, args } = source
    const key = JSON.stringify([kind, target, args])
    try {
      signal.throwIfAborted()
      const result = reads.get(key) ?? await read(botId, source, signal)
      signal.throwIfAborted()
      reads.set(key, result)
      data[name] = select(result.data, source)
      if (result.report) reports[name] = result.report
      if (JSON.stringify(data).length > 250_000) return invalid('Select fewer columns or rows.')
    } catch (e) {
      const reason = e instanceof SourceError ? e.message : signal.aborted ? 'Read timed out.' : 'Check access and data format.'
      return invalid(`${name} — ${reason}`)
    }
  }
  for (const s of sources) if (s.kind === 'tool' && connection(botId, s.target!) !== s.binding)
    return invalid('Connection changed. Ask the bot to reconnect this source.')
  return { data, reports }
}
