// What the apps show of the files a conversation keeps, besides the files themselves: small
// pictures of photos and videos for a gallery's tiles, a picture of a document's first page for its
// card (a phone draws a card from a few dozen kilobytes instead of a file of several megabytes),
// and a few facts for a card's line (how many pages, how long, a sound's wave, what a ZIP holds).
// Each is made once, the first time an app asks, by what the computer has for it (on a Mac: `sips`
// for photos, Quick Look for videos and documents, `afconvert` for sound), and kept with the bot's
// private files. The conversation's copies never change, so neither does what is made of them.
// Where a picture cannot be made (on Linux and Windows for now), the apps show the photo itself, and
// anything else by its name.
import { execFile } from 'node:child_process'
import crypto from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import type { FileFacts } from '@openkumi/shared'
import { privateDir } from './config.ts'
import { inGallery, typeOf } from './attachments.ts'
import { zipEntries, zipText } from './zip.ts'

/** The long side of a preview: a gallery's largest tile on a phone's screen, at its three pixels a point. */
const SIDE = 720
/** The long side of a document's picture: a page's width fills a card at three pixels a point, and the desktop's larger view. */
const PAGE_SIDE = 1200
/** A photo lighter than this is shown as it is: a preview would save little, and could be larger than it. */
const SMALL = 300_000
/** How many are made at once: a phone asks for six tiles together, and a computer has other work. */
const AT_ONCE = 2
/** How long making one may take before it is given up. */
const TIMEOUT = 20_000
/** The most of a file read for its facts: a larger PDF or recording is only named. */
const MOST_READ = 100_000_000
/** How many slices a sound's wave has. */
const PEAKS = 48
/** How many of a ZIP's files are named. */
const INSIDE = 30

const previewsOf = (botId: string, threadId: string) => path.join(privateDir(botId), 'previews', threadId)

/** Whether this computer can make previews. */
export const canPreview = process.platform === 'darwin'

/** Documents Quick Look draws a first page of: PDFs, Word, Excel and PowerPoint, Pages, Numbers and Keynote, and their kin. */
const DOCUMENT = /\.(pdf|docx?|xlsx?|pptx?|pages|numbers|key|rtf|odt|ods|odp)$/i
export const isDocument = (name: string) => DOCUMENT.test(name)

/** The preview of a file a conversation keeps (`kept`: where it is), made now if it has none yet. Null when it cannot be made. */
export async function previewOf(botId: string, threadId: string, id: string, kept: string): Promise<string | null> {
  const type = typeOf(kept)
  const document = isDocument(kept)
  if (!canPreview || !(inGallery(type) || document)) return null
  // A phone's HEIC is not drawn by every app, so it always has one.
  if (/^image\/(png|jpeg|gif|webp)$/.test(type) && fs.statSync(kept).size < SMALL) return null
  const file = path.join(previewsOf(botId, threadId), `${id}.jpg`)
  if (fs.existsSync(file)) return file
  // One Quick Look drew nothing for (a kind it has no drawing of) is not asked again each time a card shows.
  if (fs.existsSync(`${file}.none`)) return null
  return once(file, () => make(kept, file, type.startsWith('video/') || document, document ? PAGE_SIDE : SIDE))
}

/** What the apps say about a file a conversation keeps, worked out now if it was not before. */
export async function factsOf(botId: string, threadId: string, id: string, kept: string): Promise<FileFacts> {
  const file = path.join(previewsOf(botId, threadId), `${id}.json`)
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8')) as FileFacts
  } catch {
    // Not worked out yet.
  }
  return once(file, async () => {
    const facts = await learn(kept)
    fs.mkdirSync(path.dirname(file), { recursive: true })
    const half = `${file}.${crypto.randomBytes(4).toString('hex')}`
    fs.writeFileSync(half, JSON.stringify(facts))
    fs.renameSync(half, file)
    return facts
  })
}

/** Two apps asking at once for the same one wait for the same making. */
const pending = new Map<string, Promise<any>>()
function once<T>(file: string, job: () => Promise<T>): Promise<T> {
  let making = pending.get(file) as Promise<T> | undefined
  if (!making) {
    making = queued(job).finally(() => pending.delete(file))
    pending.set(file, making)
  }
  return making
}

