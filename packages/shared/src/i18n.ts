// The apps' words in the language of whoever uses them. The text is written in English, in the
// code, and is looked up as it is: `t('Settings')` is "Settings" in English, "Ajustes" in Spanish,
// "Einstellungen" in German and "Réglages" in French. Each app hands over its translations once, as
// it starts and before anything it shows is worked out (`startLanguage`); a change of language
// starts the app again, so text worked out once, when a file is first loaded, is always in the
// language in use.
//
// A text can name values to put in it, and say how a word changes with a number, in the shape
// translators know as ICU messages:
//
//   t('Hello, {name}', { name })
//   t('{count, plural, one {# file} other {# files}}', { count })
//   t('{kind, select, bot {Its bot} other {Its person}}', { kind })
//
// A `#` stands for the number. Text with braces of its own takes them as a value. Parts of a text
// that are drawn differently (a word in bold, a link) are named like tags: `<b>Settings</b>`; the
// apps draw them with `richText` (@openkumi/client/i18n). The same English for two things that are
// different in another language takes a few words on which it is (`tx`). How to add text, and the
// words each language keeps to, are in docs/translating.md.

export type Language = 'en' | 'es' | 'de' | 'fr' | 'pt'

/** The languages the apps are in, each named in its own words, and in English (for what the bots are told). */
export const LANGUAGES: readonly { id: Language; name: string; english: string }[] = [
  { id: 'en', name: 'English', english: 'English' },
  { id: 'es', name: 'Español', english: 'Spanish' },
  { id: 'de', name: 'Deutsch', english: 'German' },
  { id: 'fr', name: 'Français', english: 'French' },
  // Brazilian Portuguese, which a phone or computer set to Portugal's Portuguese gets too.
  { id: 'pt', name: 'Português (Brasil)', english: 'Brazilian Portuguese' },
]

export const isLanguage = (id: unknown): id is Language => LANGUAGES.some((l) => l.id === id)

/** What a text is in another language, by its English (or by "<which>::<English>", see `tx`). */
export type Translations = Record<string, string>

/** The first of `tags` (language tags like "es-MX", the most wanted first) the apps are in, else English. */
export function pickLanguage(tags: readonly (string | null | undefined)[]): Language {
  for (const tag of tags) {
    const id = String(tag ?? '').toLowerCase().split(/[-_]/)[0]
    if (isLanguage(id)) return id
  }
  return 'en'
}

/**
 * The first of a computer's or phone's languages ("fr-CA", "pt_BR", "zh-Hant-TW"), as the apps'
 * telemetry sends it: the language alone ("fr"), with the country or script only where it decides
 * which translation people need: "pt-BR" or "pt-PT" (Portugal's, also spoken in Africa), "zh-Hans"
 * or "zh-Hant". The server sends one it does not list as "other" (DEVICE_LANGUAGES in
 * apps/server/src/telemetry-events.ts).
 */
export function deviceLanguage(tags: readonly (string | null | undefined)[]): string {
  const [lang = '', ...rest] = String(tags[0] ?? '').toLowerCase().replace(/_/g, '-').split('-')
  if (lang === 'pt') return rest.includes('br') ? 'pt-BR' : rest.length ? 'pt-PT' : 'pt'
  // The script when it is named, else the places that write the traditional one.
  if (lang === 'zh') return rest.includes('hant') || (!rest.includes('hans') && rest.some((part) => ['tw', 'hk', 'mo'].includes(part))) ? 'zh-Hant' : 'zh-Hans'
  // Older or other names for the same language.
  const same: Record<string, string> = { nb: 'no', nn: 'no', iw: 'he', in: 'id', tl: 'fil' }
  return same[lang] ?? (/^[a-z]{2,3}$/.test(lang) ? lang : 'other')
}

let current: Language = 'en'
/** The tag dates and numbers are written with in a language other than English, e.g. "es-MX" or "de-DE". */
let region = ''
let words: Translations = {}

/** The country a language's dates and numbers are written for when the computer or phone names none. */
const REGIONS: Partial<Record<Language, string>> = { es: 'es-ES', de: 'de-DE', fr: 'fr-FR', pt: 'pt-BR' }

/**
 * Sets the language, with what the app's text is in it. `tags` are the languages the computer or
 * phone is set to, most wanted first: a language takes the country of the first tag in it ("es-MX",
 * "de-AT"), for its dates and numbers.
 */
export function startLanguage(language: Language, translations: Partial<Record<Language, Translations>>[], tags: readonly string[] = []) {
  current = language
  words = language === 'en' ? {} : Object.assign({}, ...translations.map((t) => t[language] ?? {}))
  const own = tags.find((tag) => tag.toLowerCase().split(/[-_]/)[0] === language)?.replace(/_/g, '-')
  region = own && own.includes('-') ? own : (REGIONS[language] ?? language)
  cache.clear()
}

