import { useState } from 'react'
import { Alert } from 'react-native'
import { useLocalSearchParams } from 'expo-router'
import { frequency, useArtifact, when } from '@openkumi/client/artifacts'
import { t } from '@openkumi/client/i18n'
import { useStore } from '@openkumi/client/store'
import { ArtifactRecords } from '../../src/ArtifactRecords'
import { ArtifactPrompt } from '../../src/ArtifactPrompt'
import { PageView } from '../../src/PageView'
import { Note, Row, Section, SettingsPage } from '../../src/SettingsUi'
import { Toolbar } from '../../src/Toolbar'
import { chooseOne } from '../../src/dialogs'
import { ANDROID } from '../../src/platform'

export default function ArtifactPage() {
  const { id, draft } = useLocalSearchParams<{ id: string; draft?: string }>()
  const database = useStore(s => s.database)
  return <Viewer key={database + '/' + id + '/' + (draft ?? '')} id={id} draft={draft} />
}

function Viewer({ id, draft }: { id: string; draft?: string }) {
  const { summary, html, reread, run, question, report, connected, busy, error, retry, editor } = useArtifact(id, draft)
  const owner = useStore(s => s.bots.find(b => b.id === summary?.botId))
  const [changing, setChanging] = useState(false)
  const subtitle = [owner?.name, summary?.every ? frequency(summary.every) : undefined].filter(Boolean).join(' · ')
  const refreshed = summary && (report ? t('Report saved {time}', { time: when(report.saved) }) : t('Refreshed {time}', { time: when(summary.refreshed) }))
  const next = report?.working ? t('Running “{automation}”…', { automation: report.working.title })
    : report?.next ? t('Next report {time}', { time: when(report.next) })
    : summary?.next && !report?.only && t('Next refresh {time}', { time: when(summary.next) })
  // Pulling down only rereads. The menu's Refresh asks first when a reread cannot bring new data.
  const refresh = () => {
    if (!question) return void reread()
    const answers = [
      ...question.runs.map(r => ({ text: r.label, onPress: () => void run(r.id) })),
      { text: question.reread, onPress: () => void reread() },
    ]
    // Android's alert has room for three buttons and leaves out the rest, Cancel first.
    if (ANDROID) return chooseOne({ title: question.title, message: question.text, options: [...answers.map(a => a.text), t('Cancel')], cancelButtonIndex: answers.length }, choice => answers[choice]?.onPress())
    Alert.alert(question.title, question.text, [...answers, { text: t('Cancel'), style: 'cancel' }])
  }
  return (
    <SettingsPage key={changing ? 'prompt' : 'viewer'} plain={!changing} title={summary?.title ?? t('Live artifacts')} subtitle={subtitle}
      buttons={summary && !changing ? 1 : 0} refresh={summary && connected ? { busy, run: reread } : undefined}>
      {summary && !changing && <Toolbar placement="right">
        <Toolbar.Menu icon="ellipsis" accessibilityLabel={t('More')}>
          <Toolbar.Label>{t('More')}</Toolbar.Label>
          {editor.enabled && <Toolbar.MenuAction icon="tablecells" onPress={() => editor.open('list')}>
            {`${t('Records')} · ${editor.count}`}
          </Toolbar.MenuAction>}
          <Toolbar.MenuAction icon="arrow.clockwise" subtitle={[refreshed, next].filter(Boolean).join(' · ')} disabled={busy || !connected} onPress={refresh}>
            {busy ? t('Checking…') : t('Refresh now')}
          </Toolbar.MenuAction>
          <Toolbar.MenuAction icon="square.and.pencil" subtitle={t('Ask in chat')} disabled={!connected} onPress={() => setChanging(true)}>
            {t('Change')}
          </Toolbar.MenuAction>
        </Toolbar.Menu>
      </Toolbar>}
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
