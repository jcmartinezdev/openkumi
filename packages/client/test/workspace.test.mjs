// A bot's workspace in words: what is in it, what changed when, and what a change did.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { byDay, childrenOf, findFiles, hintOf, isNumberColumn, isRecorded, kindInWords, kindOfFile, opensInItsApp, parseDiff, readTable, since, summarize, tagOf } from '../src/workspace.ts'

const entry = (path, dir = false, size = 10) => ({ path, dir, size, modified: 0 })
const entries = [
  entry('AGENTS.md'),
  entry('files', true),
  entry('files/inbox', true),
  entry('files/inbox/boarding-pass.pdf'),
  entry('files/budget.csv'),
  entry('memory', true),
  entry('memory/people.md'),
  entry('memory/trips.md'),
]

test('a workspace is summed up by its notes and working files, and each top folder says what it is', () => {
  const summary = summarize(entries)
  assert.deepEqual(summary, { notes: 2, working: 2, inbox: 1, files: 5, bytes: 50 })
  assert.equal(hintOf('AGENTS.md', summary), 'Its instructions')
  assert.equal(hintOf('memory', summary), '2 notes')
  assert.equal(hintOf('files', summary), '2 working files')
  assert.equal(hintOf('files/inbox', summary), '1 from you')
  assert.equal(hintOf('memory/people.md', summary), '')
})

test('a folder lists what is directly in it, folders first, each folder with the files in it', () => {
  assert.deepEqual(childrenOf(entries, '').map((c) => [c.entry.path, c.count]), [['files', 2], ['memory', 2], ['AGENTS.md', 0]])
  assert.deepEqual(childrenOf(entries, 'files').map((c) => [c.entry.path, c.count]), [['files/inbox', 1], ['files/budget.csv', 0]])
  assert.deepEqual(findFiles(entries, 'PEO').map((e) => e.path), ['memory/people.md'])
})

test('working files are the only part left out of the recorded changes', () => {
  assert.equal(isRecorded('AGENTS.md'), true)
  assert.equal(isRecorded('memory/people.md'), true)
  assert.equal(isRecorded('files/budget.csv'), false)
  assert.equal(isRecorded('files'), false)
})

test('changes are put under the day they were made, and times are told in words', () => {
  const now = new Date(2026, 10, 14, 15, 0).getTime()
  const at = (day, hour) => ({ id: `${day}-${hour}`, time: new Date(2026, 10, day, hour).getTime(), author: 'bot', message: 'Edit memory/people.md', files: [] })
  assert.deepEqual(
    byDay([at(14, 12), at(14, 9), at(13, 18), at(11, 8)], now).map((g) => [g.day, g.changes.length]),
    [['Today', 2], ['Yesterday', 1], ['Wed 11 Nov', 1]],
  )
  assert.equal(since(now - 30_000, now), 'just now')
  assert.equal(since(now - 5 * 60_000, now), '5 minutes ago')
  assert.equal(since(now - 2 * 3_600_000, now), '2 hours ago')
  assert.equal(since(new Date(2026, 10, 13, 23).getTime(), now), 'yesterday')
  assert.equal(since(new Date(2026, 9, 2).getTime(), now), 'on 2 Oct')
})

test('a change from git is read into its files and their lines', () => {
  const diff = [
    'diff --git a/memory/people.md b/memory/people.md',
    'index 1..2 100644',
    '--- a/memory/people.md',
    '+++ b/memory/people.md',
    '@@ -1,2 +1,3 @@',
    ' ## Ana',
    '-- Likes trains.',
    '+- Prefers an aisle seat.',
    'diff --git a/AGENTS.md b/AGENTS.md',
    'new file mode 100644',
    '@@ -0,0 +1 @@',
    '+# Juno',
  ].join('\n')
  assert.deepEqual(parseDiff(diff), [
    { file: 'memory/people.md', lines: [{ kind: 'same', text: '## Ana' }, { kind: 'del', text: '- Likes trains.' }, { kind: 'add', text: '- Prefers an aisle seat.' }] },
    { file: 'AGENTS.md', lines: [{ kind: 'add', text: '# Juno' }] },
  ])
})

