// Files in a conversation that are no photo: how each kind is shown on its card and opened, the
// same on the phone and the computer. A document or presentation shows a picture of its first page
// (made by the computer, `previewAt`), a table or text its first lines, a video a frame of it, and
// a sound its wave; under it, the file's name and a line saying what it is ("PDF · 2 pages ·
// 1.4 MB"). The facts in that line come from the computer the first time a card asks (`aboutAt`).
import { useEffect, useState } from 'react'
import type { Attachment, FileFacts } from '@openkumi/shared'
import { t } from '@openkumi/shared/i18n'
import { keptAt, sizeOf } from './attachments'
import { api, onEnvironmentChange, request } from './store'

export type CardKind = 'pdf' | 'document' | 'sheet' | 'table' | 'slides' | 'video' | 'sound' | 'markdown' | 'text' | 'archive' | 'other'

const extOf = (name: string) => (name.includes('.') ? name.split('.').pop()!.toLowerCase() : '')

/** Files that are text to read, by their name, whatever type they were sent with. */
const TEXT = new Set(['txt', 'text', 'log', 'json', 'xml', 'yaml', 'yml', 'toml', 'ini', 'csv', 'tsv', 'html', 'htm', 'css', 'js', 'mjs', 'ts', 'tsx', 'jsx', 'py', 'rb', 'go', 'rs', 'java', 'kt', 'swift', 'c', 'h', 'cpp', 'cs', 'php', 'sh', 'sql', 'ics', 'vcf', 'srt', 'vtt'])

/** How a file is shown: by its name first, then by its type. */
export function cardKind(name: string, type: string): CardKind {
  const ext = extOf(name)
  if (ext === 'pdf' || type === 'application/pdf') return 'pdf'
  if (['doc', 'docx', 'pages', 'rtf', 'odt'].includes(ext)) return 'document'
  if (['xls', 'xlsx', 'numbers', 'ods'].includes(ext)) return 'sheet'
  if (ext === 'csv' || ext === 'tsv') return 'table'
  if (['ppt', 'pptx', 'key', 'odp'].includes(ext)) return 'slides'
  if (type.startsWith('video/') || ['mp4', 'm4v', 'mov', 'webm'].includes(ext)) return 'video'
  if (type.startsWith('audio/') || ['mp3', 'm4a', 'aac', 'wav', 'ogg'].includes(ext)) return 'sound'
  if (ext === 'md' || ext === 'markdown') return 'markdown'
  if (type.startsWith('text/') || type === 'application/json' || TEXT.has(ext)) return 'text'
  if (ext === 'zip') return 'archive'
  return 'other'
}

/** Kinds whose card shows a picture of the file made by the computer: a page, a slide, a sheet, a frame. */
export const hasPicture = (kind: CardKind) => kind === 'pdf' || kind === 'document' || kind === 'sheet' || kind === 'slides' || kind === 'video'
/** Kinds whose card and view are drawn from the file's text. */
export const readsText = (kind: CardKind) => kind === 'table' || kind === 'markdown' || kind === 'text'

/** The colours of the badges, by kind: the colours people know these files by. */
const BADGE: Record<CardKind, string> = {
  pdf: '#e5484d', document: '#2f6fde', sheet: '#1f9d55', table: '#1f9d55', slides: '#e0662f',
  video: '#7c5cff', sound: '#ec4899', markdown: '#55555e', text: '#55555e', archive: '#8d7b6a', other: '#55555e',
}

/** The badge beside a file's name: a few letters on its kind's colour ("PDF", "W" for Word, "X" for Excel). */
export function badgeOf(name: string, kind: CardKind): { tag: string; color: string } {
  const ext = extOf(name)
  const tag = ext === 'docx' || ext === 'doc' ? 'W' : ext === 'xlsx' || ext === 'xls' ? 'X' : ext === 'pptx' || ext === 'ppt' ? 'P' : ext === 'markdown' ? 'MD' : ext.toUpperCase().slice(0, 4) || '?'
  return { tag, color: BADGE[kind] }
}

/** What a file is, in a word or two: "PDF", "Word", "Excel", "Video". */
export function kindWords(name: string, kind: CardKind): string {
  const ext = extOf(name)
  switch (kind) {
    case 'pdf':
      return 'PDF'
    case 'document':
      return ext === 'docx' || ext === 'doc' ? 'Word' : ext === 'pages' ? 'Pages' : ext === 'rtf' ? 'RTF' : t('Document')
    case 'sheet':
      return ext === 'xlsx' || ext === 'xls' ? 'Excel' : ext === 'numbers' ? 'Numbers' : t('Spreadsheet')
    case 'table':
      return ext.toUpperCase()
    case 'slides':
      return ext === 'pptx' || ext === 'ppt' ? 'PowerPoint' : ext === 'key' ? 'Keynote' : t('Presentation')
    case 'video':
      return t('Video')
    case 'sound':
      return t('Sound')
    case 'markdown':
      return 'Markdown'
    case 'archive':
      return 'ZIP'
    default:
      return ext ? ext.toUpperCase().slice(0, 5) : t('File')
  }
}

/** A length for people to read: "0:42", "1:12:05". */
export function clock(seconds: number): string {
  const s = Math.max(0, Math.round(seconds))
  const two = (n: number) => String(n).padStart(2, '0')
  return s >= 3600 ? `${Math.floor(s / 3600)}:${two(Math.floor((s % 3600) / 60))}:${two(s % 60)}` : `${Math.floor(s / 60)}:${two(s % 60)}`
}

