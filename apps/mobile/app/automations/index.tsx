// Every automation of every bot: the phone's version of the computer's Automations page,
// reached from the bottom of the list of bots (as from the bottom of the computer's sidebar) and
// from Settings. They are listed under the bot that does each, in the order of the list of bots,
// with what needs a look above them. Each opens to its runs and a form to change it; + makes a new one.
// Opened from a bot's settings (`bot`), it lists that bot's alone, and + makes one for it.
import { Alert, StyleSheet, Switch, Text, View } from 'react-native'
import { useLocalSearchParams, useRouter } from 'expo-router'
import type { Automation } from '@openkumi/shared'
import { api, useStore } from '@openkumi/client/store'
import { bySoonest, groupByBot, localZone, needsLook, overview, problem, standing, triggerLabel, trouble } from '@openkumi/client/automations'
import { useBotOrder } from '@openkumi/client/bots'
import { runsOnLabel, useModelLists } from '@openkumi/client/models'
import { FaceHead } from '../../src/Mascot'
import { useSession } from '../../src/session'
import { Avatar, Note, Row, Section, SettingsPage } from '../../src/SettingsUi'
import { useTheme } from '../../src/theme'
import { t } from '@openkumi/client/i18n'
import { Toolbar } from '../../src/Toolbar'

export default function Automations() {
  const router = useRouter()
  const theme = useTheme()
  const { server } = useSession()
  const { bot: only } = useLocalSearchParams<{ bot?: string }>()
  const every = useStore((s) => s.automations)
  const automations = only ? every.filter((a) => a.botId === only) : every
  const all = useStore((s) => s.bots)
  const zone = useStore((s) => s.about.timeZone)
  const main = all.length > 1 ? all[0] : undefined
  const ofBot = only ? all.find((b) => b.id === only) : undefined
  // In the order of the list of bots, so each bot is where the owner looks for it.
  const { bots } = useBotOrder()
  const groups = groupByBot(automations, bots)
  const attention = automations.filter(needsLook).sort(bySoonest)

  return (
    <SettingsPage title={t('Automations')} subtitle={ofBot?.name ?? server?.name} buttons={1}>
      <Toolbar placement="right">
        <Toolbar.Button icon="plus" accessibilityLabel={t('New automation')} disabled={!all.length} onPress={() => router.push({ pathname: '/automations/[id]', params: { id: 'new', ...(only ? { botId: only } : {}) } })}>
          {t('New automation')}
        </Toolbar.Button>
      </Toolbar>

      {automations.length > 0 && <Note>{overview(automations).join(' · ')}</Note>}

      {attention.length > 0 && (
        <Section title={t('Needs a look')} inset={60}>
          {attention.map((automation) => <AutomationRow key={automation.id} automation={automation} attention />)}
        </Section>
      )}

      {groups.map(({ botId, bot, automations: own }) => (
        <Section
          key={botId}
          heading={
            <View accessibilityRole="header" style={styles.heading}>
              <FaceHead bot={bot} size={32} />
              <Text style={[styles.name, { color: theme.text }]} numberOfLines={1}>{bot?.name ?? botId}</Text>
              <Text style={[styles.count, { color: theme.faint }]}>{own.length}</Text>
            </View>
          }
        >
          {own.map((automation) => <AutomationRow key={automation.id} automation={automation} />)}
        </Section>
      ))}

      {!automations.length && (
        <Section>
          <Row label={t('No automations yet')} detail={t('Tap + to make one, or ask a bot, for example “every weekday at 8, send me a short news brief” or “tell me when this page changes”.')} />
        </Section>
      )}

      {!!zone && zone !== localZone() && <Note>{t('Times of day are kept in {zone}, the time zone of the computer running OpenKumi.', { zone })}</Note>}
      <Note>
        {t('An automation gives a bot a prompt without you asking: at set times, or when something it watches changes. Each run happens in the background, beneath the bot’s conversation, and the bot tells you what came of it. Bots make automations too, only for themselves, and change only the ones they made.')}
        {main ? ` ${t('{emoji} {name}, the first bot, is the main assistant: it can make, change and delete automations for every bot.', { emoji: main.emoji, name: main.name })}` : ''}
      </Note>
    </SettingsPage>
  )
}

/**
 * One automation: when it runs, and when it runs next. Under its bot the bot goes without saying;
 * under "Needs a look" its head and name come first, and what is wrong takes the second line.
 */
function AutomationRow({ automation, attention = false }: { automation: Automation; attention?: boolean }) {
  const theme = useTheme()
  const router = useRouter()
  const bot = useStore((s) => s.bots.find((b) => b.id === automation.botId))
  const zone = useStore((s) => s.about.timeZone)
  // One with a model of its own names it.
  const providers = useStore((s) => s.providers)
  const lists = useModelLists(automation.runsOn ? [automation.runsOn.provider] : [])
  const wrong = attention ? problem(automation) : trouble(automation)
  const line = (text: string, color: string) => <Text style={{ color, fontSize: 13.5, lineHeight: 18 }} numberOfLines={1}>{text}</Text>
  const when = [
    attention && (bot?.name ?? automation.botId),
    triggerLabel(automation.trigger, zone),
    automation.runsOn && t('on {model}', { model: runsOnLabel(automation.runsOn, lists, providers) }),
    !attention && automation.onlyNews && t('only when there’s news'),
  ].filter(Boolean).join(' · ')
  return (
    <Row
      leading={attention ? <Avatar bot={bot} /> : undefined}
      label={automation.title}
      detail={
        <>
          {line(when, theme.faint)}
          {attention ? line(wrong ?? '', theme.err) : line(automation.lastStatus === 'running' ? t('Running now') : standing(automation), wrong ? theme.err : automation.lastStatus === 'running' ? theme.run : theme.faint)}
        </>
      }
      onPress={() => router.push({ pathname: '/automations/[id]', params: { id: automation.id } })}
    >
      <Switch
        accessibilityLabel={t('{title} is on', { title: automation.title })}
        value={automation.enabled}
        trackColor={{ true: theme.switch }}
        onValueChange={(enabled) => api('PATCH', `/api/automations/${automation.id}`, { enabled }).catch((e) => Alert.alert(t('Not saved'), (e as Error).message))}
      />
    </Row>
  )
}

const styles = StyleSheet.create({
  heading: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 16, paddingBottom: 2 },
  name: { flexShrink: 1, fontSize: 15, fontWeight: '600' },
  count: { marginLeft: 'auto', fontSize: 13 },
})
