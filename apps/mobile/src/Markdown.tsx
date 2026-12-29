// Replies as they are drawn on the phone: Markdown in the iPhone's own text views, so the words
// can be selected where they are, a part or all of them, with handles, Copy, Look Up and Translate,
// as anywhere else on the iPhone. Code is coloured as on the computer and selected the same way,
// with a button to copy all of it; code and tables scroll sideways; ```mermaid diagrams and
// formulas are drawn in a web view.
import { type ReactNode, createContext, memo, useCallback, useContext, useMemo, useRef, useState } from 'react'
import { Linking, Pressable, ScrollView, type ScrollViewInstance, StyleSheet, Text, View } from 'react-native'
import { EnrichedMarkdownText, type MarkdownCodeBlock, type MarkdownRenderers, type MarkdownStyle } from 'react-native-enriched-markdown'
import * as Clipboard from 'expo-clipboard'
import * as Haptics from 'expo-haptics'
import { CODE_COLORS, highlightRuns, languageName } from '@openkumi/client/highlight'
import { fenceMath, literalRanges, within, workspaceLink } from '@openkumi/client/markdown'
import { DIAGRAM_THEME } from '@openkumi/client/page'
import { t } from '@openkumi/client/i18n'
import { WebBlock } from './PageView'
import { useMessageFont, useTextScale } from './prefs'
import { SelectableText } from './SelectableText'
import { type Theme, useAppearance, useTheme } from './theme'
import { MONO } from './platform'

type Appearance = 'light' | 'dark'

/** Puts text on the clipboard, with a tap to say so. */
export async function copy(text: string) {
  await Clipboard.setStringAsync(text)
  void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success)
}

function CopyButton({ text, theme }: { text: string; theme: Theme }) {
  const [copied, setCopied] = useState(false)
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={t('Copy code')}
      hitSlop={10}
      onPress={() => copy(text).then(() => (setCopied(true), setTimeout(() => setCopied(false), 1500)))}
    >
      <Text style={{ color: theme.muted, fontSize: 13 }}>{copied ? t('Copied') : t('Copy')}</Text>
    </Pressable>
  )
}

/**
 * Content wider than the screen (a line of code), scrolled sideways on its own. It flashes its
 * scroll bar once when there is more to see.
 */
function SideScroll({ children, contentContainerStyle }: { children: ReactNode; contentContainerStyle?: object }) {
  const view = useRef<ScrollViewInstance>(null)
  const size = useRef({ frame: 0, content: 0, shown: false })
  const check = () => {
    const s = size.current
    if (s.shown || !s.frame || s.content <= s.frame + 1) return
    s.shown = true
    view.current?.flashScrollIndicators()
  }
  return (
    <ScrollView
      ref={view}
      horizontal
      contentContainerStyle={contentContainerStyle}
      onLayout={(e) => ((size.current.frame = e.nativeEvent.layout.width), check())}
      onContentSizeChange={(width) => ((size.current.content = width), check())}
    >
      {children}
    </ScrollView>
  )
}

/** A block of code, coloured once it is whole (`plain` while it is still being written); `inset` in a bubble, a step back from it. */
const Code = memo(function Code({ lang, code, theme, appearance, scale, plain, inset }: { lang: string; code: string; theme: Theme; appearance: Appearance; scale: number; plain?: boolean; inset?: boolean }) {
  const runs = useMemo(() => (plain ? null : highlightRuns(code, lang)), [code, lang, plain])
  const colors = CODE_COLORS[appearance]
  return (
    <View style={[styles.code, { backgroundColor: inset ? theme.bg : theme.side, borderColor: theme.border }]}>
      <View style={[styles.codeHead, { borderBottomColor: theme.border }]}>
        <Text style={{ flex: 1, color: theme.faint, fontSize: 12 }} numberOfLines={1}>{languageName(lang)}</Text>
        <CopyButton text={code} theme={theme} />
      </View>
      <SideScroll contentContainerStyle={styles.codeBody}>
        <SelectableText style={[styles.codeText, { color: theme.text, fontSize: 13 * scale, lineHeight: 19 * scale }]}>
          {runs ? runs.map((run, i) => (run.kind ? <Text key={i} style={{ color: colors[run.kind], fontStyle: run.kind === 'comment' ? 'italic' : 'normal' }}>{run.text}</Text> : run.text)) : code}
        </SelectableText>
      </SideScroll>
    </View>
  )
})