/** The line under a file's name: its kind, what the computer could tell of it, and its size ("PDF · 2 pages · 1.4 MB"). */
export function factsLine(file: Pick<Attachment, 'name' | 'size'>, kind: CardKind, facts: FileFacts | null): string {
  const parts = [kindWords(file.name, kind)]
  if (facts?.pages) parts.push(t('{count, plural, one {# page} other {# pages}}', { count: facts.pages }))
  if (facts?.slides) parts.push(t('{count, plural, one {# slide} other {# slides}}', { count: facts.slides }))
  if (facts?.sheets) parts.push(t('{count, plural, one {# sheet} other {# sheets}}', { count: facts.sheets }))
  if (facts?.files !== undefined) parts.push(t('{count, plural, one {# file} other {# files}}', { count: facts.files }))
  if (facts?.seconds) parts.push(clock(facts.seconds))
  parts.push(sizeOf(file.size))
  return parts.join(' · ')
}

/** Where the computer says what it knows of a file a conversation keeps (pages, length, a sound's wave, what a ZIP holds). */
export const aboutAt = (threadId: string, id: string) => `${keptAt(threadId, id)}/about`
/** What the bot reads of a PDF a conversation keeps. */
export const pdfWordsAt = (threadId: string, id: string) => `${keptAt(threadId, id)}/text`

// ---- what a card fetches, kept while the app runs: the conversation's copies never change

const facts = new Map<string, Promise<FileFacts>>()
const texts = new Map<string, Promise<string>>()
onEnvironmentChange(() => {
  facts.clear()
  texts.clear()
})

/** Facts are only asked for kinds that have some to tell. */
const TOLD: CardKind[] = ['pdf', 'document', 'sheet', 'slides', 'video', 'sound', 'archive']

/** What the computer knows of a file a conversation keeps; null until it has said, and for a kind it has nothing to say of. */
export function useFileFacts(threadId: string, file: Pick<Attachment, 'id' | 'name' | 'type'>): FileFacts | null {
  const at = TOLD.includes(cardKind(file.name, file.type)) ? aboutAt(threadId, file.id) : ''
  const [got, setGot] = useState<{ at: string; facts: FileFacts } | null>(null)
  useEffect(() => {
    if (!at) return
    let job = facts.get(at)
    if (!job) {
      job = api<FileFacts>('GET', at)
      facts.set(at, job)
      // Not kept when it failed, so it is asked for again next time (the connection may be back).
      job.catch(() => facts.delete(at))
    }
    let live = true
    job.then((f) => live && setGot({ at, facts: f }), () => {})
    return () => void (live = false)
  }, [at])
  return got?.at === at ? got.facts : null
}

/** The most of a file's text fetched for its card, to show its first lines; a larger one's card has none. */
export const CARD_TEXT = 512 * 1024
/** The most of a file's text shown whole; a larger one is shown in part, or saved to be read elsewhere. */
export const VIEW_TEXT = 2 * 1024 * 1024

/**
 * A text file a conversation keeps, as text: for a card only its start (`most`), for the view all of
 * it up to VIEW_TEXT. Null while it comes; an Error when it could not be had.
 */
export function useFileText(threadId: string, file: Pick<Attachment, 'id' | 'size'>, wanted: boolean, most = VIEW_TEXT): string | Error | null {
  const at = wanted && file.size <= most ? keptAt(threadId, file.id) : ''
  const [got, setGot] = useState<{ at: string; text: string | Error } | null>(null)
  useEffect(() => {
    if (!at) return
    let job = texts.get(at)
    if (!job) {
      job = request('GET', at).then((res) => res.text())
      texts.set(at, job)
      job.catch(() => texts.delete(at))
    }
    let live = true
    job.then(
      (text) => live && setGot({ at, text }),
      (e) => live && setGot({ at, text: e instanceof Error ? e : new Error(String(e)) }),
    )
    return () => void (live = false)
  }, [at])
  if (wanted && file.size > most) return new Error(t('This file is too large to show here.'))
  return got?.at === at ? got.text : null
}

/** A name no longer than `most` characters, shortened in the middle so its end (and its kind) still shows. */
export function middle(name: string, most = 40): string {
  // By characters, not code units, so an emoji is never cut in two.
  const chars = Array.from(name)
  if (chars.length <= most) return name
  return `${chars.slice(0, Math.ceil((most - 1) * 0.6)).join('')}…${chars.slice(-Math.floor((most - 1) * 0.4)).join('')}`
}

/** A line of Markdown as a card writes it: headings bold, lists with their marks. No more is needed to recognise a note. */
export function markdownLine(line: string): { text: string; heading?: number; done?: boolean } {
  const heading = line.match(/^(#{1,6})\s+(.*)/)
  if (heading) return { text: heading[2], heading: heading[1].length }
  const task = line.match(/^\s*[-*+]\s+\[([ xX])\]\s+(.*)/)
  if (task) return { text: `${task[1] === ' ' ? '☐' : '☑'} ${task[2]}`, done: task[1] !== ' ' }
  const item = line.match(/^(\s*)[-*+]\s+(.*)/)
  if (item) return { text: `${item[1]}•  ${item[2]}` }
  return { text: line.replace(/[*_`]/g, '') }
}

/** The first lines of a text for its card: no more than `lines`, each no longer than a card is wide. */
export const firstLines = (text: string, lines = 8) =>
  text
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .slice(0, lines)
    .map((line) => (line.length > 120 ? `${Array.from(line).slice(0, 120).join('')}…` : line))
    .join('\n')
