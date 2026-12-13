// One automation: how it stands and its runs (each opens like a conversation), then a form to
// change it, saved with the button in the bar. "new" makes one, for `botId` when given. Unlike the
// settings, an automation is saved when it is whole, as on the computer. One that watches something,
// or starts when an app calls, shows that; it is set up on the computer or by a bot and kept as it is here.
// The prompt is written on a screen of its own (prompt.tsx), into this form; leaving the form with
// changes not saved asks first. What its runs work on is its bot's model, or one picked for it in the
// model sheet, which writes into this form too.
import { useEffect, useState } from 'react'
import { ActionSheetIOS, ActivityIndicator, Alert, Pressable, StyleSheet, Text, TextInput, View } from 'react-native'
import { Stack, useLocalSearchParams, usePreventRemove, useRouter } from 'expo-router'
import DateTimePicker from '@react-native-community/datetimepicker'
import * as Haptics from 'expo-haptics'
import type { Schedule, Automation, Between, RunsOn } from '@openkumi/shared'
import { api, useStore, useSuperpowers } from '@openkumi/client/store'
import { runsOnLabel, useModelLists } from '@openkumi/client/models'
import { DAY_LETTERS, DAY_NAMES, type HomeTrigger, WEEK, homeToSend, hoursDays, hoursLabel, hoursTrouble, lastRunStatus, localZone, lookLabel, madeBy, moment, nextRun, onHomeByRule, runStatus, runTime, trouble, useRuns, watchEvery, watchLabel } from '@openkumi/client/automations'
import { useHandoff } from '../../src/handoff'
import { Avatar, Field, Note, Row, Section, Segments, SettingsPage, SwitchRow } from '../../src/SettingsUi'
import { useAppearance, useTheme } from '../../src/theme'
import { locale, t, tx } from '@openkumi/client/i18n'

interface Draft {
  botId: string
  title: string
  prompt: string
  /** What its runs work on, or null for what its bot runs on. */
  runsOn: RunsOn | null
  /** Whether a run that finds nothing stays among its runs, and is not passed on. Saved for every kind of automation, a watch's too. */
  onlyNews: boolean
  /** Whether the first screen names it when it runs next, as chosen or as saved; null to follow the rule for what starts it. */
  onHome: boolean | null
  enabled: boolean
  /** How it goes by the clock, or 'watch' for one that does not: it runs when something changes, or when an app calls. */
  kind: Schedule['type'] | 'watch'
  /** For "once": when, as a moment in time. */
  at: number
  /** For "daily": "HH:MM" on the clock of the computer running OpenKumi. */
  time: string
  /** For "daily", and for "interval" when it keeps to hours. */
  days: number[]
  /** For "interval": as typed. */
  every: string
  unit: 'minutes' | 'hours'
  /** For "interval": whether it runs only between two times of day, and which, on the same clock as `time`. */
  hours: boolean
  from: string
  until: string
}

function draftOf(automation: Automation | undefined, botId: string): Draft {
  const trigger = automation?.trigger
  const s = trigger?.kind === 'time' ? trigger.schedule : undefined
  const nextHour = new Date()
  nextHour.setHours(nextHour.getHours() + 1, 0, 0, 0)
  const hourly = s?.type === 'interval' && s.minutes % 60 === 0
  const between = s?.type === 'interval' ? s.between : undefined
  return {
    botId: automation?.botId ?? botId,
    title: automation?.title ?? '',
    prompt: automation?.prompt ?? '',
    runsOn: automation?.runsOn ?? null,
    onlyNews: automation?.onlyNews ?? false,
    onHome: automation?.onHome ?? null,
    enabled: automation?.enabled ?? true,
    kind: trigger && trigger.kind !== 'time' ? 'watch' : (s?.type ?? 'daily'),
    at: s?.type === 'once' ? s.at : nextHour.getTime(),
    time: s?.type === 'daily' ? s.time : '08:00',
    days: s?.type === 'daily' ? s.days : (between?.days ?? []),
    every: String(s?.type === 'interval' ? (hourly ? s.minutes / 60 : s.minutes) : 1),
    unit: s?.type === 'interval' && !hourly ? 'minutes' : 'hours',
    hours: !!between,
    from: between?.from ?? '07:00',
    until: between?.until ?? '21:00',
  }
}

