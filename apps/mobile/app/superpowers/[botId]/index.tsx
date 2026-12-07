// Every superpower there is, for one bot: to browse by what it is for, or to search, as on the
// computer. One the bot has says how it stands; each opens on its own page, which activates it for
// this bot. A superpower is in every group it belongs to; a search lists each once, from every
// group, as the model picker's search does. Beside the groups, Active lists only the ones the bot
// has, those that need its owner first. Reached from the bot's settings, which list only the ones it
// has, and from a group on a superpower's page, which opens the catalog on that group.
import { Fragment, useEffect, useRef, useState } from 'react'
import { ActivityIndicator, Keyboard, Pressable, ScrollView, type ScrollViewInstance, StyleSheet, Text, TextInput, type TextInputInstance, View } from 'react-native'
import { useLocalSearchParams, useRouter } from 'expo-router'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { Canvas, LinearGradient, Rect, vec } from '@shopify/react-native-skia'
import type { Superpower } from '@openkumi/shared'
import { useBotId } from '@openkumi/client/bots'
import { ACTIVE, activeList, matches, searchWords } from '@openkumi/client/superpowers'
import { useStore, useSuperpowers } from '@openkumi/client/store'
import { t, tx } from '@openkumi/client/i18n'
import { Glyph } from '../../../src/icons'
import { PowerRow } from '../../../src/PowerUi'
import { ScreenTitle } from '../../../src/ScreenTitle'
import { ICON_INSET, Note, Section } from '../../../src/SettingsUi'
import { check, standingOf, useStatuses } from '../../../src/superpowers'
import { useTheme } from '../../../src/theme'

