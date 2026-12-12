// One bot's settings, as its owner sets them: the computer's page for the bot (Settings › Bots).
// What the bot knows (its AGENTS.md and memory) it writes itself, in its workspace, which opens
// from here; the rest is what it can do. Lists (what it keeps an eye on, its looks, superpowers,
// automations, logins, secrets, channels) are a row each with how many there are, and open on a
// page of their own, so this page stays short.
import { useEffect, useState } from 'react'
import { ActionSheetIOS, Alert, Pressable, StyleSheet, Text } from 'react-native'
import { useLocalSearchParams, useRouter } from 'expo-router'
import type { Bot, ProactivePace } from '@openkumi/shared'
import { windowCount } from '@openkumi/client/browser'
import { useVoiceChoices } from '@openkumi/client/calls'
import { useBotId, useBotOrder } from '@openkumi/client/bots'
import { api, useFiles, useStore, useSuperpowers } from '@openkumi/client/store'
import { moment } from '@openkumi/client/automations'
import { ABOUT_AUTOMATIC, LOOKS, PROACTIVE, THINGS, hasProactive, lookNow, paceOptions, proactiveInShort, standing, useProactive } from '@openkumi/client/proactive'
import { inShort, summarize } from '@openkumi/client/workspace'
import { loginsOf, plainSecretsOf, useSecrets } from '@openkumi/client/secrets'
import { boardName } from '@openkumi/client/dashboards'
import { ACTIVE } from '@openkumi/client/superpowers'
import { channelsOfBot, useChannels, useMe } from '@openkumi/client/channels'
import { describeLook } from '@openkumi/client/mascot'
import { t, tx } from '@openkumi/client/i18n'
import { ProviderIcon } from '../../../src/icons'
import { useBotModel } from '../../../src/ModelChip'
import { Count, Field, ICON_INSET, Row, Section, SettingsPage, Slot, SwitchRow } from '../../../src/SettingsUi'
import { check, standingOf, useStatuses } from '../../../src/superpowers'
import { useTheme } from '../../../src/theme'
import { Mascot } from '../../../src/Mascot'

const upper = (text: string) => text.charAt(0).toUpperCase() + text.slice(1)