const minutesOf = (d: Draft) => Number(d.every) * (d.unit === 'hours' ? 60 : 1)
/** All seven days is every day, which the server keeps as none: so a saved automation matches its form. */
const daysOf = (d: Draft) => (d.days.length === 7 ? [] : d.days)
const hoursOf = (d: Draft): Between => ({ from: d.from, until: d.until, days: daysOf(d) })
/** What starts it, as far as the rule for the first screen reads it. A watch and an app's calls are alike to it. */
const homeTrigger = (d: Draft): HomeTrigger => (d.kind === 'watch' ? { kind: 'watch' } : { kind: 'time', schedule: { type: d.kind, minutes: d.kind === 'interval' ? minutesOf(d) : undefined } })
/** Whether the first screen names it, as the switch shows it: as chosen, else by the rule. */
const shownOnHome = (d: Draft) => d.onHome ?? onHomeByRule(homeTrigger(d))

/** What the server is sent for a draft. An interval is sent with its hours, or with null for none: one sent without them keeps the ones it had. */
function bodyOf(d: Draft) {
  const schedule: Schedule | { type: 'interval'; minutes: number; between: Between | null } =
    d.kind === 'once' ? { type: 'once', at: d.at }
    : d.kind === 'daily' ? { type: 'daily', time: d.time, days: daysOf(d) }
    : { type: 'interval', minutes: minutesOf(d), between: d.hours ? hoursOf(d) : null }
  return { botId: d.botId, title: d.title.trim(), prompt: d.prompt.trim(), runsOn: d.runsOn, onlyNews: d.onlyNews, onHome: d.onHome, enabled: d.enabled, trigger: d.kind === 'watch' ? undefined : { kind: 'time' as const, schedule } }
}

/** A time of day as the picker takes it: today, at that time. Only the hours and minutes are read back. */
const clockDate = (time: string) => {
  const [h, m] = time.split(':').map(Number)
  const d = new Date()
  d.setHours(h, m, 0, 0)
  return d
}
const pad = (n: number) => String(n).padStart(2, '0')
const clockOf = (d: Date) => `${pad(d.getHours())}:${pad(d.getMinutes())}`

const KINDS = [['daily', t('At a time')], ['interval', t('Every so often')], ['once', t('Once')]] as const

