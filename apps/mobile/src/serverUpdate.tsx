// The server's updates on the phone, as the desktop's Settings › About has them: the version it
// runs, how its update stands, and the one thing there is to do about it. Shown on the server's
// page and on About; Settings marks the server's row while a newer version waits to be asked for.
// The words are the desktop's (@openkumi/client/serverUpdate).
import { type ReactNode, useState } from 'react'
import { Alert, StyleSheet, Text } from 'react-native'
import type { ServerUpdate } from '@openkumi/shared'
import { UPDATE_UNHEARD, api, serverIsStarting, useStore } from '@openkumi/client/store'
import { askable, howUpdated, newer, offered, startingNote, updateStatus } from '@openkumi/client/serverUpdate'
import { t } from '@openkumi/client/i18n'
import { Row } from './SettingsUi'
import { useTheme } from './theme'

/** Whether the server has a newer version that can be asked for, and was not yet: its row in Settings is marked. */
export function useUpdateOffered(): boolean {
  const update = useStore((s) => s.update)
  const version = useStore((s) => s.about.version)
  const connected = useStore((s) => s.connected)
  return connected && offered(update, version)
}

/**
 * Asks the server to update when someone says so, at once with `now`. A question that fails is
 * said where the update stands; how it gets on otherwise comes from the server as it goes.
 */
export function useAskToUpdate(name: string) {
  const [asking, setAsking] = useState(false)
  const [error, setError] = useState('')
  const ask = async (now: boolean) => {
    setError('')
    setAsking(true)
    try {
      const said = await api<ServerUpdate>('POST', '/api/update', now ? { now } : {})
      if (said.state === 'failed') setError(said.error)
      // Nothing to wait for, or its bots stopped: it goes away in a moment, to come back as the new version.
      if (said.state === 'ready' && (now || !said.working)) serverIsStarting(said.staged ?? said.latest)
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setAsking(false)
    }
  }
  return { asking, error, ask, startNow: (working: number) => confirmStartNow(name, working, () => void ask(true)) }
}

/** Starting the new version now stops the `working` bots at work on server `name`: asked first, and `start` once they say so. */
export function confirmStartNow(name: string, working: number, start: () => void) {
  Alert.alert(
    t('Start the new version now?'),
    t('{count, plural, one {# bot is} other {# bots are}} working on {name}. Starting the new version now stops them; what they have done so far is kept.', { count: working, name }),
    [
      { text: t('Cancel'), style: 'cancel' },
      { text: t('Start now'), style: 'destructive', onPress: start },
    ],
  )
}

/**
 * The rows of a section about the server's updates, and the note under them: which OpenKumi it
 * runs and how its update stands, then what can be asked of it. Null until the server has said
 * which version it runs; only that version until it has said how its update stands (a copy kept
 * on the device has the version alone).
 */
export function useUpdateRows(name: string): { rows: ReactNode[]; footer?: string } | null {
  const theme = useTheme()
  const update = useStore((s) => s.update)
  const version = useStore((s) => s.about.version)
  const connected = useStore((s) => s.connected)
  const serverStarting = useStore((s) => s.serverStarting)
  const { asking, error, ask, startNow } = useAskToUpdate(name)
  if (!version) return null
  if (update === UPDATE_UNHEARD) return { rows: [<Row key="version" label="OpenKumi" value={version} />] }

  // Away, what it said last may no longer be so, and nothing is asked of it; told to start its new
  // version, it is starting it.
  const starting = !connected && update.state === 'ready' && !!serverStarting
  const rows: ReactNode[] = [
    <Row
      key="version"
      label="OpenKumi"
      value={version}
      detail={
        error ? (
          <Text accessibilityRole="alert" style={[styles.detail, { color: theme.err }]}>{error}</Text>
        ) : connected ? (
          updateStatus(update, version)
        ) : starting ? (
          startingNote(name, update.staged ?? update.latest)
        ) : undefined
      }
    />,
  ]
  if (connected && askable(update)) {
    if (update.state === 'ready' && update.working) {
      rows.push(<Row key="act" label={t('Start it now')} tone="action" disabled={asking} onPress={() => startNow(update.working!)} />)
    } else if (update.state !== 'ready') {
      const out = !!update.latest && newer(update.latest, version)
      rows.push(
        <Row
          key="act"
          label={out ? t('Update to {version}', { version: update.latest! }) : t('Check for updates')}
          tone="action"
          disabled={asking || update.state === 'checking' || update.state === 'downloading'}
          onPress={() => void ask(false)}
        />,
      )
    }
  }
  return { rows, footer: howUpdated(update, version) }
}

const styles = StyleSheet.create({
  detail: { fontSize: 13.5, lineHeight: 18 },
})