/** Mermaid and KaTeX come from the web, at the versions the computer's app uses, into the web view only. */
const MERMAID = 'https://cdn.jsdelivr.net/npm/mermaid@11.17.2/dist/mermaid.min.js'
const KATEX = 'https://cdn.jsdelivr.net/npm/katex@0.16.47/dist'

/** A value written into a script in a page: "<" is written out so nothing in it can end the script. */
const literal = (value: unknown) => JSON.stringify(value).replace(/</g, '\\u003c')

const diagramPage = (code: string, dark: boolean) =>
  `<style>#d{display:flex;justify-content:center}#d svg{max-width:100%;height:auto}</style><div id="d"></div>` +
  `<script src="${MERMAID}" onerror="document.getElementById('d').textContent=${literal(t('The diagram could not be drawn: the phone is offline.')).replace(/"/g, '&quot;')}"></script>` +
  `<script>if(window.mermaid){mermaid.initialize(Object.assign({startOnLoad:false,securityLevel:"strict"},${literal(DIAGRAM_THEME(dark ? 'dark' : 'light'))}));` +
  `mermaid.render("diagram",${literal(code)}).then(function(r){d.innerHTML=r.svg}).catch(function(){d.textContent=${literal(t('This diagram could not be drawn.'))}})}</script>`

const formulaPage = (tex: string) =>
  `<link rel="stylesheet" href="${KATEX}/katex.min.css"><style>#f{overflow-x:auto;overflow-y:hidden;text-align:center}</style><div id="f"></div>` +
  `<script src="${KATEX}/katex.min.js" onerror="document.getElementById('f').textContent=${literal(tex).replace(/"/g, '&quot;')}"></script>` +
  `<script>if(window.katex)katex.render(${literal(tex)},f,{displayMode:true,throwOnError:false})</script>`

function Diagram({ code, theme, appearance }: { code: string; theme: Theme; appearance: Appearance }) {
  const [source, setSource] = useState(false)
  const html = useMemo(() => diagramPage(code, appearance === 'dark'), [code, appearance])
  return (
    <View style={[styles.code, { backgroundColor: theme.bg, borderColor: theme.border }]}>
      <View style={[styles.codeHead, { borderBottomColor: theme.border, backgroundColor: theme.side }]}>
        <Text style={{ flex: 1, color: theme.faint, fontSize: 12 }}>{t('Diagram')}</Text>
        <Pressable accessibilityRole="button" hitSlop={10} onPress={() => setSource(!source)}>
          <Text style={{ color: theme.muted, fontSize: 13 }}>{source ? t('Diagram') : t('Code')}</Text>
        </Pressable>
        <CopyButton text={code} theme={theme} />
      </View>
      {source ? (
        <SideScroll contentContainerStyle={styles.codeBody}>
          <SelectableText style={[styles.codeText, { color: theme.text }]}>{code}</SelectableText>
        </SideScroll>
      ) : (
        <View style={{ paddingHorizontal: 16, paddingVertical: 8 }}>
          <WebBlock html={html} height={200} />
        </View>
      )}
    </View>
  )
}

/**
 * How replies look, from the app's colours and the message text size chosen in Settings › Appearance
 * (`scale`). What a person wrote (`own`) sits in a bubble, a little tighter, with its code a step back
 * from the bubble, and the people and bots it names in colour.
 */
