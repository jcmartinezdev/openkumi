// Every text the website puts through t, tx, rich or msg (src/i18n) has its translation in each
// language, keeping the same values and tags, and no translation is left over for a text no longer
// used. The texts are found in the code as written: a text must be written out whole where it is
// looked up, or marked with msg where it is written when it is looked up by a variable. The same
// rules as the apps' (packages/client/test/translations.test.mjs), for .astro files too.
//   node scripts/translations.mjs      (also part of `npm run check`)
import fs from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { namesIn, parse } from '../../../packages/shared/src/i18n.ts'

const here = path.resolve(import.meta.dirname, '..')
const src = path.join(here, 'src')
const LANGUAGES = ['es', 'de', 'fr', 'pt']

function files(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) return LANGUAGES.includes(entry.name) && dir.endsWith('i18n') ? [] : files(full)
    return /\.(astro|ts)$/.test(entry.name) && !entry.name.endsWith('.d.ts') ? [full] : []
  })
}

/** The string written at `at` in `code` (quoted with ', " or ` and with no ${…}), and where it ends; null for anything else. */
function literal(code, at) {
  const quote = code[at]
  if (!`'"\``.includes(quote)) return null
  let text = ''
  for (let i = at + 1; i < code.length; i++) {
    const c = code[i]
    if (c === quote) return { text, end: i + 1 }
    if (quote === '`' && c === '$' && code[i + 1] === '{') return null
    if (c === '\\') {
      const next = code[++i]
      if (next === 'u') {
        text += String.fromCharCode(parseInt(code.slice(i + 1, i + 5), 16))
        i += 4
      } else text += { n: '\n', t: '\t' }[next] ?? next
    } else text += c
  }
  return null
}

/** The texts the site looks up, each with where it is; and the lookups of a text put together. */
export function lookups() {
  const found = new Map()
  const loose = []
  for (const file of files(src)) {
    const code = fs.readFileSync(file, 'utf8')
    const where = (at) => `${path.relative(here, file)}:${code.slice(0, at).split('\n').length}`
    for (const call of code.matchAll(/(?<![\w.$])(t|tx|rich|msg)\(\s*/g)) {
      const name = call[1]
      let at = call.index + call[0].length
      // A definition (`const t = …`, `function msg(…`) is not a lookup.
      if (/(function|const|let)\s+$/.test(code.slice(Math.max(0, call.index - 12), call.index))) continue
      let which = null
      if (name === 'tx') {
        const first = literal(code, at)
        if (!first) continue
        which = first.text
        at = first.end + (/^\s*,\s*/.exec(code.slice(first.end))?.[0].length ?? 0)
      }
      const text = literal(code, at)
      // Only a text that is the whole argument: `t('Download' + ' now')` is a text put together.
      if (text && /^\s*[,)]/.test(code.slice(text.end))) {
        const key = which ? `${which}::${text.text}` : text.text
        if (!found.has(key)) found.set(key, where(call.index))
      } else if (text || code[at] === '`' || /^[\w.[\]]+\s*\+/.test(code.slice(at, at + 80))) loose.push(`${where(call.index)} ${code.slice(at, at + 60)}`)
    }
  }
  return { found, loose }
}

/** What is wrong with the translations, in words; empty when nothing is. */
export async function translationProblems() {
  const wrong = []
  const { found, loose } = lookups()
  for (const line of loose) wrong.push(`A text put together where it is looked up (write the whole text, with {values} in it): ${line}`)
  for (const lang of LANGUAGES) {
    const folder = path.join(src, 'i18n', lang)
    const words = new Map()
    for (const name of fs.readdirSync(folder).filter((name) => name.endsWith('.ts') && name !== 'index.ts')) {
      const { [lang]: own } = await import(pathToFileURL(path.join(folder, name)).href)
      if (!own) {
        wrong.push(`src/i18n/${lang}/${name} has no \`export const ${lang}\``)
        continue
      }
      for (const [key, value] of Object.entries(own)) {
        const before = words.get(key)
        if (before && before.value !== value) wrong.push(`"${key}" is said two ways in ${lang}: in ${before.file} and in ${name}`)
        words.set(key, { value, file: name })
      }
    }
    // The words a page gets are those its language's index.ts gathers: a file it leaves out is never read.
    const index = fs.readFileSync(path.join(folder, 'index.ts'), 'utf8')
    const gathered = [...index.matchAll(/import \{ \w+ as (\w+) \} from '\.\/([\w-]+)'/g)].filter(([, name]) => index.includes(`...${name}`)).map(([, , file]) => `${file}.ts`)
    for (const file of new Set([...words.values()].map((said) => said.file))) if (!gathered.includes(file)) wrong.push(`src/i18n/${lang}/${file} is not gathered in src/i18n/${lang}/index.ts, so no page gets its words`)
    for (const [key, where] of found) {
      const said = words.get(key)
      if (!said) {
        wrong.push(`${where}: no ${lang} for "${key}"`)
        continue
      }
      try {
        parse(said.value)
        const english = namesIn(key.replace(/^[^:]*::/, '')).join(', ')
        const theirs = namesIn(said.value).join(', ')
        if (english !== theirs) wrong.push(`src/i18n/${lang}/${said.file}: "${key}" has ${english || 'no values'}, its ${lang} has ${theirs || 'none'}`)
      } catch (error) {
        wrong.push(`src/i18n/${lang}/${said.file}: the ${lang} for "${key}" cannot be read: ${error.message}`)
      }
    }
    for (const [key, { file }] of words) if (!found.has(key)) wrong.push(`src/i18n/${lang}/${file}: "${key}" is not used any more`)
  }
  return wrong
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const wrong = await translationProblems()
  for (const line of wrong) console.error(`✗ ${line}`)
  console.log(wrong.length ? `${wrong.length} problem(s) with the translations` : `Every text has its translation (${lookups().found.size} texts)`)
  process.exitCode = wrong.length ? 1 : 0
}
