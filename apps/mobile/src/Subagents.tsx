// The subagents beneath a conversation (@openkumi/client/subagents): the tray over the message box
// while they work and until what they came to is taken in, and the line a turn's subagents leave in
// the conversation after that.
import { createContext, useContext, useEffect, useState } from 'react'
import { ActionSheetIOS, ActivityIndicator, Keyboard, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native'
import type { Thread } from '@openkumi/shared'
import { momentFromToday } from '@openkumi/client/automations'
import { type Part, type Spawned, type SubagentState, STATE_WORD, elapsed, foldsByItself, hideable, lineWords, stateOf, trayWords } from '@openkumi/client/subagents'
import { api, loadThread, useStore } from '@openkumi/client/store'
import { t } from '@openkumi/client/i18n'
import { Glyph } from './icons'
import type { Theme } from './theme'

/** The ids of what is in the tray of the conversation shown: their turn's line waits until they are all out of it. */
export const InTray = createContext<ReadonlySet<string>>(new Set())

/** Ticks once a second while `ticking`, for the clocks of the ones at work. */
function useNow(ticking: boolean): number {
  const [now, setNow] = useState(Date.now)
  useEffect(() => {
    if (!ticking) return
    setNow(Date.now())
    const timer = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(timer)
  }, [ticking])
  return now
}

/** How one is doing, at a glance: a spinner at work, a tick when done, "!" when it failed, a square when stopped. Undefined: not known. */
export function Mark({ state, theme, size = 18 }: { state: SubagentState | undefined; theme: Theme; size?: number }) {
  const round = { width: size, height: size, borderRadius: size / 2 }
  if (state === 'running') return <ActivityIndicator accessibilityLabel={t('At work')} size="small" color={theme.run} style={round} />
  if (state === 'done') return <View accessibilityLabel={t('Done')} style={[styles.mark, round, { backgroundColor: theme.okTint }]}><Glyph name="check" size={size * 0.66} color={theme.ok} weight={3} /></View>
  if (state === 'failed') return <View accessibilityLabel={t('Failed')} style={[styles.mark, round, { backgroundColor: theme.errTint }]}><Text style={{ color: theme.err, fontSize: size * 0.64, fontWeight: '800' }}>!</Text></View>
  if (state === 'stopped') return <View accessibilityLabel={t('Stopped')} style={[styles.mark, round, { backgroundColor: theme.bubble }]}><View style={{ width: size * 0.38, height: size * 0.38, borderRadius: 1.5, backgroundColor: theme.muted }} /></View>
  return <View style={[styles.mark, round]}><Glyph name="agents" size={size * 0.78} color={theme.faint} /></View>
}

/** Words that say how they are doing, each in its colour: amber at work, red failed. */
function Parts({ parts, theme }: { parts: Part[]; theme: Theme }) {
  return (
    <>
      {parts.map((p, i) => (
        <Text key={i}>
          {i > 0 ? ' · ' : ''}
          <Text style={{ color: p.tone === 'run' ? theme.runText : p.tone === 'bad' ? theme.err : theme.muted }}>{p.text}</Text>
        </Text>
      ))}
    </>
  )
}

/** One subagent or run: how it is doing, its name, its clock or how it ended; tap to look in. */
function Row({ t: thread, theme, now, end, open, stop }: { t: Thread; theme: Theme; now: number; end?: string; open: (id: string) => void; stop?: (t: Thread) => void }) {
  const state = stateOf(thread)
  const at = state === 'running'
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={at ? t('{title}, at work for {time}', { title: thread.title, time: elapsed(thread, now) }) : `${thread.title}, ${STATE_WORD[state].toLowerCase()}`}
      accessibilityHint={at && stop ? t('Touch and hold to stop it') : undefined}
      accessibilityActions={at && stop ? [{ name: 'stop', label: t('Stop') }] : undefined}
      onAccessibilityAction={() => stop?.(thread)}
      style={({ pressed }) => [styles.row, pressed && { backgroundColor: theme.bubble }]}
      onPress={() => open(thread.id)}
      onLongPress={at && stop ? () => stop(thread) : undefined}
    >
      <Mark state={state} theme={theme} />
      {thread.kind === 'automation' && <Glyph name="clock" size={13} color={theme.muted} />}
      {/* Work asked of the bot in a channel. */}
      {thread.kind === 'channel' && <Text style={{ color: theme.muted, fontSize: 13, fontWeight: '700' }}>#</Text>}
      <Text style={[styles.rowTitle, { color: state === 'done' || state === 'stopped' ? theme.muted : theme.text }]} numberOfLines={1}>{thread.title}</Text>
      <Text style={[styles.rowEnd, { color: at ? theme.runText : state === 'failed' ? theme.err : theme.muted }]}>{at ? elapsed(thread, now) : (end ?? STATE_WORD[state])}</Text>
      <Glyph name="chevron" size={14} color={theme.faint} />
    </Pressable>
  )
}

/**
 * The tray over the message box: one row per subagent or run, its head counting them. It is open
 * while one works or failed and folds itself to a line once all are done; the owner can fold it
 * either way, until it changes. Hide puts what is over out of sight; touch and hold one at work to
 * stop it. With the keyboard up it is only its head, to leave room for the conversation.
 */
export function SubagentTray({ list, theme, scale, keyboard, open, onError }: { list: Thread[]; theme: Theme; scale: number; keyboard: boolean; open: (id: string) => void; onError: (message: string) => void }) {
  const states = list.map(stateOf)
  const key = list.map((t, i) => `${t.id}:${states[i]}`).join()
  const [chosen, setChosen] = useState<{ key: string; open: boolean } | null>(null)
  const unfolded = chosen?.key === key ? chosen.open : !foldsByItself(list)
  const now = useNow(states.includes('running'))
  const [hiding, setHiding] = useState(false)
  if (!list.length) return null
  const { title, detail } = trayWords(list)
  const allDone = !detail.length

  const hide = () => {
    setHiding(true)
    Promise.all(list.map((t) => api('POST', `/api/threads/${t.id}/settle`))).catch((e) => onError((e as Error).message)).finally(() => setHiding(false))
  }
  // With the keyboard up only the head shows, whatever the fold: tapping it puts the keyboard away and shows the rows.
  const fold = () => {
    if (keyboard) Keyboard.dismiss()
    setChosen({ key, open: keyboard || !unfolded })
  }
  const stop = (thread: Thread) =>
    ActionSheetIOS.showActionSheetWithOptions({ title: thread.title, options: [t('Stop'), t('Cancel')], destructiveButtonIndex: 0, cancelButtonIndex: 1 }, (choice) => {
      if (choice === 0) api('POST', `/api/threads/${thread.id}/stop`).catch((e) => onError((e as Error).message))
    })

  return (
    <View style={[styles.tray, { borderColor: theme.border, backgroundColor: theme.raised }]}>
      {unfolded && !keyboard && (
        <ScrollView style={{ maxHeight: 44 * 4 * scale }} bounces={false}>
          {list.map((t, i) => (
            <View key={t.id} style={i > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: theme.border }}>
              <Row t={t} theme={theme} now={now} open={open} stop={stop} />
            </View>
          ))}
        </ScrollView>
      )}
      {/* Hide sits beside the part that folds, not inside it, so that it is a button of its own to VoiceOver too. */}
      <View style={[styles.head, unfolded && !keyboard && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: theme.border }]}>
        <Pressable accessibilityRole="button" accessibilityLabel={[title, ...detail.map((p) => p.text)].join(', ')} accessibilityState={{ expanded: unfolded && !keyboard }} style={styles.fold} onPress={fold}>
          {allDone ? <Mark state="done" theme={theme} size={18} /> : <Glyph name="agents" size={15} color={theme.muted} />}
          <Text style={[styles.title, { color: theme.text, fontSize: 13.5 * scale }]} numberOfLines={1}>{title}</Text>
          <Text style={[styles.detail, { fontSize: 13 * scale }]} numberOfLines={1}><Parts parts={detail} theme={theme} /></Text>
        </Pressable>
        {hideable(list) && (
          <Pressable accessibilityRole="button" accessibilityLabel={t('{count, plural, one {Hide it} other {Hide them}}', { count: list.length })} hitSlop={6} disabled={hiding} style={[styles.hide, { borderColor: theme.border, opacity: hiding ? 0.5 : 1 }]} onPress={hide}>
            <Text style={{ color: theme.muted, fontSize: 12.5 }}>{t('Hide')}</Text>
            <Glyph name="x" size={11} color={theme.muted} weight={2.4} />
          </Pressable>
        )}
        <Pressable accessible={false} hitSlop={8} style={styles.chevron} onPress={fold}>
          <Text style={{ color: theme.faint, fontSize: 14 }}>{unfolded && !keyboard ? '⌄' : '⌃'}</Text>
        </Pressable>
      </View>
    </View>
  )
}