let running = 0
const waiting: (() => void)[] = []
async function queued<T>(job: () => Promise<T>): Promise<T> {
  if (running >= AT_ONCE) await new Promise<void>((go) => waiting.push(go))
  running++
  try {
    return await job()
  } finally {
    running--
    waiting.shift()?.()
  }
}

/** Makes the preview in a folder of its own, then puts it in place, so a half-made one is never served. */
async function make(kept: string, file: string, quickLook: boolean, side: number): Promise<string | null> {
  fs.mkdirSync(path.dirname(file), { recursive: true })
  const work = fs.mkdtempSync(path.join(path.dirname(file), `.making-${crypto.randomBytes(4).toString('hex')}-`))
  try {
    let picture = kept
    if (quickLook) {
      // Quick Look draws a frame of a video, or a document's first page, as the Finder does, as a PNG named after it.
      await run('qlmanage', ['-t', '-s', String(side), '-o', work, kept])
      const drawn = fs.readdirSync(work).find((name) => name.endsWith('.png'))
      if (!drawn) {
        fs.writeFileSync(`${file}.none`, '')
        return null
      }
      picture = path.join(work, drawn)
    }
    const out = path.join(work, 'preview.jpg')
    await run('sips', ['-s', 'format', 'jpeg', '-s', 'formatOptions', '75', '-Z', String(side), picture, '--out', out])
    if (!fs.existsSync(out)) return null
    fs.renameSync(out, file)
    return file
  } catch {
    return null
  } finally {
    fs.rmSync(work, { recursive: true, force: true })
  }
}

function run(program: string, args: string[]): Promise<void> {
  return new Promise((resolve, reject) => {
    execFile(program, args, { timeout: TIMEOUT, maxBuffer: 1_000_000 }, (error) => (error ? reject(error) : resolve()))
  })
}

// ---- facts

/** What can be told of a file: each kind by what it holds. What cannot be read is left out, not guessed. */
async function learn(kept: string): Promise<FileFacts> {
  const type = typeOf(kept)
  const ext = path.extname(kept).toLowerCase()
  const size = fs.statSync(kept).size
  try {
    if (ext === '.pdf') return size <= MOST_READ ? { pages: await pdfPages(kept) } : {}
    if (ext === '.docx' || ext === '.pptx' || ext === '.xlsx') return office(kept, ext)
    if (ext === '.zip') return zipped(kept)
    if (type.startsWith('audio/')) return size <= MOST_READ ? await sound(kept) : {}
    if (type.startsWith('video/')) return seconds(movieSeconds(kept))
  } catch {
    // A file that is not what its name says: nothing to tell.
  }
  return {}
}

const seconds = (s: number | null): FileFacts => (s && Number.isFinite(s) && s > 0 ? { seconds: Math.round(s * 10) / 10 } : {})

async function pdfPages(kept: string): Promise<number> {
  // Loaded the first time: it is large, and most servers never need it.
  const { getDocumentProxy } = await import('unpdf')
  const doc = await getDocumentProxy(new Uint8Array(fs.readFileSync(kept)))
  const pages = doc.numPages
  void doc.loadingTask.destroy()
  return pages
}

/** Word, PowerPoint and Excel files say in a few lines of their own how many pages, slides or sheets they have. */
function office(kept: string, ext: string): FileFacts {
  if (ext === '.xlsx') {
    const book = zipText(kept, 'xl/workbook.xml')
    const sheets = book?.match(/<(\w+:)?sheet\b/g)?.length
    return sheets ? { sheets } : {}
  }
  const app = zipText(kept, 'docProps/app.xml') ?? ''
  const count = Number(app.match(ext === '.docx' ? /<Pages>(\d+)<\/Pages>/ : /<Slides>(\d+)<\/Slides>/)?.[1])
  if (!count) return {}
  return ext === '.docx' ? { pages: count } : { slides: count }
}