export default function AutomationPage() {
  const theme = useTheme()
  const appearance = useAppearance()
  const router = useRouter()
  const { id, botId } = useLocalSearchParams<{ id: string; botId?: string }>()
  const automation = useStore((s) => s.automations.find((t) => t.id === id))
  const bots = useStore((s) => s.bots)
  const zone = useStore((s) => s.about.timeZone)
  // A server from before there were hours would drop them.
  const keepsHours = useStore((s) => !!s.about.hours)
  const [draft, setDraft] = useState(() => draftOf(automation, botId || (bots[0]?.id ?? '')))
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const change = (patch: Partial<Draft>) => setDraft((d) => ({ ...d, ...patch }))
  const bot = bots.find((b) => b.id === draft.botId)
  const promptKey = `automation:${id}`
  useHandoff(promptKey, draft.prompt, (prompt) => change({ prompt }))
  // The model sheet reads what the runs work on from here, and writes what is picked there back.
  const modelKey = `automation-model:${id}`
  useHandoff(modelKey, draft.runsOn ? JSON.stringify(draft.runsOn) : '', (picked) => change({ runsOn: picked ? JSON.parse(picked) : null }))
  const providers = useStore((s) => s.providers)
  const lists = useModelLists(draft.runsOn ? [draft.runsOn.provider] : [])
  /** Set once leaving is meant: after Discard, or once the automation is made or deleted. */
  const [leaving, setLeaving] = useState(false)
  const unsaved = id === 'new' ? !!(draft.title.trim() || draft.prompt.trim()) : !!automation && JSON.stringify(bodyOf(draft)) !== JSON.stringify(bodyOf(draftOf(automation, automation.botId)))
  usePreventRemove(unsaved && !leaving, ({ repeat }) =>
    Alert.alert(id === 'new' ? t('Discard this automation?') : t('Discard your changes?'), id === 'new' ? t('It has not been made yet.') : t('What you changed is not saved.'), [
      { text: t('Keep editing'), style: 'cancel' },
      { text: t('Discard'), style: 'destructive', onPress: () => (setLeaving(true), repeat()) },
    ]),
  )
  useEffect(() => void (leaving && !unsaved && router.back()), [leaving])

  // Deleted, here or elsewhere, while open.
  // Before anything returns: a hook after it would not run every time. The catalog names what an app calls about.
  useSuperpowers()
  if (id !== 'new' && !automation) return null

  // Only what was changed is sent, so that an automation's schedule is not started over by renaming it, and a watch stays as it is.
  const body = bodyOf(draft)
  const saved = automation && bodyOf(draftOf(automation, automation.botId))
  const changed = saved ? (Object.keys(body) as (keyof typeof body)[]).filter((k) => JSON.stringify(body[k]) !== JSON.stringify(saved[k])) : []
  const hours = draft.kind === 'interval' && draft.hours
  const hoursWrong = hours ? hoursTrouble(minutesOf(draft), hoursOf(draft)) : null
  const ready = !!body.title && !!body.prompt && !!bot && (draft.kind !== 'interval' || Number(draft.every) > 0) && !hoursWrong
  const { runs, more, showOlder, error: runsError } = useRuns(automation?.id)
  const running = automation?.lastStatus === 'running'
  const watch = automation?.trigger.kind === 'watch' ? automation.trigger.watch : undefined
  const hook = automation?.trigger.kind === 'hook' ? automation.trigger.hook : undefined
  /** What the app calls about, by name, for the ones this automation runs on. */
  const caller = useStore((s) => s.superpowers.find((p) => p.id === hook?.power))
  const called = caller?.hooks?.events ?? []
  const otherZone = !!zone && zone !== localZone()

  const run = async (fn: () => Promise<unknown>) => {
    setBusy(true)
    setError('')
    try {
      await fn()
    } catch (e) {
      setError((e as Error).message)
    }
    setBusy(false)
  }
  const save = () =>
    run(async () => {
      if (automation) await api('PATCH', `/api/automations/${automation.id}`, Object.fromEntries(changed.map((k) => [k, body[k]])))
      else {
        await api('POST', '/api/automations', body)
        setDraft(draftOf(undefined, draft.botId))
        setLeaving(true)
      }
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success)
    })
  const remove = () =>
    automation &&
    Alert.alert(t('Delete “{title}”?', { title: automation.title }), t('Its earlier runs stay beneath {bot}’s conversation.', { bot: bot?.name ?? t('the bot') }), [
      { text: t('Cancel'), style: 'cancel' },
      { text: t('Delete'), style: 'destructive', onPress: () => void run(async () => (await api('DELETE', `/api/automations/${automation.id}`), setDraft(draftOf(automation, automation.botId)), setLeaving(true))) },
    ])
  const pickBot = () =>
    ActionSheetIOS.showActionSheetWithOptions({ title: t('The bot that does the automation'), options: [...bots.map((b) => `${b.emoji} ${b.name}`), t('Cancel')], cancelButtonIndex: bots.length }, (i) => i < bots.length && change({ botId: bots[i].id }))
  // An environment that has not been updated yet runs every automation on its bot's model, and says nothing of it.
  const ownModel = !automation || automation.runsOn !== undefined
  // The sheet the composer opens, here for the automation: its first choice is the bot's own model.
  const pickModel = () => bot && router.push({ pathname: '/model/[botId]', params: { botId: bot.id, for: modelKey } })
  const toggleDay = (day: number) => (void Haptics.selectionAsync(), change({ days: draft.days.includes(day) ? draft.days.filter((d) => d !== day) : [...draft.days, day].sort((a, b) => a - b) }))
  const days = (
    <View accessibilityRole="none" accessibilityLabel={t('Days')} style={styles.days}>
      {WEEK.map((d) => {
        const on = draft.days.includes(d)
        return (
          <Pressable
            key={d}
            accessibilityRole="checkbox"
            accessibilityLabel={DAY_NAMES[d]}
            accessibilityState={{ checked: on }}
            hitSlop={4}
            style={[styles.day, { backgroundColor: on ? theme.primary : theme.bubble }]}
            onPress={() => toggleDay(d)}
          >
            <Text style={{ color: on ? theme.onPrimary : theme.text, fontSize: 14, fontWeight: '600' }}>{DAY_LETTERS[d]}</Text>
          </Pressable>
        )
      })}
    </View>
  )
  /** A row with a time of day on the clock of the computer running OpenKumi, picked as the daily time is. */
  const timeRow = (label: string, value: string, set: (time: string) => void) => (
    <Row label={label}>
      <DateTimePicker accessibilityLabel={label} value={clockDate(value)} mode="time" display="compact" locale={locale()} themeVariant={appearance} onValueChange={(_, d) => set(clockOf(d))} />
    </Row>
  )

  return (
    <SettingsPage title={automation ? automation.title : t('New automation')} subtitle={automation ? bot?.name : t('Automation')} buttons={1}>
      <Stack.Toolbar placement="right">
        <Stack.Toolbar.Button variant="done" disabled={busy || !ready || (!!automation && !changed.length)} onPress={save}>
          {automation ? t('Save') : t('Create')}
        </Stack.Toolbar.Button>
      </Stack.Toolbar>

      {!!error && <Note tone="error">{error}</Note>}

      {/* An automation that exists is mostly looked at for what it did, so that comes before the form. */}
      {automation && (
        <Section>
          <Row label={watch ? t('Next look') : t('Next run')} value={nextRun(automation)} />
          {watch && automation.lastCheck && <Row label={t('Last look')} value={lookLabel(automation.lastCheck)} />}
          {!!automation.lastRunAt && !!automation.lastStatus && <Row label={t('Last run')} value={`${lastRunStatus(automation, runs)}, ${moment(automation.lastRunAt)}`} />}
          <Row label={t('Made by')} value={automation.createdBy === 'user' ? t('You') : madeBy(automation, bots)} />
          <Row icon="play" label={running ? t('Running now') : t('Run now')} tone="action" disabled={busy || running} onPress={() => void run(() => api('POST', `/api/automations/${automation.id}/run`))} />
          {watch && <Row icon="search" label={t('Look now')} tone="action" disabled={busy || running} onPress={() => void run(() => api('POST', `/api/automations/${automation.id}/look`))} />}
        </Section>
      )}
      {automation && !!trouble(automation) && <Note tone="error">{trouble(automation)}</Note>}

      {automation && (
        <Section title={t('Runs')} inset={40} footer={runsError ? t('The runs could not be fetched: {error}', { error: runsError }) : runs.length ? undefined : t('Each run will be listed here, and opens like a conversation.')}>
          {runs.map((r) => (
            <Row
              key={r.id}
              leading={r.status === 'running' ? <ActivityIndicator size="small" color={theme.run} style={styles.mark} /> : <View style={[styles.mark, styles.dot, { backgroundColor: r.status === 'error' ? theme.err : theme.faint }]} />}
              label={runTime(r)}
              value={runStatus(r, automation)}
              opens
              onPress={() => router.push({ pathname: '/chat/[id]', params: { id: r.id } })}
            />
          ))}
          {more && <Row label={t('Show older runs')} tone="action" onPress={showOlder} />}
        </Section>
      )}

      {/* The prompt opens on a screen of its own, so it does not fill this one; the row says only how it stands. */}
      <Section
        title={t('Automation')}
        footer={!ownModel ? undefined : draft.runsOn ? t('Its runs work on a model of their own. What came of a run is still told to you by {bot}, on its own model.', { bot: bot?.name ?? t('the bot') }) : t('Its runs work on what {bot} runs on, whatever that is at the time.', { bot: bot?.name ?? t('the bot') })}
      >
        <Row leading={bot && <Avatar bot={bot} size={28} />} label={t('Bot')} value={bot?.name ?? t('Choose a bot')} opens onPress={pickBot} />
        <Field label={t('Name')} value={draft.title} placeholder={t('Morning brief')} onChange={(title) => change({ title })} autoCapitalize="sentences" />
        <Row
          label={t('Prompt')}
          value={!draft.prompt.trim() ? t('Required') : automation && draft.prompt.trim() !== automation.prompt ? t('Edited') : undefined}
          opens
          onPress={() => router.push({ pathname: '/automations/prompt', params: { key: promptKey, title: draft.title.trim() || automation?.title || '', bot: bot?.name ?? '' } })}
        />
        {ownModel && <Row label={t('Model')} value={draft.runsOn ? runsOnLabel(draft.runsOn, lists, providers) : t('Same as {bot}', { bot: bot?.name ?? t('the bot') })} opens disabled={!bot} onPress={pickModel} />}
        {/* An environment that has not been updated yet passes on every run. */}
        {(!automation || automation.onlyNews !== undefined) && (
          <SwitchRow label={t('Only when there’s news')} detail={t('A run that finds nothing stays in Runs; nothing comes to the conversation.')} value={draft.onlyNews} onChange={(onlyNews) => change({ onlyNews })} />
        )}
        {/* An environment that has not been updated yet lists whatever the rule says in Today. */}
        {(!automation || automation.onHome !== undefined) && (
          <SwitchRow
            label={t('Show in Today')}
            detail={t('Listed under Automations today on the Today tab. It runs either way. Watches, app calls and anything that runs more than once an hour start off.')}
            value={shownOnHome(draft)}
            onChange={(shown) => change({ onHome: homeToSend(shown, homeTrigger(draft)) })}
          />
        )}
      </Section>

      <Section
        title={t('When')}
        footer={
          hook ? t('A run is told what happened by id alone, and reads the rest in {app} itself. What it runs on is changed on the computer, or by asking {bot}.', { app: hook.app, bot: bot?.name ?? t('the bot') })
          : draft.kind === 'watch' ? t('Looked at by OpenKumi itself, which starts a run only when it changed. What it watches is changed on the computer, or by asking {bot}.', { bot: bot?.name ?? t('the bot') })
          : draft.kind === 'daily' ? (otherZone ? t('In {zone}, the time zone of the computer running OpenKumi.', { zone }) : draft.days.length ? undefined : t('Every day. Choose days to run on those only.'))
          : hoursWrong ? <Note tone="error">{hoursWrong}</Note>
          : hours ? `${hoursLabel(minutesOf(draft), hoursOf(draft))}, ${hoursDays(daysOf(draft))}.${otherZone ? ` ${t('In {zone}, the time zone of the computer running OpenKumi.', { zone })}` : ''}`
          : draft.kind === 'interval' ? t('Counted from when it is turned on, or from the run before. At most every 5 minutes.')
          : undefined
        }
      >
        {draft.kind !== 'watch' && (
          <View style={styles.pad}>
            <Segments label={tx('how it runs', 'Runs')} value={draft.kind} options={KINDS} onChange={(kind) => change({ kind })} />
          </View>
        )}
        {hook && <Row label={t('When {app} calls', { app: hook.app })} detail={hook.events.length ? hook.events.map((id) => called.find((e) => e.id === id)?.name ?? id).join(' · ') : t('About anything it calls about')} />}
        {watch && <Row label={t('When this changes')} detail={watchLabel(watch)} />}
        {watch && <Row label={t('Looks')} value={watchEvery(watch)} />}
        {draft.kind === 'daily' && (
          <Row label={t('Time')}>
            <DateTimePicker
              value={clockDate(draft.time)}
              mode="time"
              display="compact"
              locale={locale()}
              themeVariant={appearance}
              onValueChange={(_, d) => change({ time: clockOf(d) })}
            />
          </Row>
        )}
        {draft.kind === 'daily' && days}
        {draft.kind === 'interval' && (
          <Row label={t('Every')}>
            <View style={styles.every}>
              <TextInput
                accessibilityLabel={t('How many')}
                style={[styles.number, { color: theme.text, backgroundColor: theme.bubble }]}
                value={draft.every}
                onChangeText={(every) => change({ every: every.replace(/[^0-9]/g, '') })}
                keyboardType="number-pad"
                maxLength={4}
                selectTextOnFocus
              />
              <View style={{ width: 150 }}>
                <Segments label={t('Unit')} value={draft.unit} options={[['minutes', t('minutes')], ['hours', t('hours')]]} onChange={(unit) => change({ unit })} />
              </View>
            </View>
          </Row>
        )}
        {draft.kind === 'interval' && keepsHours && <SwitchRow label={t('Only between')} value={draft.hours} onChange={(on) => change({ hours: on })} />}
        {hours && timeRow(tx('time of day', 'From'), draft.from, (from) => change({ from }))}
        {hours && timeRow(t('Until'), draft.until, (until) => change({ until }))}
        {hours && days}
        {draft.kind === 'once' && (
          <Row label={t('Date')}>
            <DateTimePicker value={new Date(draft.at)} mode="datetime" display="compact" locale={locale()} minimumDate={new Date()} themeVariant={appearance} onValueChange={(_, d) => change({ at: d.getTime() })} />
          </Row>
        )}
        <SwitchRow label={t('Turned on')} detail={t('When off, it does not run by itself. It can still be run by hand.')} value={draft.enabled} onChange={(enabled) => change({ enabled })} />
      </Section>

      {automation && (
        <Section>
          <Row label={t('Delete automation')} tone="destructive" disabled={busy} onPress={remove} />
        </Section>
      )}
    </SettingsPage>
  )
}

const styles = StyleSheet.create({
  pad: { padding: 12 },
  mark: { width: 14, alignItems: 'center' },
  dot: { width: 8, height: 8, borderRadius: 4, marginHorizontal: 3 },
  days: { flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: 16, paddingVertical: 12 },
  day: { width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center' },
  every: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  number: { width: 56, height: 34, borderRadius: 8, textAlign: 'center', fontSize: 16 },
})