export default function BotSettings() {
  const theme = useTheme()
  const router = useRouter()
  const params = useLocalSearchParams<{ botId: string }>()
  // Its id may change while this is open, here or on another device: the screen goes on with the bot.
  const botId = useBotId(params.botId)
  const stored = useStore((s) => s.bots.find((b) => b.id === botId))
  const main = useStore((s) => s.bots[0]?.id === botId && s.bots.length > 1)
  // The main assistant is always listed, even while it is the only bot.
  const first = useStore((s) => s.bots[0]?.id === botId)
  const order = useBotOrder()
  const browser = useStore((s) => s.browsers[botId])
  // Fetched as the screen opens, to tell whether any of the bot's superpowers needs a look.
  const { superpowers: powers } = useSuperpowers()
  const statuses = useStatuses(botId)
  const { entries } = useFiles(botId)
  const { data: vault } = useSecrets(botId)
  const logins = vault && loginsOf(vault.secrets)
  const secrets = vault && plainSecretsOf(vault.secrets)
  const dashboards = useStore(s => s.dashboards?.filter(d => d.botId === botId && d.status !== 'archived').length)
  const automations = useStore((s) => s.automations.filter((a) => a.botId === botId).length)
  const calls = useStore((s) => s.calls)
  const voices = useVoiceChoices(stored?.voice ?? '')
  const channels = useChannels()
  const me = useMe()
  const proactive = useProactive(botId).data
  const [looking, setLooking] = useState(false)
  const [moving, setMoving] = useState(false)
  /** What was just changed, shown at once instead of when the server has said so. */
  const [changed, setChanged] = useState<Partial<Bot> | null>(null)
  // Nothing connects until it is needed, so how the bot's services stand is asked for here.
  useEffect(() => void check(botId).catch(() => {}), [botId])
  useEffect(() => setChanged(null), [stored])

  // Gone, because it was deleted here or elsewhere.
  if (!stored) return null
  const bot = { ...stored, ...changed }
  const own = powers.filter((power) => bot.superpowers.includes(power.id))
  const troubled = own.filter((power) => standingOf(bot.id, power, statuses?.[power.id]).tone === 'bad').length
  // Ones that cannot be read any more (the key changed): they need entering again.
  const badLogins = (logins ?? []).filter((login) => login.problem).length
  const badSecrets = (secrets ?? []).filter((secret) => secret.problem).length
  const inChannels = channelsOfBot(channels, me, bot.id).length

  const save = (patch: Partial<Bot>) => {
    setChanged((before) => ({ ...before, ...patch }))
    api('PATCH', `/api/bots/${bot.id}`, patch).catch((e) => (setChanged(null), Alert.alert(t('Not saved'), (e as Error).message)))
  }
  // The id is what the other bots, automations and links name the bot by: changed only with a yes, never by a field that was merely left.
  const changeId = () =>
    Alert.prompt(
      t('Change id'),
      t('What the other bots and automations call {name} by, and the name of its folder: lower-case letters, digits and “-”. The old id still reaches it.', { name: bot.name }),
      [
        { text: t('Cancel'), style: 'cancel' },
        {
          text: t('Change'),
          onPress: (typed?: string) => {
            const id = (typed ?? '').trim()
            if (!id || id === bot.id) return
            setMoving(true)
            api('POST', `/api/bots/${bot.id}/move`, { id })
              .catch((e) => Alert.alert(t('Id not changed'), (e as Error).message))
              .finally(() => setMoving(false))
          },
        },
      ],
      'plain-text',
      bot.id,
    )
  const describe = () =>
    Alert.prompt(
      t('What it is for'),
      t('One line. The other bots are told it, so they know what to pass on to this bot.'),
      [
        { text: t('Cancel'), style: 'cancel' },
        { text: t('Save'), onPress: (typed?: string) => (typed ?? '').trim() !== bot.description && save({ description: (typed ?? '').trim() }) },
      ],
      'plain-text',
      bot.description,
    )
  const openLook = () => router.push({ pathname: '/settings/look/[botId]', params: { botId: bot.id } })
  const remove = () =>
    Alert.alert(t('Delete {name}?', { name: bot.name }), t('Its conversations, files, memory and saved logins are removed. This cannot be undone.'), [
      { text: t('Cancel'), style: 'cancel' },
      {
        text: t('Delete'),
        style: 'destructive',
        onPress: () => api('DELETE', `/api/bots/${bot.id}`).then(() => router.back(), (e) => Alert.alert(t('Not deleted'), (e as Error).message)),
      },
    ])
  const formerIds = bot.formerIds?.length ? ' ' + t('{count, plural, one {Its earlier id, {ids}, still reaches it.} other {Its earlier ids, {ids}, still reach it.}}', { count: bot.formerIds.length, ids: bot.formerIds.join(', ') }) : ''
  const needs = (n: number, words: string) => (n ? <Text style={{ color: theme.err, fontSize: 13.5, lineHeight: 18 }}>{words}</Text> : undefined)

  return (
    <SettingsPage title={bot.name} subtitle={t('Bot settings')}>
      <Pressable accessibilityRole="button" accessibilityLabel={t('Change {name}’s look', { name: bot.name })} style={styles.hero} onPress={openLook}>
        <Mascot look={bot.look} emoji={bot.emoji} size={120} live />
        {main && <Text style={[styles.tag, { color: theme.muted, borderColor: theme.border }]}>{t('Main assistant')}</Text>}
      </Pressable>

      <Section title={t('Identity')} footer={t('The other bots know {name} by its id and what it is for.', { name: bot.name }) + formerIds}>
        <Field label={t('Name')} value={bot.name} required onCommit={(name) => save({ name })} />
        <Row label={t('Look')} value={bot.choosingLook ? t('Choosing its look…') : describeLook(bot.look)} opens onPress={openLook} />
        <Row label={t('What it is for')} detail={bot.description || t('Not said yet')} onPress={describe} />
        <Row label={t('Id')} value={moving ? t('Changing…') : bot.id} disabled={moving} onPress={changeId} />
      </Section>

      {/* A server from before bots could be hidden keeps every bot listed. */}
      {order.hidable && (
        <Section
          title={t('Bot list')}
          footer={
            first
              ? t('{name} is your main assistant, so it is always listed.', { name: bot.name })
              : t('For a bot you use through your other bots. {name} moves to Hidden, at the bottom of the list of bots here and in your computer’s sidebar. It keeps working: other bots still reach it, its automations still run, and it still tells you when it needs you.', { name: bot.name })
          }
        >
          <SwitchRow
            label={t('Hide from the list')}
            value={order.hidden.some((b) => b.id === bot.id)}
            disabled={first}
            onChange={(on) => void order.hide(bot.id, on).catch((e) => Alert.alert(t('Not saved'), (e as Error).message))}
          />
        </Section>
      )}

      <Section title={t('Rules from you')} footer={t('{name} follows these and cannot change them. Its own instructions, which it writes and updates itself, are in its workspace.', { name: bot.name })}>
        <Field label={t('Rules')} multiline value={bot.rules} placeholder={t('For example: never send an email without asking me first.')} onCommit={(rules) => save({ rules })} />
      </Section>

      {/* A server from before proactive updates says nothing of them. */}
      {hasProactive(bot) && (
        <Section title={PROACTIVE} footer={[proactiveInShort(bot.name), bot.proactive.on && proactive && standing({ ...proactive, on: true }, bot.name)].filter(Boolean).join('\n')}>
          <SwitchRow label={t('Send proactive updates')} value={bot.proactive.on} onChange={(on) => save({ proactive: { ...bot.proactive, on } })} />
          {bot.proactive.on && (
            <Row
              label={t('How often')}
              value={paceOptions(bot.proactive.pace === 'auto' ? proactive?.current : undefined).find(([pace]) => pace === bot.proactive.pace)?.[1]}
              opens
              onPress={() => {
                const options = paceOptions(proactive?.current)
                ActionSheetIOS.showActionSheetWithOptions({ title: t('How often it looks'), message: ABOUT_AUTOMATIC(bot.name), options: [...options.map(([, label]) => label), t('Cancel')], cancelButtonIndex: options.length }, (choice) => {
                  if (choice < options.length) save({ proactive: { ...bot.proactive, pace: options[choice][0] as ProactivePace } })
                })
              }}
            />
          )}
          {bot.proactive.on && <Row label={THINGS} trailing={<Count n={proactive?.things.length} />} opens onPress={() => router.push({ pathname: '/settings/things/[botId]', params: { botId: bot.id } })} />}
          {bot.proactive.on && (
            <Row
              label={LOOKS}
              value={proactive ? (proactive.lastLook ? upper(moment(proactive.lastLook.at)) : tx('no looks', 'None yet')) : undefined}
              opens
              onPress={() => router.push({ pathname: '/settings/looks/[botId]', params: { botId: bot.id } })}
            />
          )}
          {bot.proactive.on && (
            <Row
              label={looking ? t('Looking…') : t('Look now')}
              tone="action"
              disabled={looking || !!proactive?.trouble}
              onPress={() => {
                setLooking(true)
                lookNow(bot.id).catch((e) => Alert.alert(t('Not looked'), (e as Error).message)).finally(() => setLooking(false))
              }}
            />
          )}
        </Section>
      )}

      <Section title={t('Model and voice')} inset={ICON_INSET} footer={calls?.available === false && calls.reason ? calls.reason : t('The voice on a call comes with your ChatGPT plan, through Codex, whatever {name} itself runs on.', { name: bot.name })}>
        <ModelRow bot={bot} open={() => router.push({ pathname: '/model/[botId]', params: { botId: bot.id } })} />
        <SwitchRow icon="globe" label={t('Web search')} detail={t('Use the model’s built-in search.')} value={bot.webSearch} onChange={(webSearch) => save({ webSearch })} />
        <Row icon="speaker" label={t('Voice')} value={voices?.find(([voice]) => voice === (bot.voice ?? ''))?.[1] ?? (bot.voice || t('Usual'))} disabled={!voices} opens onPress={() => router.push({ pathname: '/settings/voice/[botId]', params: { botId: bot.id } })} />
      </Section>

      <Section title={t('What it has')} inset={ICON_INSET}>
        <Row
          icon="bolt"
          label={t('Superpowers')}
          detail={needs(troubled, t('{count, plural, one {# needs a look} other {# need a look}}', { count: troubled }))}
          trailing={<Count n={bot.superpowers.length} />}
          opens
          // Opened on the ones it has, when it has any.
          onPress={() => router.push({ pathname: '/superpowers/[botId]', params: { botId: bot.id, ...(bot.superpowers.length ? { group: ACTIVE } : {}) } })}
        />
        {dashboards !== undefined && <Row icon="table" label={boardName()} trailing={<Count n={dashboards} />} opens onPress={() => router.push({ pathname: '/dashboards', params: { bot: bot.id } })} />}
        <Row icon="clock" label={t('Automations')} trailing={<Count n={automations} />} opens onPress={() => router.push({ pathname: '/automations', params: { bot: bot.id } })} />
        <Row
          icon="key"
          label={t('Logins')}
          detail={needs(badLogins, t('{count} cannot be read', { count: badLogins }))}
          trailing={<Count n={logins?.length} />}
          opens
          onPress={() => router.push({ pathname: '/settings/logins/[botId]', params: { botId: bot.id } })}
        />
        <Row
          icon="lock"
          label={t('Secrets')}
          detail={needs(badSecrets, t('{count} cannot be read', { count: badSecrets }))}
          trailing={<Count n={secrets?.length} />}
          opens
          onPress={() => router.push({ pathname: '/settings/secrets/[botId]', params: { botId: bot.id } })}
        />
        {channels.some((c) => c.me === 'joined') && <Row icon="hash" label={t('Channels')} trailing={<Count n={inChannels} />} opens onPress={() => router.push({ pathname: '/settings/channels/[botId]', params: { botId: bot.id } })} />}
      </Section>

      <Section title={t('Workspace and browser')} inset={ICON_INSET} footer={t('Show the browser window also opens it on the desktop of the computer running OpenKumi. Some sites only allow signing in that way. It takes effect the next time the browser starts.')}>
        <Row icon="folder" label={t('Explore workspace')} detail={entries ? inShort(summarize(entries)) : undefined} opens onPress={() => router.push({ pathname: '/workspace/[botId]', params: { botId: bot.id } })} />
        <Row
          icon="globe"
          label={t('Open its browser')}
          detail={browser?.running ? t('Running, with {windows} open', { windows: windowCount(browser) }) : t('Not running. It starts when the bot needs it.')}
          opens
          onPress={() => router.push({ pathname: '/browser/[botId]', params: { botId: bot.id } })}
        />
        <SwitchRow icon="monitor" label={t('Show the browser window')} value={!bot.headless} onChange={(shown) => save({ headless: !shown })} />
        {browser?.running && <Row label={t('Stop its browser')} tone="action" onPress={() => api('POST', `/api/bots/${bot.id}/browser/stop`).catch((e) => Alert.alert(t('Not stopped'), (e as Error).message))} />}
      </Section>

      <Section footer={t('Removes its conversations, files, memory and saved logins.')}>
        <Row label={t('Delete this bot')} tone="destructive" onPress={remove} />
      </Section>
    </SettingsPage>
  )
}

/** What the bot runs on; opens the same sheet as the model chip in the conversation. */
function ModelRow({ bot, open }: { bot: Bot; open: () => void }) {
  const theme = useTheme()
  const { provider, name, effort } = useBotModel(bot)
  const state = provider && !provider.connected ? t('{provider} is not connected', { provider: provider.name }) : provider?.name ?? bot.provider
  return (
    <Row
      leading={provider ? <Slot><ProviderIcon provider={provider} size={20} color={theme.text} /></Slot> : undefined}
      icon={provider ? undefined : 'cpu'}
      label={name}
      detail={[state, effort && t('{effort} reasoning', { effort })].filter(Boolean).join(' · ')}
      opens
      onPress={open}
    />
  )
}

const styles = StyleSheet.create({
  hero: { alignItems: 'center', gap: 10, marginBottom: -8 },
  tag: { fontSize: 12.5, paddingHorizontal: 8, paddingVertical: 2, borderWidth: StyleSheet.hairlineWidth, borderRadius: 6, overflow: 'hidden' },
})
