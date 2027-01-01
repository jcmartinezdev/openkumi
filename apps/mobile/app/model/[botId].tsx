// Choosing what a bot runs on: the phone's version of the computer's model picker, opened from the
// composer as a sheet. The providers are along the top and the models of the one picked are below
// them, each with what it is for; the bot's own model opens up to show its reasoning levels. Typing
// searches the models of every provider, and picking a model of another provider moves the bot to
// that provider. Each choice is saved at once and the sheet stays open, so a model and its
// reasoning can be picked in one go. Opened from an automation's form (with `for`), it chooses what
// that automation's runs work on instead: nothing about the bot changes, the choice goes into
// the form, for the form's Save, and the first choice is to run on whatever the bot runs on. Opened
// because the bot's own model is gone (with `another`), it starts at a provider that is ready.
import { type ReactNode, useEffect, useRef, useState } from 'react'
import { ActivityIndicator, Alert, type LayoutChangeEvent, Pressable, ScrollView, type ScrollViewInstance, StyleSheet, Text, TextInput, View } from 'react-native'
import { useLocalSearchParams, useRouter } from 'expo-router'
import * as Haptics from 'expo-haptics'
import type { Bot, Effort, ModelInfo, RunsOn } from '@openkumi/shared'
import { useBotId } from '@openkumi/client/bots'
import { type Choice, EFFORT_LABEL, choicesOf, effortsOf, loadModels, modelOf, switchTo, useModelLists } from '@openkumi/client/models'
import { api, useStore } from '@openkumi/client/store'
import { toggleFavorite, useFavorites } from '../../src/favorites'
import { handedOver } from '../../src/handoff'
import { Glyph, ProviderIcon } from '../../src/icons'
import { type Theme, useTheme } from '../../src/theme'
import { t, tx } from '@openkumi/client/i18n'

