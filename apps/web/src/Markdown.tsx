// Replies as they are drawn: Markdown, with code in colour (and a button to copy it), diagrams
// from ```mermaid blocks, formulas, and tables that scroll sideways instead of squeezing.
import DOMPurify from 'dompurify'
import katex from 'katex'
import 'katex/dist/katex.min.css'
import { Lexer, Marked, type TokenizerAndRendererExtension, type Tokens } from 'marked'
import { createContext, memo, useContext, useEffect, useMemo, useState } from 'react'
import { highlight, languageName, languageOf } from '@openkumi/client/highlight'
import { fenceMath, workspaceLink } from '@openkumi/client/markdown'
import { DIAGRAM_THEME } from '@openkumi/client/page'
import { t } from '@openkumi/client/i18n'
import { Icon } from './Icon'
import { Dialog } from './Modals'
import { PageFrame } from './PageFrame'
import { useAppearance } from './prefs'

DOMPurify.addHook('afterSanitizeAttributes', (node) => {
  if (node.tagName === 'A') {
    node.setAttribute('target', '_blank')
    node.setAttribute('rel', 'noopener noreferrer')
  }
})

const tex = (source: string, displayMode: boolean) => katex.renderToString(source, { displayMode, throwOnError: false, strict: 'ignore', output: 'htmlAndMathml' })

/**
 * $x$ and \(x\) within a line. A dollar sign only opens a formula when something other than a
 * space follows it, and only closes one after something other than a space and before anything
 * other than a digit, so "it costs $5 and $10" stays as it is.
 */
