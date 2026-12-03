// What becomes of the channels (channels.ts) when someone is renamed or taken off this computer
// (people.ts). Kept apart from channels.ts so the commands that change people load nothing more
// than they need. Each change is made as one, under each channel's write lock.
import fs from 'node:fs'
import path from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { CHANNELS } from './config.ts'

const ID = /^[a-z0-9][a-z0-9-]{0,39}$/

function each(fn: (db: DatabaseSync) => void) {
  let names: string[] = []
  try {
    names = fs.readdirSync(CHANNELS).filter((name) => ID.test(name) && fs.existsSync(path.join(CHANNELS, name, 'channel.db')))
  } catch {
    return
  }
  for (const name of names) {
    const db = new DatabaseSync(path.join(CHANNELS, name, 'channel.db'))
    try {
      db.exec('PRAGMA busy_timeout = 5000')
      db.exec('BEGIN IMMEDIATE')
      try {
        fn(db)
        db.exec('COMMIT')
      } catch (e) {
        db.exec('ROLLBACK')
        throw e
      }
    } finally {
      db.close()
    }
  }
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
  const rename = (who: any) => {
    if (!who || typeof who !== 'object') return who
    if (who.kind === 'person' && who.person === from) return { ...who, person: to }
    if (who.kind === 'bot' && who.owner === from) return { ...who, owner: to }
    return who
  }
  each((db) => {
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
      const mentions = (parse(r.mentions) ?? []).map(rename)
      update.run(JSON.stringify(rename(parse(r.author))), JSON.stringify(mentions), asked ? JSON.stringify(asked.by === from ? { ...asked, by: to } : asked) : null, r.id)
    }
  })
}

/** Someone was taken off this computer: they leave every channel, with their bots. What they posted stays. */
export function personGone(name: string) {
  const now = Date.now()
  each((db) => {
    db.prepare("UPDATE people SET state = 'left', at = ? WHERE person = ? AND state IN ('invited', 'joined')").run(now, name)
    db.prepare('UPDATE bots SET removed_at = ? WHERE owner = ? AND removed_at IS NULL').run(now, name)
  })
}
