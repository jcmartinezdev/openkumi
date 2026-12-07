// Replies as they are drawn on the phone: Markdown in the iPhone's own text views, so the words
// can be selected where they are, a part or all of them, with handles, Copy, Look Up and Translate,
// as anywhere else on the iPhone. Code is coloured as on the computer, with a button to copy it and
// a way to wrap its lines; tables scroll sideways; ```mermaid diagrams and formulas are drawn in a
// web view.
import { createContext, memo, useCallback, useContext, useMemo, useState } from 'react'
import { Linking, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native'
import { EnrichedMarkdownText, type MarkdownCodeBlock, type MarkdownRenderers, type MarkdownStyle } from 'react-native-enriched-markdown'
import * as Clipboard from 'expo-clipboard'
import * as Haptics from 'expo-haptics'
import { CODE_COLORS } from '@openkumi/client/highlight'
import { fenceMath, workspaceLink } from '@openkumi/client/markdown'
import { DIAGRAM_THEME } from '@openkumi/client/page'
import { t } from '@openkumi/client/i18n'
import { WebBlock } from './PageView'
import { useTextScale } from './prefs'
import { type Theme, useAppearance, useTheme } from './theme'

type Appearance = 'light' | 'dark'

const MONO = 'Menlo'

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
        <ScrollView horizontal contentContainerStyle={styles.codeBody}>
          <Text selectable style={[styles.codeText, { color: theme.text }]}>{code}</Text>
        </ScrollView>
      ) : (
        <View style={{ paddingHorizontal: 16, paddingVertical: 8 }}>
          <WebBlock html={html} height={200} />
        </View>
      )}
    </View>
  )
}

/** How replies look, from the app's colours and the message text size chosen in Settings › Appearance (`scale`). */
function look(theme: Theme, appearance: Appearance, scale: number): MarkdownStyle {
  const colors = CODE_COLORS[appearance]
  const body = { color: theme.text, fontSize: 16 * scale, lineHeight: 23 * scale, marginTop: 0, marginBottom: 10 }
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
    code: { fontFamily: MONO, fontSize: 14 * scale, color: theme.text, backgroundColor: theme.bubble, borderColor: 'transparent' },
    codeBlock: {
      ...body,
      fontFamily: MONO,
      fontSize: 13 * scale,
      lineHeight: 19 * scale,
      marginTop: 6,
      marginBottom: 12,
      padding: 12,
      backgroundColor: theme.side,
      borderColor: theme.border,
      borderWidth: StyleSheet.hairlineWidth,
      borderRadius: 10,
      // The kinds highlight.js gives the computer's code, in the same colours.
      syntaxColors: { keyword: colors.keyword, string: colors.string, number: colors.number, constant: colors.number, comment: colors.comment, function: colors.title, type: colors.type, property: colors.attr, attribute: colors.attr, tag: colors.tag },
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
 * and Share follow the phone's language) and what VoiceOver says. {n}, {content} and {speech} are
 * filled in by the text view.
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
    math: { equation: t('Formula: {speech}') },
    codeBlock: { wrap: t('Wrap lines'), unwrap: t('Stop wrapping lines') },
    rotor: { headings: t('Headings'), links: t('Links'), images: t('Images') },
  },
})

/**
 * Opens a file of the bot's workspace that a reply links to ("files/report.html"). Given by the
 * conversation the reply is in.
 */
export const FileLinks = createContext<((path: string) => void) | null>(null)

/** `live` is for a reply that is still being written. */
export const Markdown = memo(function Markdown({ text, live = false }: { text: string; live?: boolean }) {
  const theme = useTheme()
  const appearance = useAppearance()
  const scale = useTextScale()
  const style = useMemo(() => look(theme, appearance, scale), [theme, appearance, scale])
  // The language is chosen before the app draws anything; changing it starts the app again.
  const { menu, spoken } = useMemo(words, [])
  // Diagrams and formulas are drawn in a web view, once the reply is done; any other code is the text view's own.
  const renderers = useMemo<MarkdownRenderers>(
    () => ({
      code: ({ language, code, isComplete }: MarkdownCodeBlock) => {
        const lang = language.toLowerCase()
        if (live || !isComplete) return undefined
        if (lang === 'mermaid') return <Diagram code={code} theme={theme} appearance={appearance} />
        if (lang === 'math') return <View style={{ marginVertical: 4 }}><WebBlock html={formulaPage(code)} height={60} /></View>
        return undefined
      },
    }),
    [live, theme, appearance],
  )
  const openFile = useContext(FileLinks)
  // A link to one of the bot's files opens it here; any other link opens in Safari. A link to a
  // file where there are no files to open (a superpower's own) has nowhere to go, and stays text.
  const press = useCallback(
    ({ url }: { url: string }) => {
      const path = openFile ? workspaceLink(url) : null
      if (path) openFile!(path)
      else if (/^[a-z][a-z0-9+.-]*:/i.test(url)) void Linking.openURL(url)
    },
    [openFile],
  )
  return (
    <EnrichedMarkdownText
      flavor="github"
      markdown={fenceMath(text)}
      markdownStyle={style}
      md4cFlags={FLAGS}
      renderers={renderers}
      onLinkPress={press}
      // A reply's "- [ ]" is what the bot wrote, not a list to tick here.
      enableTaskListItemToggle={false}
      // The last paragraph keeps its margin, as the places replies sit in expect.
      allowTrailingMargin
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