function look(theme: Theme, scale: number, fontFamily: string | undefined, own: boolean): MarkdownStyle {
  const body = { color: theme.text, fontSize: 16 * scale, lineHeight: (own ? 22 : 23) * scale, marginTop: 0, marginBottom: own ? 8 : 10, ...(fontFamily ? { fontFamily } : {}) }
  const heading = (size: number, marginTop: number, marginBottom: number) => ({ ...body, fontSize: size * scale, lineHeight: Math.round(size * 1.35 * scale), fontWeight: '600', marginTop, marginBottom })
  return {
    paragraph: body,
    h1: heading(20, 10, 6),
    h2: heading(18, 10, 6),
    h3: heading(16, 8, 4),
    h4: heading(16, 8, 4),
    h5: heading(16, 8, 4),
    h6: heading(16, 8, 4),
    strong: { color: theme.text, fontWeight: 'bold' },
    em: { color: theme.text, fontStyle: 'italic' },
    link: { color: theme.text, underline: true },
    linkVariants: {
      [MENTION]: { color: theme.freshText, underline: false },
      [MENTION_ME]: { color: theme.freshText, underline: false, backgroundColor: theme.freshTint },
    },
    code: { fontFamily: MONO, fontSize: 14 * scale, color: theme.text, backgroundColor: own ? theme.bg : theme.bubble, borderColor: 'transparent' },
    // Code in a list item, which the text view draws itself (any other code is a Code block).
    codeBlock: {
      ...body,
      fontFamily: MONO,
      fontSize: 13 * scale,
      lineHeight: 19 * scale,
      marginTop: 6,
      marginBottom: 12,
      padding: 12,
      backgroundColor: own ? theme.bg : theme.side,
      borderColor: theme.border,
      borderWidth: StyleSheet.hairlineWidth,
      borderRadius: 10,
    },
    blockquote: { ...body, color: theme.text, backgroundColor: 'transparent', borderColor: theme.border, borderWidth: 2, gapWidth: 10 },
    list: { ...body, bulletColor: theme.muted, markerColor: theme.muted },
    thematicBreak: { color: theme.border, height: 1, marginTop: 12, marginBottom: 12 },
    // Text in a table is a little smaller, so more of it fits across.
    table: {
      ...body,
      fontSize: 15 * scale,
      lineHeight: 21 * scale,
      marginTop: 6,
      marginBottom: 12,
      headerTextColor: theme.text,
      headerBackgroundColor: theme.side,
      rowEvenBackgroundColor: 'transparent',
      rowOddBackgroundColor: 'transparent',
      borderColor: theme.border,
      borderWidth: StyleSheet.hairlineWidth,
      borderRadius: 10,
      cellPaddingHorizontal: 10,
      cellPaddingVertical: 7,
    },
    taskList: { checkedColor: theme.text, borderColor: theme.muted, checkmarkColor: theme.bg, checkedTextColor: theme.muted },
  }
}

/**
 * A line break in a reply is one, as on the computer (Markdown alone would join the lines). Formulas
 * set apart are drawn as the computer draws them; $…$ in a line stays as written, as a price would.
 */
const FLAGS = { hardSoftBreaks: true, latexMath: false }

/**
 * The text view's own words, in the app's language: its menu's (the iPhone's own Look Up, Translate
 * and Share follow the phone's language) and what VoiceOver says. {n} and {content} are filled in
 * by the text view.
 */
const words = () => ({
  menu: {
    copy: { label: t('Copy') },
    copyAsMarkdown: { label: t('Copy as Markdown') },
    copyImageUrl: { label: t('Copy Image URL'), pluralLabels: { one: t('Copy Image URL'), other: t('Copy Image URLs') } },
  },
  spoken: {
    list: { bulletPoint: t('Bullet point'), nestedBulletPoint: t('Nested bullet point'), orderedItem: t('List item {n}'), nestedOrderedItem: t('Nested list item {n}') },
    blockquote: { quote: t('Quote'), nestedQuote: t('Nested quote') },
    table: { row: t('Row {n}: {content}') },
    rotor: { headings: t('Headings'), links: t('Links'), images: t('Images') },
  },
})

/**
 * Opens a file of the bot's workspace that a reply links to ("files/report.html"). Given by the
 * conversation the reply is in.
 */
export const FileLinks = createContext<((path: string) => void) | null>(null)