export default function ModelSheet() {
  const theme = useTheme()
  const router = useRouter()
  const { botId: given, for: form, another } = useLocalSearchParams<{ botId: string; for?: string; another?: string }>()
  // Its id may change while this is open: the screen goes on with the bot.
  const botId = useBotId(given)
  const bots = useStore((s) => s.bots)
  /** The form this was opened from, when it is an automation's model that is being chosen. */
  const held = form ? handedOver(form) : undefined
  /** What that automation runs on, as the form has it: null while it follows its bot. */
  const [own, setOwn] = useState<RunsOn | null>(() => {
    try {
      return JSON.parse(held?.text() || 'null')
    } catch {
      return null
    }
  })
  const found = bots.find((b) => b.id === botId)
  /** An automation that runs on what its bot runs on: no model in the list is its own. */
  const follows = !!form && !own
  // A model picked for an automation that followed its bot starts at that model's own level of reasoning, not the bot's.
  const stored = found && form ? { ...found, ...(own ?? { effort: '' as Effort }) } : found
  // Only providers that are on are offered: found, and not switched off in Settings. The one the bot
  // is on stays when it was not found, so that it says what is the matter with it.
  const providers = useStore((s) => s.providers).filter((p) => p.enabled !== false || (!p.connected && (p.id === stored?.provider || p.id === found?.provider)))
  const favorites = useFavorites()
  /** What was just picked, shown at once instead of when the server has said so. */
  const [picked, setPicked] = useState<Partial<Bot> | null>(null)
  const [chosenTab, setTab] = useState(() => (another && providers.find((p) => p.connected)?.id) || (providers.some((p) => p.id === stored?.provider) ? stored!.provider : (providers[0]?.id ?? '')))
  // A provider that is no longer listed (the bot left it) gives way to the first that is.
  const tab = chosenTab === 'favorites' || providers.some((p) => p.id === chosenTab) ? chosenTab : (providers[0]?.id ?? '')
  /** Picks for the automation: a model with its reasoning, or null to follow its bot again. */
  const pick = (next: RunsOn | null) => (void Haptics.selectionAsync(), setOwn(next), held?.change(next ? JSON.stringify(next) : ''))
  const [query, setQuery] = useState('')
  const [more, setMore] = useState(false)
  const tabs = useRef<ScrollViewInstance>(null)
  /** The row of providers opens scrolled to the bot's own, once. */
  const reveal = useRef(true)

  const ready = providers.filter((p) => p.connected)
  const lists = useModelLists(ready.map((p) => p.id))
  useEffect(() => {
    // Asked for afresh: a model may have been added since.
    for (const p of ready) void loadModels(p.id, true)
  }, [])
  // The server's word replaces what was shown in the meantime.
  useEffect(() => setPicked(null), [stored])

  if (!stored || !found) return null
  const bot = { ...stored, ...picked }
  const all = ready.flatMap((p) => choicesOf(p, lists.get(p.id) ?? [], bot))
  // A provider's first model is kept as "" when it is picked here; a bot that named it for an automation keeps it by its id.
  const isCurrent = (c: Choice) => !follows && c.provider.id === bot.provider && (c.model === bot.model || (c.isDefault && c.info.id === bot.model))
  // What the bot itself runs on, for the choice that follows it.
  const botsOwn = found && modelOf(found, lists.get(found.provider) ?? [])
  const botsProvider = providers.find((p) => p.id === found?.provider)
  const botsModel = botsOwn && botsOwn.name !== 'Default' ? botsOwn.name : found?.model || t('{provider} default', { provider: botsProvider?.name ?? found?.provider })
  const words = query.toLowerCase().split(/\s+/).filter(Boolean)
  const searching = words.length > 0
  const inTab = all.filter((c) => (tab === 'favorites' ? favorites.includes(c.key) : c.provider.id === tab))
  // Earlier models stay folded away until asked for, except the one the bot is on.
  const folded = tab === 'favorites' || more ? [] : inTab.filter((c) => c.info.older && !isCurrent(c))
  const shown = searching ? all.filter((c) => words.every((word) => `${c.info.name} ${c.info.id} ${c.provider.name}`.toLowerCase().includes(word))) : inTab.filter((c) => !folded.includes(c))
  const provider = providers.find((p) => p.id === tab)

  const save = (patch: Partial<Bot>) => {
    if (form) return pick({ provider: bot.provider, model: bot.model, effort: bot.effort, ...patch })
    setPicked((before) => ({ ...before, ...patch }))
    api('PATCH', `/api/bots/${bot.id}`, patch).catch((e) => (setPicked(null), Alert.alert(t('Not saved'), (e as Error).message)))
  }
  const choose = (choice: Choice) => {
    if (isCurrent(choice)) return
    if (!form) void Haptics.selectionAsync()
    save(switchTo(bot, choice))
  }
  const show = (next: string) => (setTab(next), setQuery(''), setMore(false))

  // The sheet sizes its content as a header and one scroll view under it, as react-native-screens
  // expects of a form sheet: the list is then as tall as the sheet is open, at either height.
  return (
    <>
      <View collapsable={false} style={styles.top}>
        <View style={styles.head}>
          <Text accessibilityRole="header" style={[styles.title, { color: theme.text }]}>{t('Model')}</Text>
          <Pressable accessibilityRole="button" hitSlop={12} style={styles.done} onPress={() => router.back()}>
            <Text style={{ color: theme.text, fontSize: 16, fontWeight: '600' }}>{t('Done')}</Text>
          </Pressable>
        </View>

        <View style={[styles.search, { backgroundColor: theme.bubble }]}>
          <Glyph name="search" size={16} color={theme.faint} />
          <TextInput
            accessibilityLabel={t('Search models')}
            style={[styles.searchInput, { color: theme.text }]}
            value={query}
            onChangeText={setQuery}
            placeholder={t('Search models')}
            placeholderTextColor={theme.faint}
            autoCapitalize="none"
            autoCorrect={false}
            clearButtonMode="while-editing"
            returnKeyType="search"
          />
        </View>

        <ScrollView ref={tabs} horizontal showsHorizontalScrollIndicator={false} style={{ flexGrow: 0 }} contentContainerStyle={styles.tabs} accessibilityRole="tablist">
          {(favorites.length > 0 || tab === 'favorites') && (
            <Tab label={t('Favorites')} selected={tab === 'favorites' && !searching} theme={theme} onPress={() => show('favorites')}>
              <Glyph name="star" size={14} filled color={tab === 'favorites' && !searching ? theme.onPrimary : theme.run} />
            </Tab>
          )}
          {providers.map((p) => (
            <Tab
            key={p.id}
            label={p.name}
            selected={tab === p.id && !searching}
            off={!p.connected}
            theme={theme}
            onPress={() => show(p.id)}
            onLayout={tab === p.id && reveal.current ? (e) => ((reveal.current = false), tabs.current?.scrollTo({ x: Math.max(0, e.nativeEvent.layout.x - 16), animated: false })) : undefined}
          >
              <ProviderIcon provider={p} size={15} color={tab === p.id && !searching ? theme.onPrimary : theme.text} />
            </Tab>
          ))}
        </ScrollView>
        {!searching && <Text style={[styles.caption, { color: theme.faint }]} numberOfLines={1}>{tab === 'favorites' ? t('Your starred models, from every provider') : provider?.detail}</Text>}
      </View>

      <ScrollView style={{ flex: 1 }} contentContainerStyle={{ paddingBottom: 40 }} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag">
        {/* For an automation, the first choice is no model of its own. */}
        {!!form && !searching && (
          <View style={[styles.row, styles.same, { borderBottomColor: theme.border }]}>
            <Pressable accessibilityRole="button" accessibilityState={{ selected: follows }} style={({ pressed }) => [styles.pick, { paddingRight: 20 }, pressed && { backgroundColor: theme.bubble }]} onPress={() => follows || pick(null)}>
              {botsProvider && <ProviderIcon provider={botsProvider} size={20} color={theme.text} />}
              <View style={styles.rowText}>
                <Text style={[styles.name, { color: theme.text, fontWeight: follows ? '600' : '400' }]} numberOfLines={1}>{t('Same as {bot}', { bot: found.name })}</Text>
                <Text style={{ color: theme.faint, fontSize: 13, lineHeight: 17 }} numberOfLines={2}>{t('Follows {bot}’s model: {model} now', { bot: found.name, model: botsModel })}</Text>
              </View>
              {follows && <Glyph name="check" size={18} color={theme.text} weight={2.2} />}
            </Pressable>
          </View>
        )}
        {shown.map((choice) => (
          <View key={choice.key}>
            <Row choice={choice} current={isCurrent(choice)} favorite={favorites.includes(choice.key)} named={searching || tab === 'favorites'} theme={theme} onPress={() => choose(choice)} />
            {/* The reasoning levels belong to the model, so they are shown with it. Not inside the row's button, which would stop them being pressed on their own. */}
            {isCurrent(choice) && <Reasoning model={choice.info} effort={bot.effort} theme={theme} set={(effort) => (form || void Haptics.selectionAsync(), save({ effort }))} />}
          </View>
        ))}
        {!searching && (folded.length > 0 || (more && inTab.some((c) => c.info.older))) && (
          <Pressable accessibilityRole="button" style={styles.more} onPress={() => setMore(!more)}>
            <Text style={{ color: theme.muted, fontSize: 14 }}>{more ? t('Show fewer') : t('{count, plural, one {Show # earlier model} other {Show # earlier models}}', { count: folded.length })}</Text>
          </Pressable>
        )}
        {!shown.length && (
          <View style={styles.empty}>
            {searching ? <Text style={[styles.emptyText, { color: theme.muted }]}>{t('No model matches.')}</Text>
              : tab === 'favorites' ? <Text style={[styles.emptyText, { color: theme.muted }]}>{t('Tap the star next to a model to keep it here.')}</Text>
              : !provider?.connected ? (
                <>
                  <Text style={[styles.emptyText, { color: theme.text }]}>{provider ? (provider.hint ?? t('{provider} is not connected.', { provider: provider.name })) : t('There is nothing to run bots on yet.')}</Text>
                  <Text style={[styles.emptyText, { color: theme.faint }]}>{t('Connect it in OpenKumi on your computer, in Settings › Providers.')}</Text>
                </>
              )
              : lists.has(tab) ? <Text style={[styles.emptyText, { color: theme.muted }]}>{t('This provider lists no models.')}</Text>
              : <ActivityIndicator color={theme.muted} />}
          </View>
        )}
      </ScrollView>
    </>
  )
}

