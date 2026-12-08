// Every text the apps put through t, tx, msg or richText has its translation in each language the
// apps are in, which keeps the same values and tags, and no translation is left over for a text no
// longer used. The texts are found in the code itself, as written there: a text must be written out
// whole where it is looked up (or marked with msg where it is written, when it is looked up by a
// variable).
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { test } from 'node:test'
import ts from 'typescript'
import { LANGUAGES, namesIn, parse } from '../../shared/src/i18n.ts'

const ROOT = path.resolve(import.meta.dirname, '../../..')
const CALLS = new Set(['t', 'tx', 'msg', 'richText'])
/** The languages other than English, each with its English name, for what the test says. */
const OTHERS = LANGUAGES.filter(({ id }) => id !== 'en')
const IDS = OTHERS.map(({ id }) => id)

function files(dir) {
  const out = []
  for (const entry of fs.readdirSync(path.join(ROOT, dir), { withFileTypes: true })) {
    const rel = path.join(dir, entry.name)
    if (entry.isDirectory()) {
      if (!['node_modules', 'test', 'ios', 'android', 'build', 'dist', ...IDS].includes(entry.name)) out.push(...files(rel))
    } else if (/\.tsx?$/.test(entry.name) && !/\.d\.ts$/.test(entry.name) && !IDS.includes(entry.name.replace(/\.ts$/, ''))) out.push(rel)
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

/** A language's translations in `paths` (folders of files, or files), each file's `export const <lang> = { … }`. */
async function dictionaries(paths, lang, name) {
  const out = []
  for (const p of paths) {
    const full = path.join(ROOT, p)
    assert.ok(fs.existsSync(full), `${p} is missing: the ${name} of this part of the app`)
    const list = fs.statSync(full).isDirectory() ? fs.readdirSync(full).filter((f) => f.endsWith('.ts') && f !== 'index.ts').map((f) => path.join(p, f)) : [p]
    for (const file of list) {
      const mod = await import(path.join(ROOT, file))
      const words = mod[lang] ?? mod.default?.[lang] ?? mod.TRANSLATIONS?.[lang]
      assert.ok(words && typeof words === 'object', `${file} has no ${name} (export const ${lang} = { … })`)
      out.push({ file, words })
    }
  }
  return out
}

const SHARED = ['packages/client/src', 'packages/shared/src']
/** Each app: the code it shows text from, and where its translations are in a language. */
const APPS = {
  'desktop window': { code: ['apps/web/src', ...SHARED], translations: (lang) => [`apps/web/src/${lang}`, `packages/client/src/${lang}.ts`] },
  iPhone: { code: ['apps/mobile/app', 'apps/mobile/src', ...SHARED], translations: (lang) => [`apps/mobile/src/${lang}`, `packages/client/src/${lang}.ts`] },
  'desktop app': { code: ['apps/desktop/src', ...SHARED], translations: (lang) => [`apps/desktop/src/${lang}.ts`, `packages/client/src/${lang}.ts`] },
}

for (const { id: lang, english: name } of OTHERS) {
  for (const [app, { code, translations }] of Object.entries(APPS)) {
    test(`the ${app} has ${name} for every text it shows, with the same values`, async () => {
      const { found, loose } = lookups(code)
      assert.deepEqual(loose, [], 'Texts put together where they are looked up: write the whole text, with {values} in it')
      const dicts = await dictionaries(translations(lang), lang, name)
      const translated = new Map()
      const clashes = []
      for (const { file, words } of dicts) {
        for (const [key, value] of Object.entries(words)) {
          const before = translated.get(key)
          if (before && before.value !== value) clashes.push(`"${key}": "${before.value}" (${before.file}) or "${value}" (${file})`)
          translated.set(key, { value, file })
        }
      }
      assert.deepEqual(clashes, [], `The same text has two ${name} translations`)
      const missing = [...found].filter(([key]) => !translated.has(key)).map(([key, where]) => `${where}  ${JSON.stringify(key)}`)
      assert.deepEqual(missing, [], `Texts with no ${name}`)
      const wrong = []
      for (const [key, { value, file }] of translated) {
        const english = key.includes('::') ? key.slice(key.indexOf('::') + 2) : key
        try {
          parse(english)
          parse(value)
          if (JSON.stringify(namesIn(english)) !== JSON.stringify(namesIn(value))) wrong.push(`${file}: "${key}" has ${namesIn(english).join(' ') || 'no values'}, its ${name} ${namesIn(value).join(' ') || 'none'}`)
        } catch (e) {
          wrong.push(`${file}: "${key}": ${e.message}`)
        }
      }
      assert.deepEqual(wrong, [], `${name} that does not keep the values and tags of its English`)
    })
  }

  test(`no ${name} is kept for a text the code no longer shows`, async () => {
    const used = new Set()
    for (const { code } of Object.values(APPS)) for (const key of lookups(code).found.keys()) used.add(key)
    const translations = [...new Set(Object.values(APPS).flatMap((a) => a.translations(lang)))]
    const left = []
    for (const { file, words } of await dictionaries(translations, lang, name)) for (const key of Object.keys(words)) if (!used.has(key)) left.push(`${file}: ${JSON.stringify(key)}`)
    assert.deepEqual(left, [])
  })
}
