// Only the authenticated app commits records. The model describes controls and can
// suggest values. Neither a model nor a frame selects a database, path or SQL statement.
import { randomUUID } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import type { ArtifactRecord, ArtifactRecords, RecordChange, RecordCollection, RecordValues } from '@openkumi/shared'
import { HOME } from './config.ts'
import { open, seal } from './vault.ts'

const key = (name: string) => {
  if (typeof name !== 'string' || !/^[a-zA-Z][a-zA-Z0-9_]{0,47}$/.test(name) || name in Object.prototype)
    throw new Error('Use a short identifier beginning with a letter.')
  return name
}
const label = (text: string) => {
  if (typeof text !== 'string' || !text.trim() || text.length > 64 || /[\p{Cc}\p{Cf}]/u.test(text)) throw new Error('Use a short, visible label.')
  return text.trim()
}
const distinct = (names: string[]) => new Set(names).size === names.length

// Labels are presentation. Existing keys, types and choices must keep working
// for all saved rows, including those in history and backups.
export function schema(input: RecordCollection[], previous: RecordCollection[] = []) {
  if (!Array.isArray(input) || input.length > 10) throw new Error('Use up to ten collections.')
  const collections = input.map(({ name, label: title, fields }) => {
    if (!Array.isArray(fields) || !fields.length || fields.length > 16) throw new Error('Choose 1–16 fields.')
    const controls: RecordCollection['fields'] = fields.map(f => {
      if (!['text', 'number', 'date', 'choice', 'boolean'].includes(f.type)) throw new Error('Choose a supported field type.')
      const field = { name: key(f.name), label: label(f.label), type: f.type, optional: f.optional === true }
      if (f.type !== 'choice') return field
      if (!Array.isArray(f.options) || !f.options.length || f.options.length > 24) throw new Error('Provide 1–24 choices.')
      const options = f.options.map(label)
      if (!distinct(options)) throw new Error('Use distinct choices.')
      return { ...field, options }
    })
    if (!distinct(controls.map(f => f.name)) || !distinct(controls.map(f => f.label))) throw new Error('Use distinct field names and labels.')
    return { name: key(name), label: label(title), fields: controls }
  })
  if (!distinct(collections.map(c => c.name)) || !distinct(collections.map(c => c.label))) throw new Error('Use distinct collection names and labels.')
  for (const old of previous) {
    const next = collections.find(c => c.name === old.name)
    if (!next || next.fields.some(n => !n.optional && !old.fields.some(f => f.name === n.name)))
      throw new Error('Keep existing collections. New fields on existing collections must be optional.')
    for (const f of old.fields) {
      const field = next.fields.find(n => n.name === f.name)
      if (!field || field.type !== f.type || field.optional !== f.optional ||
          f.options?.some((choice, i) => field.options?.[i] !== choice))
        throw new Error('Keep field names, types and optional settings. Append new choices after existing ones.')
    }
  }
  return collections
}

export function valuesFor(collection: RecordCollection, input: RecordValues, partial = false): RecordValues {
  if (!input || typeof input !== 'object' || Array.isArray(input) ||
      Object.keys(input).some(k => !collection.fields.some(f => f.name === k))) throw new Error('Check the record fields.')
  const values: RecordValues = {}
  for (const f of collection.fields) {
    const v = input[f.name]
    if ((v === undefined || v === '') && (partial || f.optional)) continue
    const valid = f.type === 'boolean' ? typeof v === 'boolean'
      : f.type === 'number' ? typeof v === 'number' && Number.isFinite(v) && Math.abs(v) <= Number.MAX_SAFE_INTEGER
      : typeof v === 'string' && v.trim() && v.length <= 2048 &&
        (f.type === 'date' ? /^\d{4}-\d{2}-\d{2}$/.test(v) && Number.isFinite(Date.parse(v)) && new Date(v).toISOString().slice(0, 10) === v
          : f.type === 'choice' ? f.options?.includes(v) : true)
    if (!valid) throw new Error('Check “' + f.label + '”.')
    values[f.name] = v
  }
  if (!partial && !Object.keys(values).length) throw new Error('Fill in at least one field.')
  if (Buffer.byteLength(JSON.stringify(values)) > 8192) throw new Error('Shorten this entry to 8 KB.')
  return values
}

