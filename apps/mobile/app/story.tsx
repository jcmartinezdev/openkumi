// A month with your bots, told a page at a time over the whole screen: who did the most, who asked
// whom for help, when you wrote most, and a picture to share at the end. What is in it is worked
// out on the phone (@openkumi/client/story) from what Stats shows; the pages are in
// src/StoryPages.tsx. It is opened from Stats, and from Today in the first week of a month
// (src/StoryCard.tsx). Pages turn with a swipe or the buttons, and never by themselves.
import { useEffect, useRef, useState } from 'react'
import { AccessibilityInfo, ActivityIndicator, Pressable, ScrollView, type ScrollViewInstance, StyleSheet, Text, View, type ViewInstance, useWindowDimensions } from 'react-native'
import { Stack, useRouter } from 'expo-router'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { useStory } from '@openkumi/client/story'
import { useStore } from '@openkumi/client/store'
import { luminance } from '@openkumi/client/themes'
import { t } from '@openkumi/client/i18n'
import { Glyph } from '../src/icons'
import { useReduceMotion } from '../src/platform'
import { usePrefs } from '../src/prefs'
import { SharePage, StoryPage, aboutOf, dressOf } from '../src/StoryPages'
import { monthName, sawStory } from '../src/storyWords'
import { useAppearance, useTheme } from '../src/theme'
import { ToastHost } from '../src/Toast'

