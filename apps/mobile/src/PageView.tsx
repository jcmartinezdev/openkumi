// The web view reports its height. Chat links open in the phone's browser. Saved artifacts
// can request a native editor, where the user reviews and saves changes.
import type { RecordRequest } from '@openkumi/client/artifacts'
import { type ReactNode, useMemo, useRef, useState } from 'react'
import { Linking, Pressable, StyleSheet, Text, View } from 'react-native'
import { WebView, type WebViewMessageEvent } from 'react-native-webview'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import type { ShouldStartLoadRequest } from 'react-native-webview/lib/WebViewTypes'
import { PAGE_MAX_HEIGHT, boxed, pageDocument, pageHeight, readPageMessage } from '@openkumi/client/page'
import { t } from '@openkumi/client/i18n'
import { Glyph } from './icons'
import { PageModal } from './PageModal'
import { ANDROID } from './platform'
import { useAppearance, useTheme } from './theme'

/** How long after a finger was last on a page it may say that a link was tapped, on Android. */
const TAPPED = 1000

/**
 * The page is the only thing a view shows. A link that was tapped opens in the phone's browser; a
 * page cannot go anywhere by itself. Android's web view does not say whether a link was tapped, so
 * there the page says it (`tapped`).
 */
function stay(request: ShouldStartLoadRequest) {
  if (/^(about|data|blob):/.test(request.url)) return true
  if (!ANDROID && /^https?:/.test(request.url) && request.navigationType === 'click') void Linking.openURL(request.url)
  return false
}

/**
 * Opens a link a page says was tapped, on Android. A script of the page's own could say so too, so
 * a finger must just have been on it. The app hears of that a moment after the page speaks.
 */
function tapped(url: string, touched: { current: number }) {
  setTimeout(() => Date.now() - touched.current < TAPPED && void Linking.openURL(url), 100)
}

function Web({ html, fit, onHeight, artifact = false, onRecord }: { artifact?: boolean; onRecord?: (request: RecordRequest) => void; html: string; fit: boolean; onHeight?: (height: number) => void }) {
  const theme = useTheme()
  const appearance = useAppearance()
  const source = useMemo(() => {
    // An artifact shows private things and has no business on the network. Android's web view lets a
    // page go elsewhere when the app takes long to say it may not (it gives up after a quarter of a
    // second), so there it is in a frame that cannot.
    const page = pageDocument(html, appearance, artifact)
    return { html: artifact && ANDROID ? boxed(page) : page }
  }, [html, appearance, artifact])
  /** When a finger was last taken off the page. */
  const touched = useRef<number>(0)
  const message = (e: WebViewMessageEvent) => {
    const m = readPageMessage(e.nativeEvent.data)
    if (artifact && m?.kind === 'record') onRecord?.(m.request)
    if (ANDROID && !artifact && m?.kind === 'open') tapped(m.url, touched)
    if (m?.kind === 'size') onHeight?.(m.height)
  }
  return (
    <WebView
      source={source}
      originWhitelist={['*']}
      onMessage={message}
      onShouldStartLoadWithRequest={artifact ? (request) => request.url === 'about:blank' : stay}
      onOpenWindow={artifact ? () => {} : undefined}
      onTouchEnd={() => { touched.current = Date.now() }}
      incognito={artifact}
      setSupportMultipleWindows={false}
      // In the conversation the page is as tall as it is, so the conversation does the scrolling.
      scrollEnabled={!fit}
      bounces={!fit}
      showsVerticalScrollIndicator={!fit}
      showsHorizontalScrollIndicator={false}
      contentInsetAdjustmentBehavior="never"
      automaticallyAdjustContentInsets={false}
      allowsLinkPreview={false}
      allowsInlineMediaPlayback
      style={{ flex: 1, backgroundColor: theme.bg }}
    />
  )
}