export default function Catalog() {
  const theme = useTheme()
  const router = useRouter()
  const insets = useSafeAreaInsets()
  const { botId: given, group, at } = useLocalSearchParams<{ botId: string; group?: string; at?: string }>()
  // Its id may change while this is open: the screen goes on with the bot.
  const botId = useBotId(given)
  const bot = useStore((s) => s.bots.find((b) => b.id === botId))
  // Fetched as the screen opens: the catalog is not sent with the rest.
  const { superpowers: powers, categories: listed, loaded } = useSuperpowers()
  const statuses = useStatuses(botId)
  const [query, setQuery] = useState('')
  const [category, setCategory] = useState(group ?? '')
  const [focused, setFocused] = useState(false)
  const field = useRef<TextInputInstance>(null)
  const list = useRef<ScrollViewInstance>(null)
  const chips = useRef<ScrollViewInstance>(null)
  /** Where each group's chip is along its row, and whether the chosen one still has to be brought into sight. */
  const chipAt = useRef(new Map<string, number>())
  const reveal = useRef(!!group)
  const showChip = (x: number) => chips.current?.scrollTo({ x: Math.max(0, x - 16), animated: false })
  useEffect(() => void check(botId).catch(() => {}), [botId])
  // Opened again on a group, from a superpower's page: that group, nothing searched.
  useEffect(() => {
    if (!group) return
    setCategory(group)
    setQuery('')
    field.current?.blur()
    list.current?.scrollTo({ y: 0, animated: false })
    const x = chipAt.current.get(group)
    if (x === undefined) reveal.current = true
    else showChip(x)
  }, [group, at])
  if (!bot) return null

  const categories = listed.length ? listed : [...new Set(powers.flatMap((p) => p.categories))]
  const words = searchWords(query)
  const searching = words.length > 0
  // Ordered by what each row says, which while it reconnects is the last word it settled on.
  const active = activeList(powers, (p) => bot.superpowers.includes(p.id), (p) => standingOf(bot.id, p, statuses?.[p.id]).tone === 'bad')
  // Active, once the bot has none, shows them all again.
  const shown = category === ACTIVE ? (active.length ? ACTIVE : '') : category && categories.includes(category) ? category : ''
  const groups: [title: string, powers: Superpower[]][] = searching
    ? [[t('{count, plural, other {# found · searching all groups}}', { count: powers.filter((p) => matches(p, words)).length }), powers.filter((p) => matches(p, words))]]
    : shown === ACTIVE
      ? [[tx('catalog section: the superpowers a bot has', 'Active for {name}', { name: bot.name }), active]]
      : (shown ? [shown] : categories).map((c) => [c, powers.filter((p) => p.categories.includes(c))])
  const chipList: [id: string, label: string, n: number][] = [
    ['', tx('catalog filter: every superpower', 'All'), powers.length],
    ...(active.length ? [[ACTIVE, tx('catalog filter: the active superpowers', 'Active'), active.length] as [string, string, number]] : []),
    ...categories.map((c): [string, string, number] => [c, c, powers.filter((p) => p.categories.includes(c)).length]),
  ]
  // Ones in no listed group would otherwise not be shown at all.
  const loose = powers.filter((p) => !p.categories.some((c) => categories.includes(c)))
  if (!searching && !shown && loose.length) groups.push([tx('group of superpowers in no other group', 'More'), loose])
  const open = (power: Superpower) => {
    Keyboard.dismiss()
    router.push({ pathname: '/superpowers/[botId]/[id]', params: { botId: bot.id, id: power.id } })
  }
  const cancel = () => (setQuery(''), field.current?.blur())

  return (
    <>
      <ScreenTitle title={t('Superpowers')} subtitle={bot.name} />
      <View style={[styles.top, { backgroundColor: theme.bg, borderBottomColor: theme.border }]}>
        <View style={styles.searchLine}>
          <View style={[styles.search, { backgroundColor: theme.bubble }]}>
            <Glyph name="search" size={16} color={theme.faint} />
            <TextInput
              ref={field}
              accessibilityLabel={t('Search superpowers')}
              style={[styles.searchInput, { color: theme.text }]}
              value={query}
              onChangeText={setQuery}
              onFocus={() => setFocused(true)}
              onBlur={() => setFocused(false)}
              placeholder={loaded ? t('Search {count} superpowers', { count: powers.length }) : t('Search superpowers')}
              placeholderTextColor={theme.faint}
              autoCapitalize="none"
              autoCorrect={false}
              clearButtonMode="while-editing"
              returnKeyType="search"
            />
          </View>
          {(focused || searching) && (
            <Pressable accessibilityRole="button" hitSlop={10} onPress={cancel}>
              <Text style={{ color: theme.text, fontSize: 16.5, fontWeight: '500' }}>{t('Cancel')}</Text>
            </Pressable>
          )}
        </View>
        {/* While searching, the search covers every group, so the groups step aside. */}
        {!searching && (
          <View>
            <ScrollView ref={chips} horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips} accessibilityRole="tablist">
              {chipList.map(([id, label, n]) => (
                <Fragment key={id || 'all'}>
                  <Pressable
                    accessibilityRole="tab"
                    accessibilityState={{ selected: shown === id }}
                    accessibilityLabel={`${label}, ${n}`}
                    hitSlop={{ top: 5, bottom: 5 }}
                    style={[styles.chip, { backgroundColor: shown === id ? theme.primary : theme.bubble }]}
                    onPress={() => (setCategory(id), list.current?.scrollTo({ y: 0, animated: false }))}
                    onLayout={(e) => {
                      chipAt.current.set(id, e.nativeEvent.layout.x)
                      if (reveal.current && id === shown) (reveal.current = false), showChip(e.nativeEvent.layout.x)
                    }}
                  >
                    {/* The same mark as the line under one the bot has. */}
                    {id === ACTIVE && <Glyph name="check" size={13} color={shown === id ? theme.onPrimary : theme.okText} weight={2.6} />}
                    <Text style={{ color: shown === id ? theme.onPrimary : theme.text, fontSize: 14.5, fontWeight: '500' }}>
                      {label} <Text style={{ color: shown === id ? theme.onPrimary : theme.faint, opacity: shown === id ? 0.6 : 1, fontWeight: '400' }}>{n}</Text>
                    </Text>
                  </Pressable>
                  {id === ACTIVE && <View style={[styles.chipLine, { backgroundColor: theme.border }]} />}
                </Fragment>
              ))}
            </ScrollView>
            <Fade color={theme.bg} />
          </View>
        )}
      </View>

      <ScrollView
        ref={list}
        style={{ flex: 1, backgroundColor: theme.group }}
        contentContainerStyle={[styles.page, { paddingBottom: Math.max(insets.bottom, 16) + 24 }]}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        automaticallyAdjustKeyboardInsets
      >
        {!searching && <Note>{t('What {name} can do beyond its own tools. Only you can activate one; the bot cannot.', { name: bot.name })}</Note>}
        {groups.filter(([, list]) => list.length).map(([title, list]) => (
          <Section key={title} title={title} inset={ICON_INSET}>
            {list.map((power) => (
              <PowerRow
                key={power.id}
                power={power}
                standing={bot.superpowers.includes(power.id) ? standingOf(bot.id, power, statuses?.[power.id]) : undefined}
                words={words}
                onPress={() => open(power)}
              />
            ))}
          </Section>
        ))}
        {/* Not while the catalog is on its way: nothing is there to match yet. */}
        {searching && loaded && !groups[0][1].length && (
          <View style={styles.empty}>
            <Text style={[styles.emptyTitle, { color: theme.text }]}>{t('No superpowers match “{query}”', { query: query.trim() })}</Text>
            <Text style={[styles.emptyText, { color: theme.muted }]}>{t('Search looks in names, what each is for, groups and what it can do.')}</Text>
            <Pressable accessibilityRole="button" hitSlop={12} onPress={cancel}>
              <Text style={[styles.emptyAction, { color: theme.text }]}>{t('Clear search')}</Text>
            </Pressable>
          </View>
        )}
        {!loaded && !powers.length && <ActivityIndicator style={styles.loading} color={theme.faint} accessibilityLabel={t('Loading superpowers')} />}
        {loaded && !powers.length && <Note>{t('There are no superpowers in this version of OpenKumi.')}</Note>}
      </ScrollView>
    </>
  )
}