function Tab({ label, selected, off, theme, onPress, onLayout, children }: { label: string; selected: boolean; off?: boolean; theme: Theme; onPress: () => void; onLayout?: (e: LayoutChangeEvent) => void; children: ReactNode }) {
  return (
    <Pressable
      onLayout={onLayout}
      accessibilityRole="tab"
      accessibilityState={{ selected }}
      accessibilityLabel={off ? t('{provider}, not connected', { provider: label }) : label}
      style={[styles.tab, { backgroundColor: selected ? theme.primary : theme.bubble, opacity: off && !selected ? 0.5 : 1 }]}
      onPress={onPress}
    >
      {children}
      <Text style={{ color: selected ? theme.onPrimary : theme.text, fontSize: 14, fontWeight: '500' }}>{label}</Text>
    </Pressable>
  )
}

/** A model: its name and what it is for, a check when it is the bot's, and a star to keep it at hand. */
function Row({ choice, current, favorite, named, theme, onPress }: { choice: Choice; current: boolean; favorite: boolean; named: boolean; theme: Theme; onPress: () => void }) {
  // Away from its provider's own list, a model says whose it is.
  const detail = [named && choice.provider.name, choice.info.description].filter(Boolean).join(' · ')
  // The star is a button beside the row's, not in it, so VoiceOver can reach each on its own.
  return (
    <View style={styles.row}>
      <Pressable accessibilityRole="button" accessibilityState={{ selected: current }} style={({ pressed }) => [styles.pick, pressed && { backgroundColor: theme.bubble }]} onPress={onPress}>
        <ProviderIcon provider={choice.provider} size={20} color={theme.text} />
        <View style={styles.rowText}>
          <View style={styles.nameLine}>
            <Text style={[styles.name, { color: theme.text, fontWeight: current ? '600' : '400' }]} numberOfLines={1}>{choice.info.name}</Text>
            {choice.isDefault && choice.info.name !== 'Default' && <Text style={[styles.tag, { color: theme.muted, borderColor: theme.border }]}>{tx('model tag', 'Default')}</Text>}
          </View>
          {!!detail && <Text style={{ color: theme.faint, fontSize: 13, lineHeight: 17 }} numberOfLines={2}>{detail}</Text>}
        </View>
        {current && <Glyph name="check" size={18} color={theme.text} weight={2.2} />}
      </Pressable>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={favorite ? t('Remove {model} from favorites', { model: choice.info.name }) : t('Add {model} to favorites', { model: choice.info.name })}
        accessibilityState={{ selected: favorite }}
        hitSlop={10}
        style={styles.star}
        onPress={() => (void Haptics.selectionAsync(), toggleFavorite(choice.key))}
      >
        <Glyph name="star" size={17} filled={favorite} color={favorite ? theme.run : theme.faint} weight={1.6} />
      </Pressable>
    </View>
  )
}

