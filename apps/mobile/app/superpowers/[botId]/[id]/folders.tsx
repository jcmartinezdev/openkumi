// The folders of a bot's mailbox (Gmail's labels), and which it reads: one to tick each, saved as it
// is ticked. Opened from the Reading section of the superpower's page.
import { useEffect, useState } from 'react'
import { useLocalSearchParams } from 'expo-router'
import type { FolderChoice } from '@openkumi/shared'
import { usePowerSettings } from '@openkumi/client/approvals'
import { useBotId } from '@openkumi/client/bots'
import { useStore, useSuperpowers } from '@openkumi/client/store'
import { Note, Row, Section, SettingsPage } from '../../../../src/SettingsUi'

export default function Folders() {
  const { botId: given, id } = useLocalSearchParams<{ botId: string; id: string }>()
  // Its id may change while this is open: the screen goes on with the bot.
  const botId = useBotId(given)
  const bot = useStore((s) => s.bots.find((b) => b.id === botId))
  // Fetched if it is not held yet (this screen can be the first shown, from a link).
  useSuperpowers()
  const power = useStore((s) => s.superpowers.find((p) => p.id === id))
  const { view, error, change } = usePowerSettings(botId, id)
  if (!bot || !power) return null
  const labels = !!power.signInWith
  const folders = view?.settings.folders ?? []
  return (
    <SettingsPage title={labels ? 'Labels it reads' : 'Folders it reads'} subtitle={`${power.name} · ${bot.name}`}>
      {!!error && <Note tone="error">{error}</Note>}
      {view && (
        <Section
          footer={
            labels
              ? `${bot.name} reads a mail that has one of the ticked labels. Mail in a category, in Spam or in Trash that is not ticked stays hidden, whatever else it has. Reading a mail never marks it as read.`
              : `A folder ${bot.name} doesn’t read doesn’t exist for it. Reading a mail never marks it as read.`
          }
        >
          {folders.length === 0 && <Row label={labels ? 'No labels' : 'No folders'} />}
          {folders.map((f) => <Folder key={f.path} folder={f} toggle={(reads) => change({ folders: [{ path: f.path, reads }] })} />)}
        </Section>
      )}
    </SettingsPage>
  )
}

/** One folder: ticked when the bot reads it. The tick moves at once; a change the computer refused goes back. */
function Folder({ folder, toggle }: { folder: FolderChoice; toggle: (reads: boolean) => Promise<void> }) {
  const [reads, setReads] = useState(folder.reads)
  useEffect(() => setReads(folder.reads), [folder.reads])
  const flip = () => {
    const next = !reads
    setReads(next)
    toggle(next).catch(() => setReads(folder.reads))
  }
  return <Row label={folder.name} checked={reads} onPress={flip} />
}
