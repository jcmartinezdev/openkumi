// Small pictures of the photos and videos a conversation keeps, for the apps' galleries: a phone
// draws a tile from a few dozen kilobytes instead of a photo of several megabytes, and a video
// by a picture of it. Each is made once, the first time an app asks, by what the computer has for
// it (on a Mac: `sips` for photos, Quick Look for videos), and kept with the bot's private files.
// The conversation's copies never change, so neither does a preview. Where none can be made (on
// Linux and Windows for now), the apps show the photo itself, and a video by its name.
import { execFile } from 'node:child_process'
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { privateDir } from './config.ts'
import { inGallery, typeOf } from './attachments.ts'

/** The long side of a preview: a gallery's largest tile on a phone's screen, at its three pixels a point. */
const SIDE = 720
/** A photo lighter than this is shown as it is: a preview would save little, and could be larger than it. */
const SMALL = 300_000
/** How many are made at once: a phone asks for six tiles together, and a computer has other work. */
const AT_ONCE = 2
/** How long making one may take before it is given up. */
const TIMEOUT = 20_000

const previewsOf = (botId: string, threadId: string) => path.join(privateDir(botId), 'previews', threadId)

/** Whether this computer can make previews. */
export const canPreview = process.platform === 'darwin'

/** The preview of a file a conversation keeps (`kept`: where it is), made now if it has none yet. Null when it cannot be made. */
export async function previewOf(botId: string, threadId: string, id: string, kept: string): Promise<string | null> {
  const type = typeOf(kept)
  if (!canPreview || !inGallery(type)) return null
  // A phone's HEIC is not drawn by every app, so it always has one.
  if (/^image\/(png|jpeg|gif|webp)$/.test(type) && fs.statSync(kept).size < SMALL) return null
  const file = path.join(previewsOf(botId, threadId), `${id}.jpg`)
  if (fs.existsSync(file)) return file
  // Two apps asking at once for the same one wait for the same making.
  let making = pending.get(file)
  if (!making) {
    making = queued(() => make(kept, file, type.startsWith('video/'))).finally(() => pending.delete(file))
    pending.set(file, making)
  }
  return making
}

const pending = new Map<string, Promise<string | null>>()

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
async function make(kept: string, file: string, video: boolean): Promise<string | null> {
  fs.mkdirSync(path.dirname(file), { recursive: true })
  const work = fs.mkdtempSync(path.join(path.dirname(file), `.making-${crypto.randomBytes(4).toString('hex')}-`))
  try {
    let picture = kept
    if (video) {
      // Quick Look draws a frame of the video, as the Finder does, as a PNG named after it.
      await run('qlmanage', ['-t', '-s', String(SIDE), '-o', work, kept])
      const drawn = fs.readdirSync(work).find((name) => name.endsWith('.png'))
      if (!drawn) return null
      picture = path.join(work, drawn)
    }
    const out = path.join(work, 'preview.jpg')
    await run('sips', ['-s', 'format', 'jpeg', '-s', 'formatOptions', '75', '-Z', String(SIDE), picture, '--out', out])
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