/** The reasoning levels the bot's model takes. Picking the one it uses by itself leaves the choice to the model. */
function Reasoning({ model, effort, theme, set }: { model: ModelInfo; effort: Effort; theme: Theme; set: (effort: Effort) => void }) {
  const levels = effortsOf(model)
  const usual = model.defaultEffort
  // With no level chosen the model uses its own; that is the one shown as picked, when it is known.
  const selected = effort || usual || ''
  if (!levels.length) return <Text style={[styles.reasoningHead, styles.reasoning, { color: theme.faint }]}>{t('This model has no reasoning setting.')}</Text>
  // One segment per level, all on one line, the picked one raised like iOS's own segmented controls.
  const level = (value: Effort, label: string) => (
    <Pressable
      key={value || 'auto'}
      accessibilityRole="radio"
      accessibilityState={{ checked: selected === value }}
      style={[styles.level, selected === value && [styles.levelOn, { backgroundColor: theme.segment }]]}
      onPress={() => selected !== value && set(value === usual ? '' : value)}
    >
      <Text style={{ color: theme.text, fontSize: 13.5, fontWeight: selected === value ? '600' : '400' }} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>{label}</Text>
    </Pressable>
  )
  return (
    <View style={styles.reasoning} accessibilityRole="radiogroup" accessibilityLabel={t('Reasoning')}>
      <Text style={[styles.reasoningHead, { color: theme.faint }]}>{usual ? t('Reasoning · {level} by default', { level: EFFORT_LABEL[usual] }) : t('Reasoning')}</Text>
      <View style={[styles.levels, { backgroundColor: theme.bubble }]}>
        {!usual && level('', t('Auto'))}
        {levels.map((value) => level(value, EFFORT_LABEL[value]))}
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  top: { paddingTop: 10 },
  head: { height: 48, alignItems: 'center', justifyContent: 'center' },
  title: { fontSize: 17, fontWeight: '600' },
  done: { position: 'absolute', right: 20 },
  search: { flexDirection: 'row', alignItems: 'center', gap: 8, height: 38, marginHorizontal: 16, paddingHorizontal: 10, borderRadius: 11 },
  searchInput: { flex: 1, height: 38, fontSize: 16 },
  tabs: { gap: 8, paddingHorizontal: 16, paddingTop: 12, paddingBottom: 10 },
  tab: { flexDirection: 'row', alignItems: 'center', gap: 7, height: 34, paddingHorizontal: 13, borderRadius: 17 },
  caption: { fontSize: 12.5, paddingHorizontal: 20, paddingBottom: 8 },
  row: { flexDirection: 'row', alignItems: 'stretch' },
  // The choice to follow the bot is set apart from the models under it.
  same: { borderBottomWidth: StyleSheet.hairlineWidth, marginBottom: 4 },
  pick: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 56, paddingLeft: 20, paddingRight: 8, paddingVertical: 10 },
  rowText: { flex: 1, gap: 2 },
  nameLine: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  name: { flexShrink: 1, fontSize: 16 },
  tag: { fontSize: 11.5, paddingHorizontal: 6, paddingVertical: 1, borderWidth: StyleSheet.hairlineWidth, borderRadius: 5, overflow: 'hidden' },
  star: { justifyContent: 'center', paddingLeft: 8, paddingRight: 20 },
  // Lined up with the model's name, under it.
  reasoning: { paddingLeft: 52, paddingRight: 20, paddingBottom: 14, gap: 8 },
  reasoningHead: { fontSize: 12.5 },
  levels: { flexDirection: 'row', padding: 2, borderRadius: 10 },
  level: { flex: 1, height: 32, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 4, borderRadius: 8 },
  levelOn: { shadowColor: '#000', shadowOpacity: 0.12, shadowRadius: 3, shadowOffset: { width: 0, height: 1 } },
  more: { paddingHorizontal: 52, paddingVertical: 12 },
  empty: { alignItems: 'center', gap: 8, paddingHorizontal: 32, paddingTop: 36 },
  emptyText: { fontSize: 15, lineHeight: 21, textAlign: 'center' },
})
