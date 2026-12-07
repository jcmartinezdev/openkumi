// A bot's workspace as every app shows it: its own instructions (AGENTS.md), its memory, and its
// working files under files/, with the recorded changes to all but the working files.
// What is fetched from the server for it is in the store (useFiles, useChanges).
import type { FileEntry, HistoryEntry } from '@openkumi/shared'
import { locale, t } from '@openkumi/shared/i18n'

/** The file the bot keeps its own instructions in. */
export const INSTRUCTIONS = 'AGENTS.md'

/** Where the server keeps one of a bot's files. Add `&download=1` for its bytes. */
export const fileUrl = (botId: string, path: string) => `/api/bots/${encodeURIComponent(botId)}/file?path=${encodeURIComponent(path)}`

/** Working files (files/) are left out of the recorded changes; everything else in the workspace is in them. */
export const isRecorded = (path: string) => path !== 'files' && !path.startsWith('files/')

/** What a file is, for its icon and for how it is shown. */
export type FileKind = 'instructions' | 'markdown' | 'picture' | 'table' | 'text' | 'pdf' | 'sound' | 'video' | 'other'

const extOf = (path: string) => {
  const name = path.split('/').pop() ?? ''
  return name.includes('.') ? name.split('.').pop()!.toLowerCase() : ''
}

/** Kinds of file that are no text to read: shown with a card (what kind of file, how big) instead. */
const OTHER: Record<string, string> = {
  docx: t('Word document'), doc: t('Word document'), odt: t('Text document'), pages: t('Pages document'),
  xlsx: t('Excel spreadsheet'), xls: t('Excel spreadsheet'), ods: t('Spreadsheet'), numbers: t('Numbers spreadsheet'),
  pptx: t('PowerPoint presentation'), ppt: t('PowerPoint presentation'), odp: t('Presentation'), key: t('Keynote presentation'),
  zip: t('ZIP archive'), gz: t('Compressed file'), tgz: t('Compressed file'), '7z': t('Compressed file'), rar: t('Compressed file'),
  heic: t('HEIC photo'), heif: t('HEIF photo'), tif: t('TIFF picture'), tiff: t('TIFF picture'), bmp: t('BMP picture'), epub: t('EPUB book'),
  dmg: t('Disk image'), exe: t('Windows program'), app: t('Mac app'), pkg: t('Installer'), ttf: t('Font'), otf: t('Font'), woff: t('Font'), woff2: t('Font'),
}

export function kindOfFile(path: string): FileKind {
  if (path === INSTRUCTIONS) return 'instructions'
  const ext = extOf(path)
  if (ext === 'md' || ext === 'markdown') return 'markdown'
  if (['png', 'jpg', 'jpeg', 'gif', 'webp'].includes(ext)) return 'picture'
  if (ext === 'csv' || ext === 'tsv') return 'table'
  if (ext === 'pdf') return 'pdf'
  if (['mp3', 'm4a', 'aac', 'wav', 'ogg'].includes(ext)) return 'sound'
  if (['mp4', 'm4v', 'mov', 'webm'].includes(ext)) return 'video'
  if (ext in OTHER) return 'other'
  return 'text'
}

/** A file's kind in words, for the card of one that cannot be shown: "Excel spreadsheet", "ZIP archive", "XYZ file". */
export const kindInWords = (path: string) => OTHER[extOf(path)] ?? (extOf(path) ? t('{ext} file', { ext: extOf(path).toUpperCase() }) : t('File'))

/** The short tag on a file's card: "XLSX", "PDF". */
export const tagOf = (path: string) => extOf(path).toUpperCase().slice(0, 5)

/**
 * Whether "Open on this Mac" is offered for a file: documents, pictures, sound and video, which
 * open in a viewer, never anything that runs. The server holds the same list (OPENS_IN_ITS_APP in
 * apps/server/src/http.ts) and refuses the rest.
 */
export const opensInItsApp = (path: string) => /\.(pdf|png|jpe?g|gif|webp|heic|heif|tiff?|bmp|txt|md|csv|tsv|rtf|docx|xlsx|pptx|pages|numbers|key|odt|ods|odp|epub|mp3|m4a|aac|wav|mp4|m4v|mov)$/i.test(path)

/** Where the server gives what the bot reads of a PDF: { text, pages, scanned }. */
export const pdfTextUrl = (botId: string, path: string) => `/api/bots/${encodeURIComponent(botId)}/file/text?path=${encodeURIComponent(path)}`

/** What the bot reads of a PDF, as the server gives it. */
export interface PdfReading {
  /** All of it, page by page, as read_file gives it. */
  text: string
  pages: number
  /** No words on any page: its pages are pictures, so the bot gets nothing from it. */
  scanned: boolean
}