/** What a ZIP holds: its files, not its folders, nor what the Mac adds to the ZIPs it makes. Nothing for one that cannot be read. */
function zipped(kept: string): FileFacts {
  const entries = zipEntries(kept)
  if (!entries) return {}
  const files = entries.filter((e) => !e.name.endsWith('/') && !e.name.startsWith('__MACOSX/') && path.posix.basename(e.name) !== '.DS_Store')
  return { files: files.length, inside: files.slice(0, INSIDE).map((e) => ({ name: e.name, size: e.size })) }
}

/**
 * A recording's length and wave. On a Mac, `afconvert` makes a WAV of it at 2,000 samples a second,
 * one channel, to measure; elsewhere, an M4A's length is read from the file itself, and it has no wave.
 */
async function sound(kept: string): Promise<FileFacts> {
  if (canPreview) {
    const work = fs.mkdtempSync(path.join(os.tmpdir(), 'openkumi-sound-'))
    try {
      const wav = path.join(work, 'sound.wav')
      await run('afconvert', ['-f', 'WAVE', '-d', 'LEI16@2000', '-c', '1', kept, wav])
      const measured = measure(fs.readFileSync(wav), 2000)
      if (measured) return measured
    } catch {
      // A kind of sound afconvert does not read (Ogg): its length, where the file says it.
    } finally {
      fs.rmSync(work, { recursive: true, force: true })
    }
  }
  return seconds(movieSeconds(kept))
}

/** The length and wave of a WAV of 16-bit samples, one channel, at `rate` a second. */
export function measure(wav: Buffer, rate: number): FileFacts | null {
  let p = 12
  while (p + 8 <= wav.length) {
    const id = wav.toString('ascii', p, p + 4)
    const size = wav.readUInt32LE(p + 4)
    if (id === 'data') {
      const count = Math.floor(Math.min(size, wav.length - p - 8) / 2)
      if (!count) return null
      const peaks = Array.from({ length: PEAKS }, (_, i) => {
        let most = 0
        const end = Math.floor(((i + 1) * count) / PEAKS)
        for (let j = Math.floor((i * count) / PEAKS); j < end; j++) most = Math.max(most, Math.abs(wav.readInt16LE(p + 8 + j * 2)))
        return most
      })
      const top = Math.max(...peaks) || 1
      return { seconds: Math.round((count / rate) * 10) / 10, peaks: peaks.map((v) => Math.round((v / top) * 100) / 100) }
    }
    p += 8 + size + (size % 2)
  }
  return null
}

/**
 * How long an MP4, MOV or M4A file lasts, as its own header says (the `mvhd` box inside `moov`):
 * read from the file without playing it, on any computer. Null for a file that has none.
 */
export function movieSeconds(file: string): number | null {
  const fd = fs.openSync(file, 'r')
  try {
    const size = fs.fstatSync(fd).size
    const head = Buffer.alloc(16)
    /** The boxes from `from` to `to`, by name, each with where its contents start and end. */
    const find = (from: number, to: number, name: string): { start: number; end: number } | null => {
      let p = from
      while (p + 8 <= to) {
        fs.readSync(fd, head, 0, 16, p)
        let length = head.readUInt32BE(0)
        let start = p + 8
        if (length === 1) {
          length = Number(head.readBigUInt64BE(8))
          start = p + 16
        } else if (length === 0) length = to - p
        if (length < 8) return null
        if (head.toString('ascii', 4, 8) === name) return { start, end: Math.min(to, p + length) }
        p += length
      }
      return null
    }
    const moov = find(0, size, 'moov')
    const mvhd = moov && find(moov.start, moov.end, 'mvhd')
    if (!mvhd) return null
    const box = Buffer.alloc(32)
    fs.readSync(fd, box, 0, 32, mvhd.start)
    const v1 = box[0] === 1
    const scale = box.readUInt32BE(v1 ? 20 : 12)
    const duration = v1 ? Number(box.readBigUInt64BE(24)) : box.readUInt32BE(16)
    return scale ? duration / scale : null
  } catch {
    return null
  } finally {
    fs.closeSync(fd)
  }
}
