// What a phone's share sheet sends: one message with its files, in one go (POST /api/parcel). The
// sheet is a program of its own that iOS ends as soon as it is closed, and a large video may still
// be on its way by then. So it hands the whole of it to iOS, which sends it on its own time and can
// do no more than that: ask nothing first, and nothing after. What is in it is taken in like
// anything a phone kept (outbox.ts), with the name the phone gave it, so it is here once.
//
// iOS may try again later, on another network, where something else answers at the computer's home
// address. So a parcel does not carry the phone's key, as every other request does. It is sealed
// with one made from the key's hash, which only this server and that phone know (clients.ts): to
// anyone else it says nothing, and nobody else can make one, nor the receipt the phone waits for
// before it lets go of what it sent.
//
// Sealed, it is pieces of 1 MB, each with AES-256-GCM: its number in the nonce, and whether it is
// the last, so that none can be left out, moved or cut off. Opened, it is the length of a header
// (four bytes), the header (JSON), and the files one after the other. The phone's side is
// apps/mobile/modules/share/extension/Parcel.swift: change both.
import crypto from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import type { Readable } from 'node:stream'
import type { ChannelFile, OutboxResult, Parcel, ParcelResult } from '@openkumi/shared'
import { MAX_FILE, MAX_FILES, stage, unstage } from './attachments.ts'
import { findBot } from './bots.ts'
import * as channels from './channels.ts'
import { parcelSecret } from './clients.ts'
import * as db from './db.ts'
import { takeIn } from './outbox.ts'

export const PIECE = 1_000_000
const TAG = 16
const MAX_HEADER = 1_000_000

/** It was not sealed by a phone this server knows, or came to harm on the way. */
export class NotOurs extends Error {}

/** The pieces of a sealed parcel, opened one at a time as they arrive. */
async function* pieces(body: Readable, key: Buffer): AsyncGenerator<Buffer> {
  let number = 0
  const open = (sealed: Buffer, last: boolean) => {
    const nonce = Buffer.alloc(12)
    nonce.writeUInt8(last ? 1 : 0, 0)
    nonce.writeUInt32BE(number++, 8)
    const cut = sealed.length - TAG
    if (cut < 0) throw new NotOurs()
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, nonce, { authTagLength: TAG })
    decipher.setAuthTag(sealed.subarray(cut))
    try {
      return Buffer.concat([decipher.update(sealed.subarray(0, cut)), decipher.final()])
    } catch {
      throw new NotOurs()
    }
  }
  let held: Buffer[] = []
  let size = 0
  for await (const chunk of body.iterator({ destroyOnReturn: false }) as AsyncIterable<Buffer>) {
    held.push(chunk)
    size += chunk.length
    // Only once more has come is a full piece known not to be the last.
    if (size <= PIECE + TAG) continue
    let all = Buffer.concat(held)
    while (all.length > PIECE + TAG) {
      yield open(all.subarray(0, PIECE + TAG), false)
      all = all.subarray(PIECE + TAG)
    }
    held = [all]
    size = all.length
  }
  yield open(Buffer.concat(held), true)
}

/** Reads so many bytes at a time of what is in the pieces. */
function reader(from: AsyncGenerator<Buffer>) {
  let held: Buffer = Buffer.alloc(0)
  const more = async () => {
    const { value, done } = await from.next()
    held = done ? Buffer.alloc(0) : value
    return !done
  }
  return {
    async take(size: number): Promise<Buffer> {
      const out = Buffer.alloc(size)
      let at = 0
      while (at < size) {
        if (!held.length && !(await more())) throw new Error('The share is not all here.')
        const part = held.subarray(0, size - at)
        part.copy(out, at)
        at += part.length
        held = held.subarray(part.length)
      }
      return out
    },
    /** To the end, past anything left over: only then is it known that it is whole. */
    async end() {
      if (held.length) throw new Error('There is more in the share than it says.')
      while (await more()) if (held.length) throw new Error('There is more in the share than it says.')
    },
  }
}