/** A person or bot a message names (@Ana); `mine` when it is the reader, or one of the reader's bots. */
export interface Mention {
  text: string
  mine?: boolean
}
/** Mentions are links of their own kind, drawn in colour, that lead nowhere. */
const MENTION = '^openkumi-mention:'
const MENTION_ME = '^openkumi-mention:me:'
/** A mention, written as Markdown: a link to its place in the list, its words kept as they are. */
export const mentionLink = (n: number, mention: Mention) => `[${mention.text.replace(/[\\[\]*_`~<>]/g, '\\$&')}](openkumi-mention:${mention.mine ? 'me:' : ''}${n})`
const mentionAt = (url: string) => Number(/(\d+)$/.exec(url)?.[1] ?? -1)

const NONE: Mention[] = []

/**
 * What a person wrote, with "<" shown as it is where it would begin HTML, which the text view would
 * drop: not in code, nor where a link goes (<https://…>).
 */
function htmlAsText(text: string): string {
  if (!text.includes('<')) return text
  const code = literalRanges(text, true)
  return text.replace(/</g, (lt, at: number) => (text[at - 1] === '\\' || within(code, at) ? lt : '\\<'))
}

/**
 * `live` is for a reply that is still being written; `own` for what a person wrote (the owner's
 * messages, posts in a channel), drawn in their bubble, with the people and bots it names
 * (`mentions`, which stand in `text` as `mentionLink`s).
 */
export const Markdown = memo(function Markdown({ text, live = false, own = false, mentions = NONE }: { text: string; live?: boolean; own?: boolean; mentions?: Mention[] }) {
  const theme = useTheme()
  const appearance = useAppearance()
  const scale = useTextScale()
  const font = useMessageFont()
  const style = useMemo(() => look(theme, scale, font, own), [theme, scale, font, own])
  // The language is chosen before the app draws anything; changing it starts the app again.
  const { menu, spoken } = useMemo(words, [])
  // Code is drawn here, to be selected a line or a word at a time (the text view's own can only be
  // copied whole). While a reply is being written, its diagrams and formulas wait until it is done.
  const renderers = useMemo<MarkdownRenderers>(
    () => ({
      code: ({ language, code }: MarkdownCodeBlock) => {
        const lang = language.toLowerCase()
        if (!live && lang === 'mermaid') return <Diagram code={code} theme={theme} appearance={appearance} />
        if (!live && lang === 'math') return <View style={{ marginVertical: 4 }}><WebBlock html={formulaPage(code)} height={60} /></View>
        return <Code lang={lang} code={code} theme={theme} appearance={appearance} scale={scale} plain={live} inset={own} />
      },
    }),
    [live, theme, appearance, scale, own],
  )
  const openFile = useContext(FileLinks)
  // A link to one of the bot's files opens it here; any other link opens in Safari. A link to a
  // file where there are no files to open (a superpower's own) has nowhere to go, and stays text.
  const press = useCallback(
    ({ url }: { url: string }) => {
      if (url.startsWith('openkumi-mention:')) return
      const path = openFile ? workspaceLink(url) : null
      if (path) openFile!(path)
      else if (/^[a-z][a-z0-9+.-]*:/i.test(url)) void Linking.openURL(url)
    },
    [openFile],
  )
  // Held, a link offers to open it (as a tap does) or copy where it goes. iOS's own menu would open
  // a link to one of the bot's files outside the conversation. A link to a file, where there are no
  // files to open, can only be copied. (Of the patterns a link matches, the longer one wins.)
  const linkMenu = useMemo(() => {
    const open = { text: t('Open link'), onPress: press }
    const copyLink = { text: t('Copy link'), onPress: ({ url }: { url: string }) => void copy(url) }
    // A mention leads nowhere: held, it offers its name to copy.
    const copyName = { text: t('Copy'), onPress: ({ url }: { url: string }) => void copy(mentions[mentionAt(url)]?.text ?? '') }
    return { '.': openFile ? [open, copyLink] : [copyLink], '^[A-Za-z][A-Za-z0-9+.-]*:': [open, copyLink], [MENTION]: [copyName] }
  }, [press, openFile, mentions])
  return (
    <EnrichedMarkdownText
      flavor="github"
      markdown={fenceMath(own ? htmlAsText(text) : text)}
      markdownStyle={style}
      md4cFlags={FLAGS}
      renderers={renderers}
      onLinkPress={press}
      linkContextMenuItems={linkMenu}
      // A reply's "- [ ]" is what the bot wrote, not a list to tick here.
      enableTaskListItemToggle={false}
      // The last paragraph keeps its margin, as the places replies sit in expect; a bubble ends with its words.
      allowTrailingMargin={!own}
      selectionMenuConfig={menu}
      accessibilityLabels={spoken}
    />
  )
})

const styles = StyleSheet.create({
  code: { marginVertical: 6, borderWidth: StyleSheet.hairlineWidth, borderRadius: 10, overflow: 'hidden' },
  codeHead: { flexDirection: 'row', alignItems: 'center', gap: 16, height: 34, paddingHorizontal: 12, borderBottomWidth: StyleSheet.hairlineWidth },
  codeBody: { paddingHorizontal: 12, paddingVertical: 10 },
  codeText: { fontFamily: MONO, fontSize: 13, lineHeight: 19 },
})