/** The most rows of a table shown at once: the rest is there when the file is opened elsewhere. */
export const TABLE_ROWS = 1000
/** The most columns shown: a file with one very long line would otherwise make every row that wide. */
export const TABLE_COLUMNS = 50

/**
 * A CSV or TSV file as rows of cells, for showing as a table: quoted cells may hold the separator,
 * new lines and doubled quotes. Gives the first `limit` rows after the header, and how many there are.
 */
export function readTable(text: string, tabs: boolean, limit = TABLE_ROWS): { header: string[]; rows: string[][]; total: number; columns: number } {
  const sep = tabs ? '\t' : ','
  const body = text.replace(/^\uFEFF/, '')
  const all: string[][] = []
  let row: string[] = []
  let cell = ''
  let quoted = false
  /** Whether the row has a quoted cell: then even one empty cell ("") is a row. */
  let marked = false
  const end = () => {
    row.push(cell)
    cell = ''
  }
  // A line with nothing on it is no row.
  const close = () => (row.length > 1 || row[0] !== '' || marked ? all.push(row) : 0, (row = []), (marked = false))
  for (let i = 0; i < body.length; i++) {
    const c = body[i]
    if (quoted) {
      if (c === '"' && body[i + 1] === '"') (cell += '"'), i++
      else if (c === '"') quoted = false
      else cell += c
    } else if (c === '"' && cell === '') quoted = marked = true
    else if (c === sep) end()
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && body[i + 1] === '\n') i++
      end()
      close()
    } else cell += c
  }
  if (cell !== '' || row.length || marked) {
    end()
    close()
  }
  const [header = [], ...rest] = all
  const columns = rest.reduce((most, r) => Math.max(most, r.length), header.length)
  const width = Math.min(columns, TABLE_COLUMNS)
  const fit = (r: string[]) => (r.length < width ? [...r, ...Array(width - r.length).fill('')] : r.slice(0, width))
  return { header: fit(header), rows: rest.slice(0, limit).map(fit), total: rest.length, columns }
}

/** Whether a column holds numbers (blank cells aside), to line them up on the right. */
export const isNumberColumn = (rows: string[][], column: number) => {
  const cells = rows.map((r) => r[column]?.trim() ?? '').filter(Boolean)
  return cells.length > 0 && cells.every((c) => /^[-+(]?[$€£¥]?\s?[\d.,\s]+%?\)?$/.test(c) && /\d/.test(c))
}

export const nameOf = (path: string) => path.split('/').pop() || path
export const folderOf = (path: string) => path.split('/').slice(0, -1).join('/')

export interface Summary {
  /** Files in memory/. */
  notes: number
  /** Files under files/. */
  working: number
  /** Of those, the ones in files/inbox/: what the owner sent in the conversation. */
  inbox: number
  files: number
  bytes: number
}

export function summarize(entries: FileEntry[]): Summary {
  const files = entries.filter((e) => !e.dir)
  return {
    notes: files.filter((e) => e.path.startsWith('memory/')).length,
    working: files.filter((e) => e.path.startsWith('files/')).length,
    inbox: files.filter((e) => e.path.startsWith('files/inbox/')).length,
    files: files.length,
    bytes: files.reduce((n, e) => n + e.size, 0),
  }
}

/** The workspace in a few words: "6 notes in memory · 31 working files". */
export const notesAndFiles = (s: Summary) =>
  t('{notes, plural, one {{notes} note} other {{notes} notes}} in memory · {files, plural, one {{files} working file} other {{files} working files}}', { notes: s.notes, files: s.working })

/** Shorter, for a row on the phone: "Instructions, 6 notes, 31 working files". */
export const inShort = (s: Summary) =>
  t('Instructions, {notes, plural, one {{notes} note} other {{notes} notes}}, {files, plural, one {{files} working file} other {{files} working files}}', { notes: s.notes, files: s.working })

/** What a top folder or file of the workspace is for, in a word or two, next to its name. */
export function hintOf(path: string, s: Summary): string {
  if (path === INSTRUCTIONS) return t('Its instructions')
  if (path === 'memory') return t('{count, plural, one {{count} note} other {{count} notes}}', { count: s.notes })
  if (path === 'files') return t('{count, plural, one {{count} working file} other {{count} working files}}', { count: s.working })
  if (path === 'files/inbox') return t('{count} from you', { count: s.inbox })
  return ''
}

