// Where the phone keeps what was written on it and its computer does not have yet (see
// packages/client/src/unsent.ts), and its own copies of the photos and files picked to go with it.
// A database of its own: the copy of what the computer sent (shelf.ts) is thrown away and fetched
// again when it is of no use, and nothing here can be. And it is read at once, before the first
// chat is drawn, so nothing is ever typed over what is about to appear. If it cannot be opened,
// what is written lasts as long as the app runs.
import { Directory, File, Paths } from 'expo-file-system'
import * as SQLite from 'expo-sqlite'
import { type Copies, keepFiles } from '@openkumi/client/drafts'
import { type Shelf, keepUnsent } from '@openkumi/client/unsent'

let opened: SQLite.SQLiteDatabase | null = null
/** The database of what is unsent, for anything more that is kept there: each thing in a table of its own. */
export function openUnsent(): SQLite.SQLiteDatabase {
  if (opened) return opened
  const db = SQLite.openDatabaseSync('openkumi-unsent.db')
  db.execSync('PRAGMA journal_mode = WAL; CREATE TABLE IF NOT EXISTS unsent (environment TEXT NOT NULL, key TEXT NOT NULL, value TEXT NOT NULL, PRIMARY KEY (environment, key)) WITHOUT ROWID;')
  return (opened = db)
}

const shelf: Shelf = {
  all: (environment) => openUnsent().getAllSync<{ key: string; value: string }>('SELECT key, value FROM unsent WHERE environment = ?', environment).map(({ key, value }) => [key, value]),
  set(environment, key, value) {
    if (value === null) openUnsent().runSync('DELETE FROM unsent WHERE environment = ? AND key = ?', environment, key)
    else openUnsent().runSync('INSERT OR REPLACE INTO unsent (environment, key, value) VALUES (?, ?, ?)', environment, key, value)
  },
  clear: (environment) => void openUnsent().runSync('DELETE FROM unsent WHERE environment = ?', environment),
  environments: () => openUnsent().getAllSync<{ environment: string }>('SELECT DISTINCT environment FROM unsent').map((row) => row.environment),
}

// ---- the files

// What a picker hands over lies in the app's caches, which iOS empties when it needs the room. Only
// the names are kept with what is unsent: the app's own folder is somewhere else after an update.
const folder = () => new Directory(Paths.document, 'unsent')

/** Copies a file into the folder under this name. Throws when it cannot. */
export function keepFile(uri: string, name: string) {
  folder().create({ intermediates: true, idempotent: true })
  new File(uri).copySync(new File(folder(), name))
}
/** Where a file kept under this name is now, or null when it is not there. */
export function keptFile(name: string): string | null {
  const file = new File(folder(), name)
  return file.exists ? file.uri : null
}
export function removeKept(name: string) {
  const file = new File(folder(), name)
  if (file.exists) file.delete()
}
/** Removes every file kept, with the phone unpaired. */
export function removeAllKept() {
  if (folder().exists) folder().delete()
}

const files: Copies = { keep: keepFile, uri: keptFile, remove: removeKept }

/** Called once, as the app starts. */
export function startUnsent() {
  keepUnsent(shelf)
  keepFiles(files)
}