function directory(id: string) {
  if (!/^[\da-f]{8}(-[\da-f]{4}){3}-[\da-f]{12}$/.test(id)) throw new Error('Invalid artifact ID.')
  return path.join(HOME, 'artifacts', id)
}
const file = (id: string) => path.join(directory(id), 'data.sqlite')
export const hasStorage = (id: string) => fs.existsSync(file(id))
export const erase = (id: string) => fs.rmSync(directory(id), { force: true, recursive: true })

// Values, including old versions and deleted rows, are sealed with the person's
// vault key and bound to this artifact. Only internal IDs and version numbers are in the clear.
function withRecords<T>(id: string, write: boolean, run: (db: DatabaseSync) => T, filename = file(id)): T {
  if (write) fs.mkdirSync(directory(id), { recursive: true, mode: 0o700 })
  const db = new DatabaseSync(filename, { readOnly: !write })
  try {
    if (write) db.exec(`
      PRAGMA secure_delete = ON;
      CREATE TABLE IF NOT EXISTS records (id TEXT PRIMARY KEY, body TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS changes (version INTEGER PRIMARY KEY AUTOINCREMENT, body TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS accepted (proposal TEXT PRIMARY KEY);
    `)
    return run(db)
  } finally { db.close() }
}

function version(db: DatabaseSync) {
  return Number(db.prepare('SELECT coalesce(max(version),0) AS v FROM changes').get()!.v)
}

function backups(id: string) {
  return fs.readdirSync(directory(id)).filter(n => /^\d{4}-\d\d-\d\d\.sqlite$/.test(n)).sort().reverse()
}

function rows(id: string, db: DatabaseSync): ArtifactRecord[] {
  return db.prepare('SELECT id,body FROM records ORDER BY rowid DESC').all().map(row =>
    JSON.parse(open(JSON.parse(String(row.body)), id + '/record/' + row.id)))
}

// Recovery is a read. Only an individual entry, reviewed in the app, can be saved back.
export function readBackup(id: string, date: string) {
  const name = date + '.sqlite'
  if (!hasStorage(id) || !backups(id).includes(name)) throw new Error('Backup unavailable.')
  return withRecords(id, false, db => rows(id, db), path.join(directory(id), name))
}

export function read(id: string): ArtifactRecords {
  if (!hasStorage(id)) return { version: 0, rows: [], changes: [], backups: [] }
  return withRecords(id, false, db => ({
    version: version(db),
    rows: rows(id, db),
    backups: backups(id).map(n => n.slice(0, 10)),
    changes: db.prepare('SELECT body FROM changes ORDER BY version DESC').all().map(row =>
      JSON.parse(open(JSON.parse(String(row.body)), id + '/change'))),
  }))
}

interface Edit {
  version: number
  collection: string
  id?: string
  values?: RecordValues
  proposal?: string
  action: 'insert' | 'update' | 'delete' | 'restore'
}