/** A page in the conversation, fitted to its height, with a button to open it full screen. */
export function PageView({ title, html, height, artifact, onRecord }: { artifact?: boolean; onRecord?: (request: RecordRequest) => void; title: string; html: string; height: number }) {
  const theme = useTheme()
  const [measured, setMeasured] = useState<number | null>(null)
  const [full, setFull] = useState(false)
  // UIKit must finish dismissing the full-screen sheet before presenting the editor.
  const pending = useRef<RecordRequest | undefined>(undefined)
  function openEditor() {
    const request = pending.current
    pending.current = undefined
    if (request) onRecord?.(request)
  }
  return (
    <View style={styles.page} accessibilityLabel={title}>
      <View style={{ height: pageHeight(measured ?? height) }}>
        <Web artifact={artifact} onRecord={onRecord} html={html} fit onHeight={setMeasured} />
      </View>
      {measured !== null && measured > PAGE_MAX_HEIGHT && <Text style={[styles.more, { color: theme.faint }]}>{t('The page goes on. Open it to see all of it.')}</Text>}
      <Pressable accessibilityRole="button" accessibilityLabel={t('Open {title} full screen', { title })} hitSlop={8} onPress={() => setFull(true)} style={[styles.open, { backgroundColor: theme.raised, borderColor: theme.border }]}>
        {/* Android's font has the arrow too small to see. */}
        {ANDROID ? <Glyph name="expand" size={15} color={theme.muted} /> : <Text style={{ color: theme.muted, fontSize: 15, lineHeight: 18 }}>⤢</Text>}
      </Pressable>
      <Sheet title={title} visible={full} close={() => setFull(false)} onDismiss={openEditor}>
        <Web artifact={artifact} onRecord={request => {
          if (!full || pending.current) return
          pending.current = request
          setFull(false)
          if (ANDROID) openEditor()
        }} html={html} fit={false} />
      </Sheet>
    </View>
  )
}

/**
 * Something shown over the conversation, with its title and Done. One where something is changed
 * has Cancel too (`cancel`), which leaves without the change, and its Done can wait (`ready`).
 */
export function Sheet({ title, visible, close, onDismiss, cancel, ready = true, children }: { title: string; visible: boolean; close: () => void; onDismiss?: () => void; cancel?: () => void; ready?: boolean; children: ReactNode }) {
  const theme = useTheme()
  const insets = useSafeAreaInsets()
  return (
    <PageModal visible={visible} background={theme.bg} close={close} onDismiss={onDismiss}>
      <View style={[styles.sheet, { backgroundColor: theme.bg }, ANDROID && { paddingBottom: insets.bottom }]}>
        <View style={[styles.sheetHead, { borderBottomColor: theme.border }]}>
          {cancel && (
            <Pressable accessibilityRole="button" hitSlop={12} onPress={cancel}>
              <Text style={{ color: theme.text, fontSize: 16 }}>{t('Cancel')}</Text>
            </Pressable>
          )}
          <Text style={[styles.sheetTitle, { color: theme.text }, cancel ? { textAlign: 'center' } : null]} numberOfLines={1}>{title}</Text>
          <Pressable accessibilityRole="button" accessibilityState={{ disabled: !ready }} disabled={!ready} hitSlop={12} onPress={close}>
            <Text style={{ color: theme.text, fontSize: 16, fontWeight: '600', opacity: ready ? 1 : 0.35 }}>{t('Done')}</Text>
          </Pressable>
        </View>
        {children}
      </View>
    </PageModal>
  )
}

/** A page a bot saved as a file, full screen. */
export function PageSheet({ title, html, close }: { title: string; html: string; close: () => void }) {
  return (
    <Sheet title={title} visible close={close}>
      <Web html={html} fit={false} />
    </Sheet>
  )
}

/** Something drawn by a script in a web view (a diagram, a formula), fitted to its height. */
export function WebBlock({ html, height }: { html: string; height: number }) {
  const [measured, setMeasured] = useState<number | null>(null)
  return (
    <View style={{ height: pageHeight(measured ?? height), marginHorizontal: -8 }}>
      <Web html={html} fit onHeight={setMeasured} />
    </View>
  )
}

const styles = StyleSheet.create({
  // The page keeps a margin of 8 of its own, so it reaches 8 past the text on each side to line up with it.
  page: { marginHorizontal: -8, marginVertical: 6 },
  more: { fontSize: 12, paddingHorizontal: 8, paddingTop: 4 },
  open: { position: 'absolute', top: 6, right: 6, width: 30, height: 30, borderRadius: 8, borderWidth: StyleSheet.hairlineWidth, alignItems: 'center', justifyContent: 'center' },
  sheet: { flex: 1 },
  sheetHead: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 18, height: 54, borderBottomWidth: StyleSheet.hairlineWidth },
  sheetTitle: { flex: 1, fontSize: 16, fontWeight: '600' },
})