export default function StoryScreen() {
  const theme = useTheme()
  const dark = useAppearance() === 'dark'
  const router = useRouter()
  const insets = useSafeAreaInsets()
  const { width } = useWindowDimensions()
  // What is shown first stays: a story does not change while it is read.
  const found = useStory()
  const first = useRef(found)
  first.current ??= found
  const story = first.current
  const database = useStore((s) => s.database)
  const [at, setAt] = useState(0)
  const pager = useRef<ScrollViewInstance>(null)
  const heads = useRef(new Map<number, ViewInstance>()).current
  const less = useReduceMotion()
  const motion = usePrefs().motion
  const still = motion ? less : true

  useEffect(() => {
    if (story) sawStory(database, story)
  }, [!story])
  // On a tablet turned on its side the pages are as wide as it is now.
  useEffect(() => pager.current?.scrollTo({ x: at * width, animated: false }), [width])

  const pages = story?.pages ?? []
  const count = pages.length + 1
  const go = (to: number) => {
    setAt(to)
    pager.current?.scrollTo({ x: to * width, animated: still === false })
    // Read from the top of the page it turned to, once that is there.
    setTimeout(() => {
      const head = heads.get(to)
      if (head) AccessibilityInfo.sendAccessibilityEvent(head, 'focus')
    }, 450)
  }
  const dressAt = (i: number) => {
    const page = pages[i]
    return dressOf(page?.kind ?? 'card', theme, dark, page && story!.bots.find((bot) => bot.id === aboutOf(page)))
  }
  const dress = story ? dressAt(at) : { back: theme.bg, ink: theme.text, loud: theme.text, quiet: theme.bubble }
  const close = (
    <Pressable accessibilityRole="button" accessibilityLabel={t('Close')} hitSlop={10} style={({ pressed }) => [styles.close, { backgroundColor: dress.quiet, opacity: pressed ? 0.6 : 1 }]} onPress={() => router.back()}>
      <Glyph name="x" size={17} color={dress.ink} weight={2.4} />
    </Pressable>
  )

  return (
    <View style={{ flex: 1, backgroundColor: dress.back }} onAccessibilityEscape={() => router.back()}>
      <Stack.Screen options={{ statusBarStyle: luminance(dress.back.slice(0, 7)) > 0.3 ? 'dark' : 'light' }} />
      <View style={[styles.top, { paddingTop: Math.max(insets.top, 14) }]}>
        <View style={{ flex: 1, gap: 9 }}>
          {!!story && (
            <>
              <View style={styles.steps} accessible accessibilityLabel={t('Page {page} of {count}', { page: at + 1, count })}>
                {Array.from({ length: count }, (_, i) => <View key={i} style={[styles.step, { backgroundColor: i <= at ? dress.ink : dress.quiet }]} />)}
              </View>
              <Text maxFontSizeMultiplier={1.4} style={{ color: dress.ink, fontSize: 14, fontWeight: '700', opacity: at ? 0.8 : 0 }} accessibilityElementsHidden importantForAccessibility="no">{monthName(story)}</Text>
            </>
          )}
        </View>
        {close}
      </View>
      {!story ? (
        <View style={styles.none}>
          {story === undefined ? <ActivityIndicator color={theme.muted} /> : <Text style={{ color: theme.muted, fontSize: 16, lineHeight: 23, textAlign: 'center' }}>{t('There is not enough to tell about your month yet. Come back once you and your bots have done more together.')}</Text>}
        </View>
      ) : (
        <>
          <ScrollView
            ref={pager}
            horizontal
            pagingEnabled
            showsHorizontalScrollIndicator={false}
            scrollEventThrottle={32}
            onMomentumScrollEnd={(e) => setAt(Math.max(0, Math.min(count - 1, Math.round(e.nativeEvent.contentOffset.x / width))))}
          >
            {Array.from({ length: count }, (_, i) => {
              const page = pages[i]
              const own = dressAt(i)
              const current = i === at
              return (
                // Only the page on screen is read out, and only those beside it are drawn.
                <View
                  key={page?.kind ?? 'card'}
                  ref={(view) => void (view ? heads.set(i, view) : heads.delete(i))}
                  style={{ width, backgroundColor: own.back }}
                  accessibilityElementsHidden={!current}
                  importantForAccessibility={current ? 'auto' : 'no-hide-descendants'}
                >
                  {Math.abs(i - at) < 2 && (
                    <ScrollView alwaysBounceVertical={false} contentContainerStyle={styles.page}>
                      {page ? <StoryPage story={story} page={page} dress={own} current={current} still={still} /> : <SharePage story={story} dress={own} current={current} />}
                    </ScrollView>
                  )}
                </View>
              )
            })}
          </ScrollView>
          <View style={[styles.foot, { paddingBottom: Math.max(insets.bottom, 14) }]}>
            {at > 0 ? (
              <Pressable accessibilityRole="button" accessibilityLabel={t('Back')} hitSlop={6} style={({ pressed }) => [styles.back, { backgroundColor: dress.quiet, opacity: pressed ? 0.6 : 1 }]} onPress={() => go(at - 1)}>
                <View style={{ transform: [{ rotate: '180deg' }] }}><Glyph name="chevron" size={20} color={dress.ink} weight={2.4} /></View>
              </Pressable>
            ) : <View />}
            <Pressable accessibilityRole="button" style={({ pressed }) => [styles.next, { backgroundColor: dress.loud, opacity: pressed ? 0.7 : 1 }]} onPress={() => (at < count - 1 ? go(at + 1) : router.back())}>
              <Text maxFontSizeMultiplier={1.6} style={{ color: dress.back, fontSize: 17, fontWeight: '700' }}>{at < count - 1 ? t('Next') : t('Done')}</Text>
            </Pressable>
          </View>
        </>
      )}
      {/* This screen is over the app's own, and what is said at its top would be behind it. */}
      <ToastHost below={8} />
    </View>
  )
}

const styles = StyleSheet.create({
  top: { flexDirection: 'row', alignItems: 'flex-start', gap: 14, paddingHorizontal: 20, paddingBottom: 6 },
  steps: { flexDirection: 'row', gap: 4, paddingTop: 14 },
  step: { flex: 1, height: 4, borderRadius: 2 },
  close: { width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center' },
  none: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 36 },
  // A tablet's page is no wider than is easily read.
  page: { flexGrow: 1, width: '100%', maxWidth: 560, alignSelf: 'center', paddingHorizontal: 22, paddingTop: 8, paddingBottom: 24, gap: 20 },
  foot: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 20, paddingTop: 10 },
  back: { width: 50, height: 50, borderRadius: 25, alignItems: 'center', justifyContent: 'center' },
  next: { minHeight: 50, minWidth: 132, borderRadius: 25, paddingHorizontal: 26, alignItems: 'center', justifyContent: 'center' },
})