/** The language in use. */
export const language = () => current

/**
 * The locale to write a date or a number in. In English it is `english`, the one the code always
 * used there (the computer's or phone's own when not given); in another language, that language.
 */
export const locale = (english?: string): string | undefined => (current === 'en' ? english : region)

/** Words kept to be put through `t` later, by a variable: marked so they are found to be translated. */
export const msg = <T extends string>(text: T): T => text

/** The text in the language in use, with `values` put in it. */
export function t(text: string, values?: Values): string {
  return render(parsed(words[text] ?? text), values ?? {}).map(String).join('')
}

/** Like `t`, for English that means one of two things: `which` says which, as a few words ("bot mark"). */
export function tx(which: string, text: string, values?: Values): string {
  return render(parsed(words[`${which}::${text}`] ?? text), values ?? {}).map(String).join('')
}

/**
 * Like `t`, keeping the values and tagged parts as they come: a tag's function is given what is
 * inside it. The apps use `richText` from @openkumi/client/i18n, which makes this something to draw.
 */
export function rich<T>(text: string, values: Record<string, unknown>, which?: string): (string | T)[] {
  const key = which ? `${which}::${text}` : text
  return render(parsed(words[key] ?? text), values) as (string | T)[]
}

/**
 * `t`, `tx` and `rich` for one language, whatever the language in use is: for the website, which
 * is made in all its languages at once. `translations` are that language's.
 */
export function translator(lang: Language, translations: Translations) {
  const own = lang === 'en' ? {} : translations
  const rules = typeof Intl.PluralRules === 'function' ? new Intl.PluralRules(lang) : null
  const numbers = new Intl.NumberFormat(lang === 'en' ? 'en-GB' : lang)
  const way: Way = { plural: (n) => (rules ? rules.select(n) : withoutIntl(lang, n)), number: (n) => numbers.format(n) }
  const lookUp = (key: string, text: string) => parsed(own[key] ?? text)
  return {
    t: (text: string, values?: Values): string => render(lookUp(text, text), values ?? {}, undefined, way).map(String).join(''),
    tx: (which: string, text: string, values?: Values): string => render(lookUp(`${which}::${text}`, text), values ?? {}, undefined, way).map(String).join(''),
    rich: <T>(text: string, values: Record<string, unknown>, which?: string): (string | T)[] => render(lookUp(which ? `${which}::${text}` : text, text), values, undefined, way) as (string | T)[],
  }
}

export type Values = Record<string, string | number | boolean | null | undefined>

// ---- reading a text

type Node =
  | string
  | { hash: true }
  | { arg: string; format?: 'number' }
  | { arg: string; choose: 'plural' | 'select'; branches: Record<string, Node[]> }
  | { tag: string; children: Node[] }

const cache = new Map<string, Node[]>()

function parsed(text: string): Node[] {
  let nodes = cache.get(text)
  if (!nodes) {
    try {
      nodes = parse(text)
    } catch {
      // A text that cannot be read is shown as it is, rather than nothing.
      nodes = [text]
    }
    cache.set(text, nodes)
  }
  return nodes
}

/** Reads a text into its parts. Throws on braces that do not close; the test of the translations finds those first. */
export function parse(text: string): Node[] {
  let at = 0
  const fail = (why: string): never => {
    throw new Error(`${why} at ${at} in "${text}"`)
  }
  const space = () => {
    while (/\s/.test(text[at] ?? '')) at++
  }
  const word = () => {
    const from = at
    while (at < text.length && /[^\s{},]/.test(text[at])) at++
    if (at === from) fail('A name is missing')
    return text.slice(from, at)
  }
  // Up to the end, a closing brace (the end of a branch) or the closing tag `until`.
  const nodes = (inPlural: boolean, until?: string): Node[] => {
    const out: Node[] = []
    let plain = ''
    const flush = () => {
      if (plain) out.push(plain)
      plain = ''
    }
    while (at < text.length) {
      const c = text[at]
      if (c === '}') break
      if (c === '{') {
        flush()
        out.push(argument(inPlural))
        continue
      }
      if (c === '#' && inPlural) {
        flush()
        out.push({ hash: true })
        at++
        continue
      }
      if (c === '<') {
        if (until && text.startsWith(`</${until}>`, at)) break
        const open = /^<([a-z][a-z0-9]*)(\/?)>/.exec(text.slice(at))
        if (open && (open[2] || text.includes(`</${open[1]}>`, at))) {
          flush()
          at += open[0].length
          if (open[2]) {
            out.push({ tag: open[1], children: [] })
            continue
          }
          const children = nodes(inPlural, open[1])
          if (!text.startsWith(`</${open[1]}>`, at)) fail(`<${open[1]}> is not closed`)
          at += open[1].length + 3
          out.push({ tag: open[1], children })
          continue
        }
      }
      plain += c
      at++
    }
    flush()
    return out
  }
  const argument = (inPlural: boolean): Node => {
    at++ // {
    space()
    const arg = word()
    space()
    if (text[at] === '}') {
      at++
      return { arg }
    }
    if (text[at] !== ',') fail('A comma or a closing brace is missing')
    at++
    space()
    const kind = word()
    space()
    if (kind === 'number' && text[at] === '}') {
      at++
      return { arg, format: 'number' }
    }
    if (kind !== 'plural' && kind !== 'select') fail(`"${kind}" is not plural, select or number`)
    if (text[at] !== ',') fail('A comma is missing')
    at++
    // Without a prototype, so a value such as "constructor" finds no branch and takes "other".
    const branches: Record<string, Node[]> = Object.create(null)
    for (;;) {
      space()
      if (text[at] === '}') break
      const key = word()
      space()
      if (text[at] !== '{') fail(`The branch "${key}" has no text`)
      at++
      branches[key] = nodes(kind === 'plural' || inPlural)
      if (text[at] !== '}') fail(`The branch "${key}" is not closed`)
      at++
    }
    at++ // }
    if (!branches.other) fail('An "other" branch is missing')
    return { arg, choose: kind as 'plural' | 'select', branches }
  }
  const out = nodes(false)
  if (at < text.length) fail('A closing brace has nothing to close')
  return out
}

