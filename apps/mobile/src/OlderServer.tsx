// What the first screen shows while the server runs an OpenKumi this app cannot work with: a way
// to have it update, when it showed it is the server and can update itself, and how that goes.
// Nothing else can be asked of it; this can (store.ts, olderServer). Once it runs the new version
// the phone connects by itself, and the list of bots takes this screen's place.
import { useEffect, useState } from 'react'
import { ActivityIndicator, Pressable, StyleSheet, Text } from 'react-native'
import type { ServerUpdate } from '@openkumi/shared'
import { ApiError, olderServer, serverIsStarting, useStore } from '@openkumi/client/store'
import { askable, startingNote, updateStatus } from '@openkumi/client/serverUpdate'
import { t } from '@openkumi/client/i18n'
import { confirmStartNow } from './serverUpdate'
import { useTheme } from './theme'

/** How often the server is asked how its update stands while this shows. */
const EVERY = 4000

/** `name` is what the phone calls the server; `lead` what it says when the server cannot be asked to update. */
export function OlderServer({ name, lead }: { name: string; lead: string }) {
  const theme = useTheme()
  const olderAt = useStore((s) => s.olderAt)
  const [said, setSaid] = useState<ServerUpdate | null>(null)
  /** It did not answer the last time it was asked: what it said before stays, as the last that is known. */
  const [away, setAway] = useState(false)
  const [asking, setAsking] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    setSaid(null)
    setAway(false)
    if (!olderAt) return
    let gone = false
    // One from before servers could update themselves does not answer this: it is not offered.
    // One that does not answer at all may be starting its new version.
    const look = () =>
      void olderServer('GET').then(
        (update) => !gone && (setSaid(update), setAway(false)),
        (e) => !gone && (e instanceof ApiError ? setSaid(null) : setAway(true)),
      )
    look()
    const every = setInterval(look, EVERY)
    return () => {
      gone = true
      clearInterval(every)
    }
  }, [olderAt])

  // Gone with its new version in place: starting it. The first screen keeps saying so once no
  // address answers, and this screen gives way to it.
  const startingTo = away && said?.state === 'ready' ? (said.staged ?? said.latest) : undefined
  useEffect(() => {
    if (startingTo !== undefined) serverIsStarting(startingTo)
  }, [startingTo])

  const ask = async (now: boolean) => {
    setError('')
    setAsking(true)
    try {
      const update = await olderServer('POST', now)
      setSaid(update)
      if (update.state === 'failed') setError(update.error)
      // Nothing to wait for: it goes away in a moment, to come back as the new version.
      if (update.state === 'ready' && (now || !update.working)) serverIsStarting(update.staged ?? update.latest)
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setAsking(false)
    }
  }

  if (!said || !askable(said)) {
    return (
      <>
        <ActivityIndicator color={theme.muted} />
        <Text accessibilityRole="alert" style={[styles.lead, { color: theme.muted }]}>{lead}</Text>
      </>
    )
  }

  // Under way: how it goes, and while it waits for the bots, the way to start it now (asked first, as on its page).
  if (said.state === 'checking' || said.state === 'downloading' || said.state === 'ready') {
    const starting = away && said.state === 'ready'
    return (
      <>
        <ActivityIndicator color={theme.run} />
        <Text accessibilityRole="alert" style={[styles.lead, { color: theme.muted }]}>{starting ? startingNote(name, said.staged ?? said.latest) : updateStatus(said, '')}</Text>
        {said.state === 'ready' && !!said.working && !starting && (
          <Pressable accessibilityRole="button" disabled={asking} style={({ pressed }) => [styles.button, styles.outline, { borderColor: theme.border }, (pressed || asking) && { opacity: 0.6 }]} onPress={() => confirmStartNow(name, said.working!, () => void ask(true))}>
            <Text style={[styles.label, { color: theme.text }]}>{t('Start it now')}</Text>
          </Pressable>
        )}
        {!!error && <Text accessibilityRole="alert" style={[styles.note, { color: theme.err }]}>{error}</Text>}
      </>
    )
  }

  return (
    <>
      <Text style={[styles.lead, { color: theme.muted }]}>{t('{name} runs an older OpenKumi than this app can work with.', { name })}</Text>
      <Pressable
        accessibilityRole="button"
        disabled={asking || away}
        style={({ pressed }) => [styles.button, { backgroundColor: theme.primary }, (pressed || asking || away) && { opacity: 0.6 }]}
        onPress={() => void ask(false)}
      >
        {asking ? <ActivityIndicator color={theme.onPrimary} /> : <Text style={[styles.label, { color: theme.onPrimary }]}>{t('Update {name}', { name })}</Text>}
      </Pressable>
      {error || said.state === 'failed' ? (
        <Text accessibilityRole="alert" style={[styles.note, { color: theme.err }]}>{error || said.error}</Text>
      ) : (
        <Text style={[styles.note, { color: theme.faint }]}>{t('It fetches the newest OpenKumi and starts it once no bot there is working. The phone connects by itself after.')}</Text>
      )}
    </>
  )
}

const styles = StyleSheet.create({
  lead: { fontSize: 15, lineHeight: 22, textAlign: 'center' },
  button: { height: 46, minWidth: 180, paddingHorizontal: 22, borderRadius: 12, alignItems: 'center', justifyContent: 'center', marginTop: 4 },
  outline: { borderWidth: 1 },
  label: { fontSize: 16, fontWeight: '600' },
  note: { fontSize: 13, lineHeight: 18, textAlign: 'center', maxWidth: 300 },
})