export function commit(id: string, collections: RecordCollection[], edit: Edit) {
  const collection = collections.find(c => c.name === edit.collection)
  if (!collection || !['insert', 'update', 'delete', 'restore'].includes(edit.action)) throw new Error('Unknown collection or action.')
  const inserting = edit.action === 'insert'
  if (inserting ? edit.id !== undefined : typeof edit.id !== 'string') throw new Error('Check the entry ID.')
  if (edit.proposal !== undefined && (!inserting || typeof edit.proposal !== 'string' || !/^[a-f0-9-]{36}$/.test(edit.proposal)))
    throw new Error('Invalid draft.')
  const recordId = inserting ? randomUUID() : edit.id!
  const tag = id + '/record/' + recordId
  const after = edit.action === 'delete' ? undefined : { id: recordId, collection: collection.name, values: valuesFor(collection, edit.values!) }
  if (!hasStorage(id) && (!inserting || edit.version !== 0)) throw new Error('Reopen the artifact and try again.')
  // Keep the original ID across restores, even if the entry was deleted. Verify
  // its source before a new daily backup can rotate the selected snapshot out.
  if (edit.action === 'restore') {
    const state = read(id)
    const matches = (r?: ArtifactRecord) => r?.id === recordId && r.collection === collection.name
    if (!state.changes.some(c => matches(c.before)) && !state.backups.some(date => readBackup(id, date).some(matches)))
      throw new Error('This previous entry is no longer available.')
  }
  return withRecords(id, true, db => {
    if (version(db) !== edit.version) throw new Error('Records changed on another device. Reopen this entry and try again.')
    // One encrypted backup before the first change of each day, plus recent
    // individual changes in the live file. Never copy a live SQLite journal.
    const today = new Date().toISOString().slice(0, 10)
    const folder = directory(id)
    const backup = path.join(folder, today + '.sqlite')
    if (version(db) && !fs.existsSync(backup)) {
      const temp = backup + '.tmp'
      fs.rmSync(temp, { force: true })
      db.prepare('VACUUM INTO ?').run(temp)
      fs.renameSync(temp, backup)
      for (const name of backups(id).slice(3))
        fs.unlinkSync(path.join(folder, name))
    }
    db.exec('BEGIN IMMEDIATE')
    try {
      if (version(db) !== edit.version) throw new Error('Records changed on another device. Reopen this entry and try again.')
      if (edit.proposal) {
        const used = db.prepare('INSERT OR IGNORE INTO accepted VALUES (?)').run(edit.proposal)
        if (!used.changes) throw new Error('This draft has already been saved.')
      }
      let before: ArtifactRecord | undefined
      if (!inserting) {
        const row = db.prepare('SELECT body FROM records WHERE id=?').get(recordId)
        if (row) {
          before = JSON.parse(open(JSON.parse(String(row.body)), tag))
          if (before?.collection !== collection.name) throw new Error('Wrong collection.')
        } else if (edit.action !== 'restore') throw new Error('This entry no longer exists.')
      }
      if (after) db.prepare('INSERT INTO records VALUES (?,?) ON CONFLICT(id) DO UPDATE SET body=excluded.body')
        .run(recordId, JSON.stringify(seal(JSON.stringify(after), tag)))
      else db.prepare('DELETE FROM records WHERE id=?').run(recordId)
      const size = db.prepare('SELECT count(*) AS n, sum(length(body)) AS bytes FROM records').get()!
      if (Number(size.n) > 2000 || Number(size.bytes) > 2_000_000) throw new Error('This artifact is full. Export or remove some entries.')
      const change: RecordChange = { at: Date.now(), before, after }
      db.prepare('INSERT INTO changes(body) VALUES (?)').run(JSON.stringify(seal(JSON.stringify(change), id + '/change')))
      db.exec('DELETE FROM changes WHERE version <= (SELECT max(version)-50 FROM changes); COMMIT')
    } catch (error) {
      db.exec('ROLLBACK')
      throw error
    }
    return { version: version(db) }
  })
}

export function exportRows(id: string, collection: RecordCollection, format: string) {
  const values = read(id).rows.filter(r => r.collection === collection.name).map(r => r.values)
  if (format === 'json') return JSON.stringify(values, null, 2)
  if (format !== 'csv') throw new Error('Choose CSV or JSON.')
  const names = collection.fields.map(f => f.name)
  // Quote delimiters and keep untrusted strings from becoming spreadsheet formulas.
  const cell = (v: string | number | boolean = '') => {
    const prefix = typeof v === 'string' && /^\s*[=+@-]/.test(v) ? "'" : ''
    return '"' + prefix + String(v).replaceAll('"', '""') + '"'
  }
  return [names.join(','), ...values.map(row => names.map(k => cell(row[k])).join(','))].join('\r\n')
}
