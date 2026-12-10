// Sound and video from a bot's workspace, played as it streams: an app's player cannot send the
// access code with what it fetches, so the app asks for an address of its own for one file (with
// the code, as any request), and the player fetches from that address, a part at a time as it
// plays and seeks. The address is the secret, as a turn's tool address is (tool-endpoint.ts): made
// for one file, it plays that file and nothing else, and stops working after a few hours.
import crypto from 'node:crypto'
import fs from 'node:fs'
import type http from 'node:http'
import { pipeline } from 'node:stream'
import { isMedia, typeOf } from './attachments.ts'
import * as ws from './workspace.ts'

/** How long an address plays its file. */
const FOR = 6 * 3_600_000
/**
 * Each address, with the file it was made for: where it really is, which file that is on the disk,
 * and its size and when it last changed (a file written in its place can be given the same number on
 * the disk, as Linux does once the first is deleted).
 */
const given = new Map<string, { abs: string; dev: number; ino: number; size: number; mtime: number; until: number }>()

/** An address that plays one of a bot's sound or video files, for a player that cannot send the access code. */
export function addressFor(botId: string, path: string): string {
  const { abs, rel } = ws.resolve(botId, path)
  return addressOf(abs, rel || path)
}

/** An address that plays a sound or video file the server has (`abs`), such as one a conversation keeps. `named` is what it is called in an error. */
export function addressOf(abs: string, named: string): string {
  let real: string
  let stat: fs.Stats
  try {
    real = fs.realpathSync(abs)
    stat = fs.statSync(real)
  } catch {
    throw new Error(`No file at ${named}`)
  }
  if (!stat.isFile() || !isMedia(typeOf(abs))) throw new Error('Only sound and video play from an address of their own.')
  const now = Date.now()
  for (const [key, g] of given) if (g.until < now) given.delete(key)
  const key = crypto.randomBytes(24).toString('base64url')
  given.set(key, { abs: real, dev: stat.dev, ino: stat.ino, size: stat.size, mtime: stat.mtimeMs, until: now + FOR })
  return `/api/media/${key}`
}

/**
 * Plays a file at its address: all of it, or the part the player asked for (a Range), as players
 * ask. Only the very file the address was made for, as it was then: one put in its place since, or
 * changed since, is not played (an app asks for a new address).
 */
export function play(req: http.IncomingMessage, res: http.ServerResponse, key: string) {
  const g = given.get(key)
  const gone = () => void res.writeHead(404, { 'Content-Type': 'text/plain' }).end('Not found')
  if (!g || g.until < Date.now()) return gone()
  let fd: number
  let size: number
  try {
    fd = fs.openSync(g.abs, 'r')
  } catch {
    return gone()
  }
  try {
    const stat = fs.fstatSync(fd)
    if (!stat.isFile() || stat.dev !== g.dev || stat.ino !== g.ino || stat.size !== g.size || stat.mtimeMs !== g.mtime) throw new Error('another file')
    size = stat.size
  } catch {
    fs.closeSync(fd)
    return gone()
  }
  const head = { 'Content-Type': typeOf(g.abs), 'Accept-Ranges': 'bytes', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' }
  const range = /^bytes=(\d*)-(\d*)$/.exec(String(req.headers.range ?? ''))
  let start = 0
  let end = size - 1
  if (range && (range[1] || range[2])) {
    // "bytes=500-" is from 500 on; "bytes=-500" is the last 500.
    start = range[1] ? Number(range[1]) : Math.max(0, size - Number(range[2]))
    end = range[1] && range[2] ? Math.min(Number(range[2]), size - 1) : size - 1
    if (start >= size || start > end) {
      fs.closeSync(fd)
      return void res.writeHead(416, { ...head, 'Content-Range': `bytes */${size}` }).end()
    }
    res.writeHead(206, { ...head, 'Content-Length': end - start + 1, 'Content-Range': `bytes ${start}-${end}/${size}` })
  } else res.writeHead(200, { ...head, 'Content-Length': size })
  if (req.method === 'HEAD' || !size) {
    fs.closeSync(fd)
    return void res.end()
  }
  // Players drop what they asked for all the time (a seek, the first look at a file): the file is let go then, and on any error.
  pipeline(fs.createReadStream('', { fd, start, end }), res, () => {})
}