const whole = (n: unknown): n is number => typeof n === 'number' && Number.isInteger(n) && n >= 0

function headerOf(text: string, id: string): Parcel {
  const given = JSON.parse(text) as Partial<Parcel>
  const files = given.files ?? []
  if (!given.to || !given.message || given.message.id !== id) throw new Error('The share does not say what it is.')
  if (!Array.isArray(files) || files.length > MAX_FILES || !files.every((f) => f && typeof f.name === 'string' && whole(f.size))) throw new Error(`At most ${MAX_FILES} files can go with one message.`)
  if (files.some((f) => f.size > MAX_FILE)) throw new Error(`A file can be at most ${MAX_FILE / 1_000_000} MB.`)
  return { to: given.to, message: given.message, files }
}

function isOpen(channelId: string): boolean {
  try {
    const { me, archivedAt } = channels.getChannel(channelId)
    return me === 'joined' && !archivedAt
  } catch {
    return false
  }
}

/** Takes in a parcel named `id` from the paired phone with this tag, and says what became of it. */
export async function receive(tag: string, id: string, body: Readable): Promise<ParcelResult> {
  const key = parcelSecret(tag, 'parcel', id)
  if (!key) throw new NotOurs()
  const opened = pieces(body, key)
  try {
    const { posted: _, ...result } = await unpack(id, reader(opened), () => !!parcelSecret(tag, 'parcel', id))
    return result.state === 'taken' ? { ...result, receipt: parcelSecret(tag, 'taken', id)?.toString('hex') } : result
  } finally {
    // What was not read is thrown away as it comes: cut off in the middle, the phone would not hear the answer.
    await opened.return(undefined)
    body.resume()
  }
}

async function unpack(id: string, read: ReturnType<typeof reader>, stillPaired: () => boolean): Promise<OutboxResult> {
  const length = (await read.take(4)).readUInt32BE(0)
  if (length > MAX_HEADER) throw new Error('The share says too much about itself.')
  const { to, message, files } = headerOf((await read.take(length)).toString('utf8'), id)
  // Here from before, when the phone did not hear that it was: its files are not taken a second time.
  if (db.hasArrived(id)) return { id, state: 'taken' }

  const bot = to.kind === 'bot' ? findBot(to.id) : undefined
  // With nowhere to put its files, the outbox says why the message cannot be taken either.
  const somewhere = bot || (to.kind === 'channel' && isOpen(to.id))
  const staged: string[] = []
  const shared: ChannelFile[] = []
  // What goes to a channel is there for everyone in it, so it is held here until all of it has come.
  const held = fs.mkdtempSync(path.join(os.tmpdir(), 'openkumi-parcel-'))
  const heldAt = (n: number) => path.join(held, String(n))
  let taken = false
  try {
    if (somewhere) {
      for (const [n, file] of files.entries()) {
        const data = await read.take(file.size)
        if (bot) staged.push(stage(bot.id, file.name, data).id)
        else fs.writeFileSync(heldAt(n), data)
      }
      await read.end()
      // It may have taken half an hour: the phone may be let in no more, or have brought the message itself.
      if (!stillPaired()) throw new NotOurs()
      if (db.hasArrived(id)) return { id, state: 'taken' }
      if (!bot) for (const [n, file] of files.entries()) shared.push(await channels.personAddFile(to.id, file.name, fs.readFileSync(heldAt(n))))
    }
    // Who shares from another app sees nothing of the conversation: what the bot asked there stays asked.
    const [result] = takeIn({ to, messages: [{ ...message, seen: { item: 0, flag: null }, attachments: staged, files: shared }] })
    taken = result.state === 'taken'
    return result
  } finally {
    fs.rmSync(held, { recursive: true, force: true })
    // The phone still has them, and sends them with the message when its time comes.
    if (!taken && bot) for (const file of staged) unstage(bot.id, file)
  }
}