const inlineMath: TokenizerAndRendererExtension = {
  name: 'inlineMath',
  level: 'inline',
  start: (src) => {
    const at = src.search(/\$|\\\(/)
    return at === -1 ? undefined : at
  },
  tokenizer(src) {
    const match = /^\$(?=[^\s$])((?:\\.|[^$\\\n])+?)(?<=[^\s\\])\$(?!\d)/.exec(src) ?? /^\\\(((?:\\.|[^\\\n])+?)\\\)/.exec(src)
    if (match) return { type: 'inlineMath', raw: match[0], text: match[1] }
  },
  // Its place is kept by an empty element until the rest has been cleaned: see toHtml.
  renderer: (token) => `<i data-formula="${formulas.push(tex(token.text, false)) - 1}"></i>`,
}
/** The formulas of the text being drawn, in the order they stand in it. */
let formulas: string[] = []

/**
 * A person or bot named in a message (@Ana), drawn apart from the words around it; one that names
 * the reader stands out more. It stands in the text as a mark (`markOf`), so Markdown leaves it whole.
 */
export interface Mention {
  text: string
  me?: boolean
}
const MARK = /\uE000(\d+)\uE001/g
/** The mark that stands for the `n`th mention in a text given to Markdown. */
export const markOf = (n: number) => `\uE000${n}\uE001`
const mention: TokenizerAndRendererExtension = {
  name: 'mention',
  level: 'inline',
  start: (src) => {
    const at = src.indexOf('\uE000')
    return at === -1 ? undefined : at
  },
  tokenizer(src) {
    const match = /^\uE000(\d+)\uE001/.exec(src)
    if (match) return { type: 'mention', raw: match[0], text: match[1] }
  },
  // Put in once the rest has been cleaned, like a formula: see toHtml.
  renderer: (token) => `<i data-mention="${token.text}"></i>`,
}
/** The text with each mention's mark back to its words: inside code, which Markdown leaves as written. */
const unmarked = (text: string, named: Mention[]) => text.replace(MARK, (mark, n) => named[Number(n)]?.text ?? mark)

const escapeHtml = (text: string) => text.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`)

const MARKDOWN = { gfm: true, breaks: true }
const md = new Marked(MARKDOWN, { extensions: [inlineMath, mention] })
/**
 * What a person wrote: HTML in it is shown as the text it is ("the <br> tag"), as they meant it,
 * where a bot's reply may lay itself out with some.
 */
const mdOwn = new Marked(MARKDOWN, { extensions: [inlineMath, mention], renderer: { html: ({ text }: Tokens.HTML | Tokens.Tag) => escapeHtml(text) } })

/**
 * HTML a bot wrote into its reply keeps its structure but not its dress: without `class` and
 * `style` it cannot be made to look like something the app itself says (the card of the owner's
 * own words that went with a message between bots, say). Formulas, which are drawn here and need
 * both, are put in afterwards.
 */
function toHtml(text: string, own: boolean, named: Mention[]): string {
  formulas = []
  const clean = DOMPurify.sanitize((own ? mdOwn : md).parse(text) as string, { FORBID_ATTR: ['class', 'style'] })
  const drawn = formulas
  return clean
    .replace(/<i data-formula="(\d+)"><\/i>/g, (kept, n) => drawn[Number(n)] ?? kept)
    .replace(/<i data-mention="(\d+)"><\/i>/g, (kept, n) => {
      const it = named[Number(n)]
      return it ? `<span class="ch-mention${it.me ? ' me' : ''}">${escapeHtml(it.text)}</span>` : kept
    })
    // A mention inside `code` is its words, as written.
    .replace(MARK, (mark, n) => (named[Number(n)] ? escapeHtml(named[Number(n)].text) : mark))
    // Wide tables scroll on their own instead of squeezing their columns.
    .replace(/<table>/g, '<div class="table-wrap"><table>')
    .replace(/<\/table>/g, '</table></div>')
}

/**
 * Opens a file of the bot's workspace that a reply links to ("files/report.html"). Given by the
 * conversation the reply is in; elsewhere such links lead nowhere.
 */
export const FileLinks = createContext<((path: string) => void) | null>(null)

/**
 * Text as it is drawn, block by block (a paragraph, a list, a code block…). While a reply is
 * still being written (`live`), the blocks already written stay exactly as they are on the page
 * and only the last one is worked out again as more text arrives, so a long reply costs the same
 * to keep up with at its end as at its start; diagrams and colours wait until a block is complete.
 * `own` is for what a person wrote (the owner's messages, posts in a channel), and `mentions` for
 * the people and bots it names, whose marks (`markOf`) stand in `text`.
 */
export const Markdown = memo(function Markdown({ text, live, own = false, mentions: named = NONE }: { text: string; live?: boolean; own?: boolean; mentions?: Mention[] }) {
  const blocks = useMemo(() => new Lexer(MARKDOWN).blockTokens(fenceMath(text.replace(/\r\n?/g, '\n'))).filter((token) => token.type !== 'space'), [text])
  const openFile = useContext(FileLinks)
  return (
    <div
      className={own ? 'md own' : 'md'}
      onClick={(e) => {
        const link = (e.target as Element).closest?.('a[href]')
        const path = link && openFile ? workspaceLink(link.getAttribute('href') ?? '') : null
        if (!path) return
        e.preventDefault()
        openFile!(path)
      }}
    >
      {blocks.map((token, i) =>
        token.type === 'code' ? (
          <CodeBlock key={i} lang={(token as Tokens.Code).lang ?? ''} code={unmarked((token as Tokens.Code).text, named)} done={!live || i < blocks.length - 1} />
        ) : (
          <Piece key={i} raw={token.raw} own={own} mentions={named} />
        ),
      )}
    </div>
  )
})

const NONE: Mention[] = []

const Piece = memo(function Piece({ raw, own, mentions: named }: { raw: string; own: boolean; mentions: Mention[] }) {
  const html = useMemo(() => toHtml(raw, own, named), [raw, own, named])
  return <div className="md-piece" dangerouslySetInnerHTML={{ __html: html }} />
})

export function CopyButton({ text, label = t('Copy') }: { text: string; label?: string }) {
  const [copied, setCopied] = useState(false)
  useEffect(() => {
    if (!copied) return
    const done = setTimeout(() => setCopied(false), 1600)
    return () => clearTimeout(done)
  }, [copied])
  return (
    <button className="icon small" title={copied ? t('Copied') : label} aria-label={copied ? t('Copied') : label} onClick={() => navigator.clipboard.writeText(text).then(() => setCopied(true), () => {})}>
      <Icon name={copied ? 'check' : 'copy'} size={14} />
    </button>
  )
}

function CodeBlock({ lang, code, done }: { lang: string; code: string; done: boolean }) {
  const name = lang.trim().split(/\s+/)[0]?.toLowerCase() ?? ''
  if (done && name === 'mermaid') return <Diagram code={code} />
  if (done && name === 'math') return <Formula source={code} />
  return <Code name={name} code={code} done={done} />
}

function Code({ name, code, done }: { name: string; code: string; done: boolean }) {
  const html = useMemo(() => (done && languageOf(name) ? highlight(code, name) : null), [code, name, done])
  // An HTML page in a reply can be looked at, not only read.
  const [preview, setPreview] = useState(false)
  const page = done && (name === 'html' || name === 'svg' || (name === 'xml' && /^\s*<svg\b/i.test(code)))
  return (
    <div className="code-block">
      <div className="code-head">
        <span className="code-lang">{languageName(name)}</span>
        {page && (
          <button className="pill link" onClick={() => setPreview(!preview)}>
            {preview ? t('Code') : t('Preview')}
          </button>
        )}
        <CopyButton text={code} label={t('Copy code')} />
      </div>
      {preview ? (
        <PageFrame title={t('Preview')} html={code} height={320} />
      ) : (
        <pre>{html === null ? <code>{code}</code> : <code className="hljs" dangerouslySetInnerHTML={{ __html: html }} />}</pre>
      )}
    </div>
  )
}

function Formula({ source }: { source: string }) {
  const html = useMemo(() => tex(source, true), [source])
  return <div className="formula" dangerouslySetInnerHTML={{ __html: html }} />
}

// ---- diagrams

/** Drawn diagrams, by colours and source, so a reply that is drawn again (finished, or scrolled back to) does not wait. */
const drawn = new Map<string, string | null>()
let queue: Promise<unknown> = Promise.resolve()
let count = 0

/** Draws a diagram as SVG, or null when its source is not a diagram Mermaid understands. Mermaid is loaded the first time. */
function draw(code: string, dark: boolean): Promise<string | null> {
  const key = `${dark}\n${code}`
  if (drawn.has(key)) return Promise.resolve(drawn.get(key)!)
  // Mermaid draws one diagram at a time.
  const job = queue.then(async () => {
    const { default: mermaid } = await import('mermaid')
    mermaid.initialize({ startOnLoad: false, securityLevel: 'strict', ...(DIAGRAM_THEME(dark ? 'dark' : 'light') as object) })
    if (!(await mermaid.parse(code, { suppressErrors: true }))) return null
    const { svg } = await mermaid.render(`diagram-${++count}`, code)
    return svg
  })
  queue = job.catch(() => {})
  return job.then(
    (svg) => (drawn.set(key, svg), svg),
    () => (drawn.set(key, null), null),
  )
}

function Diagram({ code }: { code: string }) {
  const dark = useAppearance() === 'dark'
  const key = `${dark}\n${code}`
  const [result, setResult] = useState<{ key: string; svg: string | null } | null>(() => (drawn.has(key) ? { key, svg: drawn.get(key)! } : null))
  const [source, setSource] = useState(false)
  const [full, setFull] = useState(false)
  useEffect(() => {
    let current = true
    draw(code, dark).then((svg) => current && setResult({ key, svg }))
    return () => void (current = false)
  }, [key])
  const svg = result?.key === key ? result.svg : undefined
  // Not a diagram after all: shown as the code it is.
  if (svg === null) return <Code name="mermaid" code={code} done />
  return (
    <div className="code-block diagram">
      <div className="code-head">
        <span className="code-lang">{t('Diagram')}</span>
        <button className="pill link" onClick={() => setSource(!source)}>{source ? t('Diagram') : t('Code')}</button>
        <button className="icon small" title={t('Open full size')} aria-label={t('Open the diagram full size')} disabled={!svg} onClick={() => setFull(true)}>
          <Icon name="expand" size={14} />
        </button>
        <CopyButton text={code} label={t('Copy code')} />
      </div>
      {source ? (
        <pre><code>{code}</code></pre>
      ) : svg ? (
        <div className="diagram-body" dangerouslySetInnerHTML={{ __html: svg }} />
      ) : (
        <div className="diagram-body waiting"><span className="spinner" /></div>
      )}
      {full && svg && (
        <Dialog title={t('Diagram')} close={() => setFull(false)} full>
          <div className="diagram-full" dangerouslySetInnerHTML={{ __html: svg }} />
        </Dialog>
      )}
    </div>
  )
}