/**
 * Which form of a word a number takes in the language in use: "one" or "other", and in Spanish,
 * French and Portuguese "many" for millions. The iPhone's JavaScript has no Intl.PluralRules, so
 * where it is missing the rule is worked out here: in French and Portuguese one for 0 and 1 (and
 * what lies between), as there; in English, Spanish and German one for exactly 1; else other.
 */
const withoutIntl = (lang: string, n: number) =>
  (lang === 'fr' || lang === 'pt' ? Math.abs(n) < 2 : n === 1) ? 'one' : 'other'
const plurals = new Map<string, (n: number) => string>()
const pluralOf = (n: number) => {
  const lang = current
  let rule = plurals.get(lang)
  if (!rule) {
    const intl = typeof Intl.PluralRules === 'function' ? new Intl.PluralRules(lang) : null
    plurals.set(lang, (rule = intl ? (n) => intl.select(n) : (n) => withoutIntl(lang, n)))
  }
  return rule(n)
}
const number = (n: number) => new Intl.NumberFormat(locale('en-GB')).format(n)

/** Which form of a word a number takes, and how a number is written: the language in use's, or a `translator`'s. */
interface Way {
  plural: (n: number) => string
  number: (n: number) => string
}
const inUse: Way = { plural: (n) => pluralOf(n), number: (n) => number(n) }

function render(nodes: Node[], values: Record<string, unknown>, count?: number, way: Way = inUse): unknown[] {
  const out: unknown[] = []
  const push = (part: unknown) => {
    if (typeof part === 'string' && typeof out[out.length - 1] === 'string') out[out.length - 1] += part
    else if (part !== '' && part !== null && part !== undefined && part !== false) out.push(part)
  }
  for (const node of nodes) {
    if (typeof node === 'string') push(node)
    else if ('hash' in node) push(count === undefined ? '#' : way.number(count))
    else if ('tag' in node) {
      const inside = render(node.children, values, count, way)
      const draw = values[node.tag]
      if (typeof draw === 'function') push(draw(inside))
      // Without a way to draw it, a tagged part is its words alone (as in `t`).
      else inside.forEach(push)
    } else if ('choose' in node) {
      const value = values[node.arg]
      if (node.choose === 'plural') {
        const n = Number(value)
        const branch = node.branches[`=${n}`] ?? node.branches[Number.isFinite(n) ? way.plural(n) : 'other'] ?? node.branches.other
        render(branch, values, n, way).forEach(push)
      } else {
        render(node.branches[String(value)] ?? node.branches.other, values, count, way).forEach(push)
      }
    } else {
      const value = values[node.arg]
      if (value === undefined) push(`{${node.arg}}`)
      else push(node.format === 'number' && typeof value === 'number' ? way.number(value) : typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean' ? String(value) : value)
    }
  }
  return out
}

/** The names of the values and tags a text uses, to check a translation keeps them all. */
export function namesIn(text: string): string[] {
  const names = new Set<string>()
  const walk = (nodes: Node[]) => {
    for (const node of nodes) {
      if (typeof node === 'string' || 'hash' in node) continue
      if ('tag' in node) {
        names.add(`<${node.tag}>`)
        walk(node.children)
      } else {
        names.add(node.arg)
        if ('branches' in node) Object.values(node.branches).forEach(walk)
      }
    }
  }
  walk(parse(text))
  return [...names].sort()
}