/** The end of the row of groups fades out, so it shows there is more of it to the side. */
function Fade({ color }: { color: string }) {
  return (
    <Canvas pointerEvents="none" style={styles.fade}>
      <Rect x={0} y={0} width={36} height={54}>
        <LinearGradient start={vec(0, 0)} end={vec(36, 0)} colors={[`${color}00`, color]} />
      </Rect>
    </Canvas>
  )
}

const styles = StyleSheet.create({
  top: { paddingTop: 2, borderBottomWidth: StyleSheet.hairlineWidth },
  loading: { marginTop: 32 },
  searchLine: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingBottom: 10 },
  search: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 8, height: 38, paddingHorizontal: 10, borderRadius: 11 },
  searchInput: { flex: 1, height: 38, fontSize: 16 },
  chips: { gap: 8, paddingHorizontal: 16, paddingTop: 0, paddingBottom: 10 },
  chip: { flexDirection: 'row', alignItems: 'center', gap: 5, height: 34, paddingHorizontal: 13, borderRadius: 17 },
  chipLine: { width: 1, height: 18, alignSelf: 'center' },
  fade: { position: 'absolute', top: 0, right: 0, width: 36, height: 54 },
  page: { paddingHorizontal: 16, paddingTop: 14, gap: 26 },
  empty: { alignItems: 'center', gap: 6, paddingTop: 48, paddingHorizontal: 24 },
  emptyTitle: { fontSize: 17, fontWeight: '600', textAlign: 'center' },
  emptyText: { fontSize: 14.5, lineHeight: 20, textAlign: 'center' },
  emptyAction: { fontSize: 15, fontWeight: '600', marginTop: 6, textDecorationLine: 'underline' },
})