test('each file is shown as what it is: PDFs, tables, sound and video have a view of their own, the rest a card', () => {
  const kinds = Object.fromEntries(['AGENTS.md', 'memory/a.md', 'files/a.PNG', 'files/a.csv', 'files/a.tsv', 'files/lease.PDF', 'files/note.m4a', 'files/a.mp3', 'files/tour.mov', 'files/a.webm', 'files/budget.xlsx', 'files/a.zip', 'files/a.json', 'files/Makefile'].map((p) => [p, kindOfFile(p)]))
  assert.deepEqual(kinds, {
    'AGENTS.md': 'instructions', 'memory/a.md': 'markdown', 'files/a.PNG': 'picture', 'files/a.csv': 'table', 'files/a.tsv': 'table', 'files/lease.PDF': 'pdf',
    'files/note.m4a': 'sound', 'files/a.mp3': 'sound', 'files/tour.mov': 'video', 'files/a.webm': 'video', 'files/budget.xlsx': 'other', 'files/a.zip': 'other', 'files/a.json': 'text', 'files/Makefile': 'text',
  })
  assert.deepEqual([kindInWords('files/budget.xlsx'), kindInWords('files/a.xyz'), kindInWords('files/README'), tagOf('files/budget.xlsx')], ['Excel spreadsheet', 'XYZ file', 'File', 'XLSX'])
})

test('only documents, pictures, sound and video are offered to open in their app, never what runs', () => {
  for (const path of ['files/a.pdf', 'files/b.XLSX', 'files/c.docx', 'files/d.mov', 'files/e.m4a', 'files/f.heic', 'files/g.csv']) assert.ok(opensInItsApp(path), path)
  for (const path of ['files/run.command', 'files/a.sh', 'files/page.html', 'files/a.app', 'files/a.docm', 'files/a.xls', 'files/a.pdf.command', 'files/a.svg', 'files/pdf']) assert.ok(!opensInItsApp(path), path)
})

test('a CSV or TSV file is read into rows, quoted cells and all', () => {
  const csv = '\uFEFFMonth,kWh,Note\r\nJanuary,412,"Cold, snap"\r\n\r\nFebruary,386,"Said ""hi""\nthen left"\nMarch,341\n'
  assert.deepEqual(readTable(csv, false), {
    header: ['Month', 'kWh', 'Note'],
    rows: [['January', '412', 'Cold, snap'], ['February', '386', 'Said "hi"\nthen left'], ['March', '341', '']],
    total: 3,
    columns: 3,
  })
  assert.deepEqual(readTable('a\tb\n1\t2', true), { header: ['a', 'b'], rows: [['1', '2']], total: 1, columns: 2 })
  const wide = readTable(`a\n${','.repeat(4999)}\nb`, false)
  assert.deepEqual([wide.columns, wide.header.length, wide.rows.map((r) => r.length)], [5000, 50, [50, 50]], 'one very wide row does not make every row that wide')
  const long = readTable(['n', ...Array.from({ length: 30 }, (_, i) => String(i))].join('\n'), false, 10)
  assert.deepEqual([long.rows.length, long.total, long.rows.at(-1)], [10, 30, ['9']])
  assert.equal(readTable(`a\n${'1\n'.repeat(20)}1,2,3`, false, 10).columns, 3, 'the columns are counted in every row, shown or not')
  assert.deepEqual(readTable('', false), { header: [], rows: [], total: 0, columns: 0 })
  assert.deepEqual(readTable('""\nfirst\n""\nlast', false), { header: [''], rows: [['first'], [''], ['last']], total: 3, columns: 1 }, 'a quoted empty cell is a row of its own')
})

test('a column of numbers is lined up on the right; one with words in it is not', () => {
  const rows = [['January', '1,412', '£118.40', '-3%', ''], ['February', '386', '£110.95', '(2)', 'Away']]
  assert.deepEqual([0, 1, 2, 3, 4].map((c) => isNumberColumn(rows, c)), [false, true, true, true, false])
  assert.equal(isNumberColumn([['']], 0), false, 'an empty column is not one of numbers')
})