/** What is directly in a folder ('' for the top), folders first; each folder with how many files are in it, at any depth. */
export function childrenOf(entries: FileEntry[], dir: string): { entry: FileEntry; count: number }[] {
  const prefix = dir ? `${dir}/` : ''
  const depth = dir ? dir.split('/').length : 0
  return entries
    .filter((e) => e.path.startsWith(prefix) && e.path.split('/').length === depth + 1)
    .map((entry) => ({ entry, count: entry.dir ? entries.filter((e) => !e.dir && e.path.startsWith(`${entry.path}/`)).length : 0 }))
    .sort((a, b) => Number(b.entry.dir) - Number(a.entry.dir) || a.entry.path.localeCompare(b.entry.path))
}

/** The files whose name has every word typed, for finding one by name. */
export function findFiles(entries: FileEntry[], query: string): FileEntry[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean)
  return entries.filter((e) => !e.dir && words.every((w) => nameOf(e.path).toLowerCase().includes(w)))
}

/** The newest recorded change to a file. */
export const lastChange = (changes: HistoryEntry[], path: string) => changes.find((c) => c.files.includes(path))

const pad = (n: number) => String(n).padStart(2, '0')
/** The time of day of a moment: "12:14". */
export const clockOf = (time: number) => `${pad(new Date(time).getHours())}:${pad(new Date(time).getMinutes())}`

const dayOf = (time: number) => new Date(time).setHours(0, 0, 0, 0)
const upper = (text: string) => text.charAt(0).toUpperCase() + text.slice(1)
/** A date in a few words: "3 Nov", or "3 Nov 2025" in another year than `now`'s. */
const dateOf = (d: Date, now: number) => `${d.getDate()} ${d.toLocaleString(locale('en-GB'), { month: 'short' })}${d.getFullYear() === new Date(now).getFullYear() ? '' : ` ${d.getFullYear()}`}`

/** How long ago, in words: "just now", "2 hours ago", "yesterday", "on 3 Nov". */
export function since(time: number, now = Date.now()): string {
  const minutes = Math.floor((now - time) / 60_000)
  if (minutes < 1) return t('just now')
  if (minutes < 60) return t('{count, plural, one {# minute ago} other {# minutes ago}}', { count: minutes })
  const days = Math.round((dayOf(now) - dayOf(time)) / 86_400_000)
  if (days < 1) return t('{count, plural, one {# hour ago} other {# hours ago}}', { count: Math.floor(minutes / 60) })
  if (days === 1) return t('yesterday')
  if (days < 7) return t('{count} days ago', { count: days })
  return t('on {date}', { date: dateOf(new Date(time), now) })
}

/** Changes under the day they were made: "Today", "Yesterday", "Thu 13 Nov". Newest first, as given. */
export function byDay(changes: HistoryEntry[], now = Date.now()): { day: string; changes: HistoryEntry[] }[] {
  const groups: { day: string; changes: HistoryEntry[] }[] = []
  for (const change of changes) {
    const days = Math.round((dayOf(now) - dayOf(change.time)) / 86_400_000)
    const d = new Date(change.time)
    const day =
      days === 0 ? t('Today')
      : days === 1 ? t('Yesterday')
      : upper(`${d.toLocaleString(locale('en-GB'), { weekday: 'short' })} ${dateOf(d, now)}`)
    if (groups.at(-1)?.day === day) groups.at(-1)!.changes.push(change)
    else groups.push({ day, changes: [change] })
  }
  return groups
}

/** Who made a change, as it is shown: the bot's name, "You" or "OpenKumi". */
export const authorOf = (change: HistoryEntry, botName: string) => (change.author === 'bot' ? botName : change.author === 'you' ? t('You') : 'OpenKumi')

export interface DiffLine {
  kind: 'add' | 'del' | 'same' | 'gap'
  text: string
}

/** A change as git reports it, as the files it touched, each with its added, removed and unchanged lines. */
export function parseDiff(text: string): { file: string; lines: DiffLine[] }[] {
  const files: { file: string; lines: DiffLine[] }[] = []
  for (const line of text.split('\n')) {
    const file = line.match(/^diff --git a\/.* b\/(.*)$/)
    const lines = files.at(-1)?.lines
    if (file) files.push({ file: file[1], lines: [] })
    else if (!lines) continue
    else if (line.startsWith('@@')) lines.length && lines.push({ kind: 'gap', text: '⋯' })
    else if (/^(index |--- |\+\+\+ |new file|deleted file|similarity|rename |\\ No newline)/.test(line)) continue
    else if (line.startsWith('+')) lines.push({ kind: 'add', text: line.slice(1) })
    else if (line.startsWith('-')) lines.push({ kind: 'del', text: line.slice(1) })
    else if (line.startsWith(' ')) lines.push({ kind: 'same', text: line.slice(1) })
  }
  return files
}
