// What becomes of the channels (channels.ts) when someone is renamed or taken off this computer
// (people.ts). Kept apart from channels.ts so the commands that change people load nothing more
// than they need. Each change is made as one, under each channel's write lock.
import fs from 'node:fs'
import path from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { CHANNELS } from './config.ts'

const ID = /^[a-z0-9][a-z0-9-]{0,39}$/
/** The format of a channel's database this version keeps (channels.ts). */
const FORMAT = 1

function channels(): string[] {
  try {
    return fs.readdirSync(CHANNELS).filter((name) => ID.test(name) && fs.existsSync(path.join(CHANNELS, name, 'channel.db')))
  } catch {
    return []
  }
}

/** Runs `fn` on every channel, each as one change. Returns the channels it was run on; one that fails stops it there, and says which. */
function each(fn: (db: DatabaseSync) => void, names = channels(), done: string[] = []): string[] {
  for (const name of names) {
    const db = new DatabaseSync(path.join(CHANNELS, name, 'channel.db'))
    try {
      db.exec('PRAGMA busy_timeout = 5000')
      // One kept by a newer version is not written to: it would be misread.
      if (db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'about'").get() && Number((db.prepare("SELECT value FROM about WHERE key = 'format'").get() as { value: string } | undefined)?.value ?? 0) > FORMAT) {
        throw new Error('it was written by a newer version of OpenKumi')
      }
      db.exec('BEGIN IMMEDIATE')
      try {
        fn(db)
        db.exec('COMMIT')
        done.push(name)
      } catch (e) {
        db.exec('ROLLBACK')
        throw e
      }
    } catch (e) {
      throw new Error(`The channel #${name} could not be changed: ${(e as Error).message}`)
    } finally {
      db.close()
    }
  }
  return done
}

/** A channel in which someone of that name was once, under whose name a person cannot be renamed: they would be taken for each other. */
export function knownIn(name: string): string | null {
  for (const id of channels()) {
    const db = new DatabaseSync(path.join(CHANNELS, id, 'channel.db'), { readOnly: true })
    try {
      if (db.prepare('SELECT 1 FROM people WHERE person = ? UNION SELECT 1 FROM bots WHERE owner = ?').get(name, name)) return id
    } catch {
      // Not readable now: renaming finds out.
    } finally {
      db.close()
    }
  }
  return null
}

const parse = (text: string | null): any => {
  try {
    return text ? JSON.parse(text) : null
  } catch {
    return null
  }
}

/** Someone was renamed: they keep their place, their posts and their bots in every channel. */
export function renamedPerson(from: string, to: string) {
  const rename = (who: any, from: string, to: string) => {
    if (!who || typeof who !== 'object') return who
    if (who.kind === 'person' && who.person === from) return { ...who, person: to }
    if (who.kind === 'bot' && who.owner === from) return { ...who, owner: to }
    return who
  }
  const swap = (from: string, to: string) => (db: DatabaseSync) => {
    db.prepare('UPDATE people SET person = ? WHERE person = ?').run(to, from)
    db.prepare('UPDATE people SET invited_by = ? WHERE invited_by = ?').run(to, from)
    db.prepare('UPDATE bots SET owner = ? WHERE owner = ?').run(to, from)
    db.prepare('UPDATE reads SET person = ? WHERE person = ?').run(to, from)
    for (const key of ['created_by', 'archived_by']) db.prepare('UPDATE about SET value = ? WHERE key = ? AND value = ?').run(to, key, from)
    const like = `%${JSON.stringify(from)}%`
    const rows = db.prepare('SELECT id, author, mentions, asked FROM messages WHERE author LIKE ? OR mentions LIKE ? OR asked LIKE ?').all(like, like, like) as any[]
    const update = db.prepare('UPDATE messages SET author = ?, mentions = ?, asked = ? WHERE id = ?')
    for (const r of rows) {
      const asked = parse(r.asked)
      const mentions = (parse(r.mentions) ?? []).map((m: unknown) => rename(m, from, to))
      update.run(JSON.stringify(rename(parse(r.author), from, to)), JSON.stringify(mentions), asked ? JSON.stringify(asked.by === from ? { ...asked, by: to } : asked) : null, r.id)
    }
  }
  // All of them, or none: the ones done are put back when one cannot be.
  const done: string[] = []
  try {
    each(swap(from, to), channels(), done)
  } catch (e) {
    // Each is put back on its own, so one that cannot be does not keep the others under the new name. What could not be is said; the first error is the one passed on.
    for (const name of done) {
      try {
        each(swap(to, from), [name])
      } catch (undo) {
        console.error(`Renaming ${from} to ${to} stopped part-way, and could not be undone in #${name}: ${(undo as Error).message}`)
      }
    }
    throw e
  }
}

/** Someone was taken off this computer: they leave every channel, with their bots. What they posted stays. */
export function personGone(name: string) {
  const now = Date.now()
  each((db) => {
    db.prepare("UPDATE people SET state = 'left', at = ? WHERE person = ? AND state IN ('invited', 'joined')").run(now, name)
    db.prepare('UPDATE bots SET removed_at = ? WHERE owner = ? AND removed_at IS NULL').run(now, name)
  })
}
