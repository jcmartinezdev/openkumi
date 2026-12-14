import { useState } from 'react'
import { Stack, useLocalSearchParams } from 'expo-router'
import { frequency, useArtifact, when } from '@openkumi/client/artifacts'
import { t } from '@openkumi/client/i18n'
import { useStore } from '@openkumi/client/store'
import { ArtifactRecords } from '../../src/ArtifactRecords'
import { ArtifactPrompt } from '../../src/ArtifactPrompt'
import { PageView } from '../../src/PageView'
import { Note, Row, Section, SettingsPage } from '../../src/SettingsUi'

export default function ArtifactPage() {
  const { id, draft } = useLocalSearchParams<{ id: string; draft?: string }>()
  const database = useStore(s => s.database)
  return <Viewer key={database + '/' + id + '/' + (draft ?? '')} id={id} draft={draft} />
}

function Viewer({ id, draft }: { id: string; draft?: string }) {
  const { summary, html, refresh, connected, busy, error, retry, editor } = useArtifact(id, draft)
  const owner = useStore(s => s.bots.find(b => b.id === summary?.botId))
  const [changing, setChanging] = useState(false)
  const subtitle = [owner?.name, summary?.every ? frequency(summary.every) : undefined].filter(Boolean).join(' · ')
  const refreshed = summary && t('Refreshed {time}', { time: when(summary.refreshed) })
  const next = summary?.next && t('Next refresh {time}', { time: when(summary.next) })
  return (
    <SettingsPage key={changing ? 'prompt' : 'viewer'} plain={!changing} title={summary?.title ?? t('Live artifacts')} subtitle={subtitle}
      buttons={summary && !changing ? 1 : 0} refresh={summary && connected ? { busy, run: refresh } : undefined}>
      {summary && !changing && <Stack.Toolbar placement="right">
        <Stack.Toolbar.Menu icon="ellipsis" accessibilityLabel={t('More')}>
          <Stack.Toolbar.Label>{t('More')}</Stack.Toolbar.Label>
          {editor.enabled && <Stack.Toolbar.MenuAction icon="tablecells" onPress={() => editor.open('list')}>
            {`${t('Records')} · ${editor.count}`}
          </Stack.Toolbar.MenuAction>}
          <Stack.Toolbar.MenuAction icon="arrow.clockwise" subtitle={[refreshed, next].filter(Boolean).join(' · ')} disabled={busy || !connected} onPress={refresh}>
            {busy ? t('Checking…') : t('Refresh now')}
          </Stack.Toolbar.MenuAction>
          <Stack.Toolbar.MenuAction icon="square.and.pencil" subtitle={t('Ask in chat')} disabled={!connected} onPress={() => setChanging(true)}>
            {t('Change')}
          </Stack.Toolbar.MenuAction>
        </Stack.Toolbar.Menu>
      </Stack.Toolbar>}
      {!!error && <Note tone="error">{error}</Note>}
      {!!error && summary && connected && <Section><Row icon="reload" label={t('Retry')} onPress={retry} /></Section>}
      {summary && <>
        {changing && <ArtifactPrompt target={summary} close={() => setChanging(false)} />}
        {!!summary.error && <Note tone="error">{t('Showing the last successful refresh.')} {summary.error}</Note>}
        {editor.enabled && editor.panel && <ArtifactRecords editor={editor} />}
        {html ? <PageView artifact onRecord={editor.request} title={summary.title} html={html} height={400} /> : !error && <Note>{t('Loading…')}</Note>}
      </>}
    </SettingsPage>
  )
}
