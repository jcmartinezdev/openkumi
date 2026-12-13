// Dashboards: each as a card with its first number and recent readings, pinned first, an open alert
// above them all. With none yet, the page is the start of one; with some, + starts one in a sheet.
import { useEffect, useState } from 'react'
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native'
import { Stack, useLocalSearchParams, useRouter } from 'expo-router'
import type { DashboardSummary } from '@openkumi/shared'
import { boardName, draftItemOf, useBoards, when } from '@openkumi/client/dashboards'
import { t } from '@openkumi/client/i18n'
import { api, useStore } from '@openkumi/client/store'
import { BoardCard, BotSheet, SheetBar, StartForm } from '../../src/DashboardParts'
import { Glyph } from '../../src/icons'
import { Avatar, Note, Row, Section, SettingsPage } from '../../src/SettingsUi'
import { useTheme } from '../../src/theme'

/** The list, or one bot's, or the archived ones, as the address says. As the first screen's tab (`tab`), the list under the tab's title. */
export default function DashboardList({ tab = false }: { tab?: boolean }) {
  const router = useRouter()
  const theme = useTheme()
  const { bot: only, id, archived } = useLocalSearchParams<{ bot?: string; id?: string; archived?: string }>()
  const bots = useStore((s) => s.bots)
  const connected = useStore((s) => s.connected)
  const owner = bots.find((b) => b.id === only)
  const boards = useBoards(owner?.id)
  const [starting, setStarting] = useState(false)
  const [bot, setBot] = useState(owner?.id ?? bots[0]?.id ?? '')
  const [picking, setPicking] = useState(false)
  const [error, setError] = useState('')
  // A link from before the dashboards had pages of their own, or from a bot's draft card in its chat.
  useEffect(() => {
    const draft = draftItemOf(id)
    if (draft) router.replace({ pathname: '/dashboards/edit', params: { draft: String(draft) } })
    else if (id && id !== 'new') router.replace({ pathname: '/dashboards/[id]', params: { id } })
  }, [id, router])
  useEffect(() => {
    if (!bots.some((b) => b.id === bot) && bots[0]) setBot(owner?.id ?? bots[0].id)
  }, [bots, bot, owner])

  const open = (d: DashboardSummary) => router.push({ pathname: '/dashboards/[id]', params: { id: d.id } })
  const build = (params: Record<string, string>) => {
    setStarting(false)
    router.push({ pathname: '/dashboards/edit', params: { bot, ...params } })
  }
  const start = (
    <StartForm bot={bot} pickBot={() => setPicking(true)} draft={(prompt) => build({ prompt })} starter={(starter) => build({ starter })} empty={() => build({})} />
  )
  const title = archived ? t('Archived dashboards') : (owner?.name ?? boardName())
  if (!boards) return <SettingsPage title={title} tab={tab}><Note>{t('Dashboards unavailable')}</Note></SettingsPage>

  if (archived) {
    return (
      <SettingsPage title={title} subtitle={owner ? boardName() : undefined}>
        {!!error && <Note tone="error">{error}</Note>}
        {boards.archived.length ? (
          <Section inset={62} footer={t('Restored dashboards come back paused.')}>
            {boards.archived.map((d) => (
              <Row key={d.id} leading={<Avatar bot={bots.find((b) => b.id === d.botId)} size={34} />} label={d.title} detail={t('Archived {time}', { time: when(d.updated) })} onPress={() => open(d)}>
                <Pressable
                  accessibilityRole="button"
                  disabled={!connected}
                  onPress={() => api('PATCH', '/api/dashboards/' + encodeURIComponent(d.id), { revision: d.revision, action: 'paused' }).catch((e) => setError(e.message))}
                  style={[styles.restore, { backgroundColor: theme.bubble }]}
                >
                  <Text style={{ color: theme.text, fontWeight: '600', fontSize: 14.5 }}>{t('Restore')}</Text>
                </Pressable>
              </Row>
            ))}
          </Section>
        ) : (
          <Note>{t('No archived dashboards')}</Note>
        )}
      </SettingsPage>
    )
  }

  const live = boards.pinned.length + boards.others.length
  return (
    <SettingsPage title={title} subtitle={owner ? boardName() : undefined} buttons={live ? 1 : 0} tab={tab}>
      {live > 0 && (
        <Stack.Toolbar placement="right">
          <Stack.Toolbar.Button icon="plus" accessibilityLabel={t('New dashboard')} disabled={!bots.length} onPress={() => setStarting(true)}>
            {t('New dashboard')}
          </Stack.Toolbar.Button>
        </Stack.Toolbar>
      )}
      {!connected && <Note tone="error">{t('Reconnecting…')}</Note>}
      {live === 0 ? (
        <View style={{ gap: 18 }}>
          <View style={{ gap: 6 }}>
            <Text accessibilityRole="header" style={[styles.big, { color: theme.text }]}>{owner ? t('What should {bot} keep an eye on?', { bot: owner.name }) : t('What should a bot keep an eye on?')}</Text>
            <Text style={[styles.sub, { color: theme.muted }]}>{t('It reads the numbers on a schedule and draws them, with no model.')}</Text>
          </View>
          {start}
        </View>
      ) : (
        <View style={{ gap: 22 }}>
          {boards.alerts.map((d) => (
            <Pressable key={d.id} accessibilityRole="button" onPress={() => open(d)} style={({ pressed }) => [styles.banner, { backgroundColor: theme.runTint }, pressed && { opacity: 0.7 }]}>
              <Glyph name="bell" size={20} color={theme.runText} weight={2} />
              <View style={{ flex: 1, gap: 2 }}>
                <Text style={{ color: theme.text, fontSize: 15.5, fontWeight: '600' }}>{d.notice!.body}</Text>
                <Text style={{ color: theme.runText, fontSize: 13 }}>{d.title}</Text>
              </View>
            </Pressable>
          ))}
          {boards.pinned.length > 0 && (
            <View style={{ gap: 8 }}>
              <Text accessibilityRole="header" style={[styles.heading, { color: theme.muted }]}>{t('Pinned')}</Text>
              <View style={styles.grid}>{boards.pinned.map((d) => <BoardCard key={d.id} d={d} wide onPress={() => open(d)} />)}</View>
            </View>
          )}
          {boards.others.length > 0 && (
            <View style={{ gap: 8 }}>
              {boards.pinned.length > 0 && <Text accessibilityRole="header" style={[styles.heading, { color: theme.muted }]}>{t('All')}</Text>}
              <View style={styles.grid}>{boards.others.map((d) => <BoardCard key={d.id} d={d} onPress={() => open(d)} />)}</View>
            </View>
          )}
          {boards.archived.length > 0 && (
            <Section>
              <Row icon="inbox" label={t('Archived')} trailing={<Text style={{ color: theme.faint, fontSize: 16 }}>{boards.archived.length}</Text>} opens onPress={() => router.push({ pathname: '/dashboards', params: { archived: '1', ...(owner ? { bot: owner.id } : {}) } })} />
            </Section>
          )}
        </View>
      )}
      {starting && (
        <Modal presentationStyle="pageSheet" visible onRequestClose={() => setStarting(false)} animationType="slide">
          <SheetBar title={t('New dashboard')} left={t('Cancel')} onLeft={() => setStarting(false)} />
          <ScrollView keyboardShouldPersistTaps="handled" keyboardDismissMode="interactive" automaticallyAdjustKeyboardInsets style={{ backgroundColor: theme.group }} contentContainerStyle={styles.sheet}>
            {start}
          </ScrollView>
          {picking && <BotSheet chosen={bot} choose={setBot} close={() => setPicking(false)} />}
        </Modal>
      )}
      {picking && !starting && <BotSheet chosen={bot} choose={setBot} close={() => setPicking(false)} />}
    </SettingsPage>
  )
}

const styles = StyleSheet.create({
  big: { fontSize: 26, fontWeight: '700', letterSpacing: -0.5, lineHeight: 31 },
  sub: { fontSize: 15, lineHeight: 20 },
  heading: { fontSize: 13, fontWeight: '600', textTransform: 'uppercase', letterSpacing: 0.4, paddingHorizontal: 4 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  banner: { flexDirection: 'row', gap: 11, alignItems: 'flex-start', borderRadius: 14, paddingHorizontal: 14, paddingVertical: 12 },
  restore: { height: 32, paddingHorizontal: 13, borderRadius: 16, justifyContent: 'center' },
  sheet: { paddingHorizontal: 16, paddingTop: 4, paddingBottom: 48, gap: 18 },
})
