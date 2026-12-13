// The accounts of the superpowers whose service OpenKumi speaks to itself: those activated with a
// password the owner makes for them (an Apple app-specific password), and those signed in to with a
// Google Account, whose "password" here is what Google gave to stay signed in (google/account.ts).
// Each bot keeps its own, in its private folder, where the bot cannot read it, and the secret is
// encrypted with the vault's key (vault.ts): a copy of the folder alone does not give it away. No
// tool ever hands it to a bot.
import { randomUUID } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import type { MailServersAt } from '@openkumi/shared'
import { privateDir } from './config.ts'
import * as vault from './vault.ts'

interface Kept {
  account: string
  /** One sign-in, unchanged by a token renewal or a move of the bot. */
  connectionId?: string
  password: vault.Sealed
  /** Whether the superpower was active when this was kept: one kept while it was being activated is thrown away if that is given up. */
  active?: boolean
  /** Mails sent without asking, on which day (for the daily limit). */
  sent?: { day: string; count: number }
  /** A mailbox at any provider: where it is and how it is known there (see Where). */
  where?: Where
}

/**
 * Where a mailbox is, for an account that can be at any provider: its two servers, the name they
 * know it by, and who runs it. It is kept as it is, but the
 * password is sealed to it: with a server or a user name changed in the file, the password cannot
 * be read, so it never goes to a server its owner did not see.
 */
export interface Where {
  servers: MailServersAt
  user: string
  /** Who runs the mailbox, as the owner reads it: a provider's name, or the address's domain. */
  provider: string
  /** The provider of OpenKumi's list it is at (mail/providers.json), by its id, or '' for any other. */
  listed: string
  /** Where the servers were learned (MailFound.source). */
  source: string
}

const fileOf = (botId: string, id: string) => path.join(privateDir(botId), 'superpowers', `${id}.account.json`)
/** What the password is sealed as: one bot's, for one superpower, so it cannot be put in another's place. */
const about = (botId: string, id: string, where?: Where) =>
  `superpower account:${botId}:${id}` + (where ? `:${JSON.stringify([where.servers.imap.host, where.servers.imap.port, where.servers.imap.secure, where.servers.smtp.host, where.servers.smtp.port, where.servers.smtp.secure, where.user])}` : '')

function load(botId: string, id: string): Kept | null {
  try {
    const kept = JSON.parse(fs.readFileSync(fileOf(botId, id), 'utf8'))
    return typeof kept?.account === 'string' && kept.password ? kept : null
  } catch {
    return null
  }
}

function write(botId: string, id: string, kept: Kept) {
  const file = fileOf(botId, id)
  fs.mkdirSync(path.dirname(file), { recursive: true })
  fs.writeFileSync(file, JSON.stringify(kept, null, 2), { mode: 0o600 })
  fs.chmodSync(file, 0o600)
}

/** Keeps the account and password a bot uses for a superpower, in place of any it had. */
export function keep(botId: string, id: string, account: string, password: string, active: boolean, where?: Where) {
  write(botId, id, { account, connectionId: randomUUID(), password: vault.seal(password, about(botId, id, where)), active, sent: load(botId, id)?.sent, ...(where ? { where } : {}) })
}

/** Keeps a new secret for the account a bot has (a sign-in that was renewed), everything else about it staying as it is. */
export function resecret(botId: string, id: string, password: string) {
  const kept = load(botId, id)
  if (kept) write(botId, id, { ...kept, password: vault.seal(password, about(botId, id, kept.where)) })
}

/** The superpower became active with the account that was kept for it. */
export function activated(botId: string, id: string) {
  const kept = load(botId, id)
  if (kept && !kept.active) write(botId, id, { ...kept, active: true })
}

/** The account a bot uses for a superpower, without its password, or null when it has none. */
export const accountOf = (botId: string, id: string): string | null => load(botId, id)?.account ?? null

export function connectionId(botId: string, id: string) {
  const kept = load(botId, id)
  return kept ? kept.connectionId ?? 'original' : undefined
}

/** Whether one was kept while the superpower was being activated, and so goes if that is given up. */
export const pending = (botId: string, id: string) => load(botId, id)?.active === false

/** The account and its password, for OpenKumi to sign in with. Throws when there is none, or it cannot be read. */
export function credentials(botId: string, id: string): { account: string; password: string; where?: Where } {
  const kept = load(botId, id)
  if (!kept) throw new Error('There is no account for this superpower. The user activates it again, under Superpowers in your settings.')
  return { account: kept.account, password: vault.open(kept.password, about(botId, id, kept.where)), ...(kept.where ? { where: kept.where } : {}) }
}

/** Where a bot's mailbox is, for an account that can be at any provider, without opening its password. */
export const whereOf = (botId: string, id: string): Where | null => load(botId, id)?.where ?? null

/** Forgets a bot's account for a superpower. */
export function forget(botId: string, id: string) {
  fs.rmSync(fileOf(botId, id), { force: true })
}

const today = () => new Date().toLocaleDateString('en-CA')

/** How many mails the bot sent today without asking. */
export const sentToday = (botId: string, id: string) => {
  const sent = load(botId, id)?.sent
  return sent?.day === today() ? sent.count : 0
}

/**
 * Takes one of today's places for a mail sent without asking, when one is left under `limit`.
 * Done at once, with nothing in between, so mails sent together cannot all take the last place.
 */
export function takeSend(botId: string, id: string, limit: number): string | false {
  const kept = load(botId, id)
  const count = sentToday(botId, id)
  if (!kept || count >= limit) return false
  const day = today()
  write(botId, id, { ...kept, sent: { day, count: count + 1 } })
  return day
}

/** A mail that took a place on `day` did not go after all: the place is given back, if that day is still today. */
export function giveBackSend(botId: string, id: string, day: string) {
  const kept = load(botId, id)
  const count = sentToday(botId, id)
  if (kept && day === today() && count > 0) write(botId, id, { ...kept, sent: { day, count: count - 1 } })
}

/**
 * A bot's accounts, sealed again for the id the bot is moving to (move.ts), as its vault is: each
 * password is sealed to the bot's id. Read before the folder moves, so that one that cannot be
 * opened stops the move first. `write` puts them in the folder once it is under the new id, and
 * `undo` puts back what was there.
 */
export function resealed(from: string, to: string): { write: () => void; undo: () => void } {
  const dir = path.join(privateDir(from), 'superpowers')
  const ids = fs.existsSync(dir) ? fs.readdirSync(dir).filter((name) => name.endsWith('.account.json')).map((name) => name.slice(0, -'.account.json'.length)) : []
  const before = ids.flatMap((id) => {
    const kept = load(from, id)
    return kept ? [{ id, kept }] : []
  })
  const after = before.map(({ id, kept }) => {
    let password: string
    try {
      password = vault.open(kept.password, about(from, id, kept.where))
    } catch (e) {
      throw new Error(`The bot’s superpower accounts are sealed to its id, and each has to be opened to seal it to the new one. The one for ${id} could not be: ${(e as Error).message} Or deactivate that superpower first.`)
    }
    return { id, kept: { ...kept, password: vault.seal(password, about(to, id, kept.where)) } }
  })
  return {
    write: () => {
      for (const { id, kept } of after) write(to, id, kept)
    },
    undo: () => {
      for (const { id, kept } of before) write(to, id, kept)
    },
  }
}
