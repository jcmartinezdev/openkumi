// Every text the apps put through t, tx, msg or richText has its Spanish, which keeps the same
// values and tags, and no Spanish is left over for a text no longer used. The texts are found in
// the code itself, as written there: a text must be written out whole where it is looked up (or
// marked with msg where it is written, when it is looked up by a variable).
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { test } from 'node:test'
import ts from 'typescript'
import { namesIn, parse } from '../../shared/src/i18n.ts'

const ROOT = path.resolve(import.meta.dirname, '../../..')
const CALLS = new Set(['t', 'tx', 'msg', 'richText'])

function files(dir) {
  const out = []
  for (const entry of fs.readdirSync(path.join(ROOT, dir), { withFileTypes: true })) {
    const rel = path.join(dir, entry.name)
    if (entry.isDirectory()) {
      if (!['node_modules', 'test', 'es', 'ios', 'android', 'build', 'dist'].includes(entry.name)) out.push(...files(rel))
    } else if (/\.tsx?$/.test(entry.name) && !/\.d\.ts$/.test(entry.name) && !/(^|\/)es\.ts$/.test(rel)) out.push(rel)
  }
  return out
}

/** The texts a folder looks up, each with where; and the lookups whose text is not written out. */
function lookups(dirs) {
  const found = new Map()
  const loose = []
  for (const file of dirs.flatMap(files)) {
    const source = ts.createSourceFile(file, fs.readFileSync(path.join(ROOT, file), 'utf8'), ts.ScriptTarget.Latest, true, file.endsWith('x') ? ts.ScriptKind.TSX : ts.ScriptKind.TS)
    const visit = (node) => {
      if (ts.isCallExpression(node) && ts.isIdentifier(node.expression) && CALLS.has(node.expression.text)) {
        const name = node.expression.text
        const where = `${file}:${source.getLineAndCharacterOfPosition(node.getStart()).line + 1}`
        const literal = (arg) => (arg && (ts.isStringLiteral(arg) || ts.isNoSubstitutionTemplateLiteral(arg)) ? arg.text : null)
        const text = literal(node.arguments[name === 'tx' ? 1 : 0])
        const which = name === 'tx' ? literal(node.arguments[0]) : name === 'richText' ? literal(node.arguments[2]) : null
        const first = node.arguments[name === 'tx' ? 1 : 0]
        if (text === null) {
          // A variable is fine when its words were marked with msg; a text put together is not.
          if (first && (ts.isTemplateExpression(first) || ts.isBinaryExpression(first))) loose.push(`${where} ${first.getText().slice(0, 80)}`)
        } else {
          const key = which ? `${which}::${text}` : text
          if (!found.has(key)) found.set(key, where)
        }
      }
      ts.forEachChild(node, visit)
    }
    visit(source)
  }
  return { found, loose }
}

async function dictionaries(paths) {
  const out = []
  for (const p of paths) {
    const full = path.join(ROOT, p)
    const list = fs.statSync(full).isDirectory() ? fs.readdirSync(full).filter((f) => f.endsWith('.ts') && f !== 'index.ts').map((f) => path.join(p, f)) : [p]
    for (const file of list) {
      const mod = await import(path.join(ROOT, file))
      const es = mod.es ?? mod.default?.es ?? mod.TRANSLATIONS?.es
      assert.ok(es && typeof es === 'object', `${file} has no Spanish (export const es = { … })`)
      out.push({ file, es })
    }
  }
  return out
}

const SHARED = ['packages/client/src', 'packages/shared/src']
const APPS = {
  'desktop window': { code: ['apps/web/src', ...SHARED], translations: ['apps/web/src/es', 'packages/client/src/es.ts'] },
  iPhone: { code: ['apps/mobile/app', 'apps/mobile/src', ...SHARED], translations: ['apps/mobile/src/es', 'packages/client/src/es.ts'] },
  'desktop app': { code: ['apps/desktop/src', ...SHARED], translations: ['apps/desktop/src/es.ts', 'packages/client/src/es.ts'] },
}

for (const [app, { code, translations }] of Object.entries(APPS)) {
  test(`the ${app} has Spanish for every text it shows, with the same values`, async () => {
    const { found, loose } = lookups(code)
    assert.deepEqual(loose, [], 'Texts put together where they are looked up: write the whole text, with {values} in it')
    const dicts = await dictionaries(translations)
    const spanish = new Map()
    const clashes = []
    for (const { file, es } of dicts) {
      for (const [key, value] of Object.entries(es)) {
        const before = spanish.get(key)
        if (before && before.value !== value) clashes.push(`"${key}": "${before.value}" (${before.file}) or "${value}" (${file})`)
        spanish.set(key, { value, file })
      }
    }
    assert.deepEqual(clashes, [], 'The same text has two Spanish translations')
    const missing = [...found].filter(([key]) => !spanish.has(key)).map(([key, where]) => `${where}  ${JSON.stringify(key)}`)
    assert.deepEqual(missing, [], 'Texts with no Spanish')
    const wrong = []
    for (const [key, { value, file }] of spanish) {
      const english = key.includes('::') ? key.slice(key.indexOf('::') + 2) : key
      try {
        parse(english)
        parse(value)
        if (JSON.stringify(namesIn(english)) !== JSON.stringify(namesIn(value))) wrong.push(`${file}: "${key}" has ${namesIn(english).join(' ') || 'no values'}, its Spanish ${namesIn(value).join(' ') || 'none'}`)
      } catch (e) {
        wrong.push(`${file}: "${key}": ${e.message}`)
      }
    }
    assert.deepEqual(wrong, [], 'Spanish that does not keep the values and tags of its English')
  })
}

test('no Spanish is kept for a text the code no longer shows', async () => {
  const used = new Set()
  for (const { code } of Object.values(APPS)) for (const key of lookups(code).found.keys()) used.add(key)
  const translations = [...new Set(Object.values(APPS).flatMap((a) => a.translations))]
  const left = []
  for (const { file, es } of await dictionaries(translations)) for (const key of Object.keys(es)) if (!used.has(key)) left.push(`${file}: ${JSON.stringify(key)}`)
  assert.deepEqual(left, [])
})