/**
 * The subagents a turn started, once none of them is in the tray: one line, like the steps beside
 * it, that unfolds into a row for each. How an older one went is not among the threads the app was
 * sent (they are the last hour's): unfolding the line fetches it.
 */
export function SubagentLine({ spawned, theme, open }: { spawned: Spawned[]; theme: Theme; open: (id: string) => void }) {
  const threads = useStore((s) => s.threads)
  const tray = useContext(InTray)
  const [unfolded, setUnfolded] = useState(false)
  if (!spawned.length || spawned.some((s) => tray.has(s.id))) return null
  const found = spawned.map((s) => threads.find((t) => t.id === s.id))
  const words = lineWords(found.map((t, i) => (t ? stateOf(t) : spawned[i].outcome)))
  return (
    <View>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded: unfolded }}
        style={styles.line}
        onPress={() => {
          if (!unfolded) spawned.forEach((s, i) => !found[i] && loadThread(s.id).catch(() => {}))
          setUnfolded(!unfolded)
        }}
      >
        <Text style={[styles.lineText, { color: theme.muted }]} numberOfLines={1}>
          · {t('{count, plural, one {# subagent} other {# subagents}}', { count: spawned.length })}
          {words.length > 0 && ' — '}
          <Parts parts={words} theme={theme} /> <Text style={{ color: theme.faint }}>{unfolded ? '⌃' : '⌄'}</Text>
        </Text>
      </Pressable>
      {unfolded && (
        <View style={[styles.past, { borderColor: theme.border }]}>
          {spawned.map((s, i) => {
            const thread = found[i]
            return (
              <View key={s.id} style={i > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: theme.border }}>
                {thread ? (
                  <Row t={thread} theme={theme} now={Date.now()} end={stateOf(thread) === 'done' ? momentFromToday(thread.updatedAt) : undefined} open={open} />
                ) : (
                  <Pressable accessibilityRole="button" accessibilityLabel={s.outcome && s.outcome !== 'running' ? `${s.title}, ${STATE_WORD[s.outcome].toLowerCase()}` : s.title} style={({ pressed }) => [styles.row, pressed && { backgroundColor: theme.bubble }]} onPress={() => open(s.id)}>
                    <Mark state={s.outcome} theme={theme} />
                    <Text style={[styles.rowTitle, { color: s.outcome === 'failed' ? theme.text : theme.muted }]} numberOfLines={1}>{s.title}</Text>
                    {s.outcome && s.outcome !== 'running' && <Text style={[styles.rowEnd, { color: s.outcome === 'failed' ? theme.err : theme.muted }]}>{STATE_WORD[s.outcome]}</Text>}
                    <Glyph name="chevron" size={14} color={theme.faint} />
                  </Pressable>
                )}
              </View>
            )
          })}
        </View>
      )}
    </View>
  )
}

const styles = StyleSheet.create({
  tray: { marginBottom: 8, borderWidth: StyleSheet.hairlineWidth, borderRadius: 16, overflow: 'hidden' },
  head: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 40, paddingHorizontal: 12 },
  fold: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 40 },
  chevron: { minHeight: 40, justifyContent: 'center' },
  title: { fontWeight: '600', flexShrink: 0 },
  detail: { flex: 1, minWidth: 0 },
  hide: { flexDirection: 'row', alignItems: 'center', gap: 4, height: 26, paddingHorizontal: 10, borderWidth: StyleSheet.hairlineWidth, borderRadius: 13 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 44, paddingHorizontal: 12 },
  rowTitle: { flex: 1, fontSize: 14.5 },
  rowEnd: { fontSize: 12.5, fontVariant: ['tabular-nums'] },
  mark: { alignItems: 'center', justifyContent: 'center' },
  line: { paddingVertical: 3 },
  lineText: { fontSize: 13.5 },
  past: { marginTop: 4, marginBottom: 8, borderWidth: StyleSheet.hairlineWidth, borderRadius: 14, overflow: 'hidden' },
})
