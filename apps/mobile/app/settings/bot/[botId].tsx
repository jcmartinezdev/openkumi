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
import { ACTIVE } from '@openkumi/client/superpowers'
import { channelsOfBot, useChannels, useMe } from '@openkumi/client/channels'
import { describeLook } from '@openkumi/client/mascot'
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
    api('PATCH', `/api/bots/${bot.id}`, patch).catch((e) => (setChanged(null), Alert.alert('Not saved', (e as Error).message)))
  }
  // The id is what the other bots, automations and links name the bot by: changed only with a yes, never by a field that was merely left.
  const changeId = () =>
    Alert.prompt(
      'Change id',
      `What the other bots and automations call ${bot.name} by, and the name of its folder: lower-case letters, digits and “-”. The old id still reaches it.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Change',
          onPress: (typed?: string) => {
            const id = (typed ?? '').trim()
            if (!id || id === bot.id) return
            setMoving(true)
            api('POST', `/api/bots/${bot.id}/move`, { id })
              .catch((e) => Alert.alert('Id not changed', (e as Error).message))
              .finally(() => setMoving(false))
          },
        },
      ],
      'plain-text',
      bot.id,
    )
  const describe = () =>
    Alert.prompt(
      'What it is for',
      'One line. The other bots are told it, so they know what to pass on to this bot.',
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Save', onPress: (typed?: string) => (typed ?? '').trim() !== bot.description && save({ description: (typed ?? '').trim() }) },
      ],
      'plain-text',
      bot.description,
    )
  const openLook = () => router.push({ pathname: '/settings/look/[botId]', params: { botId: bot.id } })
  const remove = () =>
    Alert.alert(`Delete ${bot.name}?`, 'Its conversations, files, memory and saved logins are removed. This cannot be undone.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: () => api('DELETE', `/api/bots/${bot.id}`).then(() => router.back(), (e) => Alert.alert('Not deleted', (e as Error).message)),
      },
    ])
  const formerIds = bot.formerIds?.length ? ` Its earlier ${bot.formerIds.length > 1 ? 'ids' : 'id'}, ${bot.formerIds.join(', ')}, still ${bot.formerIds.length > 1 ? 'reach' : 'reaches'} it.` : ''
  const needs = (n: number, words: string) => (n ? <Text style={{ color: theme.err, fontSize: 13.5, lineHeight: 18 }}>{words}</Text> : undefined)

  return (
    <SettingsPage title={bot.name} subtitle="Bot settings">
      <Pressable accessibilityRole="button" accessibilityLabel={`Change ${bot.name}’s look`} style={styles.hero} onPress={openLook}>
        <Mascot look={bot.look} emoji={bot.emoji} size={120} live />
        {main && <Text style={[styles.tag, { color: theme.muted, borderColor: theme.border }]}>Main assistant</Text>}
      </Pressable>

      <Section title="Identity" footer={`The other bots know ${bot.name} by its id and what it is for.${formerIds}`}>
        <Field label="Name" value={bot.name} required onCommit={(name) => save({ name })} />
        <Row label="Look" value={bot.choosingLook ? 'Choosing its look…' : describeLook(bot.look)} opens onPress={openLook} />
        <Row label="What it is for" detail={bot.description || 'Not said yet'} onPress={describe} />
        <Row label="Id" value={moving ? 'Changing…' : bot.id} disabled={moving} onPress={changeId} />
      </Section>

      {/* A server from before bots could be hidden keeps every bot listed. */}
      {order.hidable && (
        <Section
          title="Bot list"
          footer={
            first
              ? `${bot.name} is your main assistant, so it is always listed.`
              : `For a bot you use through your other bots. ${bot.name} moves to Hidden, at the bottom of the list of bots here and in your computer’s sidebar. It keeps working: other bots still reach it, its automations still run, and it still tells you when it needs you.`
          }
        >
          <SwitchRow
            label="Hide from the list"
            value={order.hidden.some((b) => b.id === bot.id)}
            disabled={first}
            onChange={(on) => void order.hide(bot.id, on).catch((e) => Alert.alert('Not saved', (e as Error).message))}
          />
        </Section>
      )}

      <Section title="Rules from you" footer={`${bot.name} follows these and cannot change them. Its own instructions, which it writes and updates itself, are in its workspace.`}>
        <Field label="Rules" multiline value={bot.rules} placeholder="For example: never send an email without asking me first." onCommit={(rules) => save({ rules })} />
      </Section>

      {/* A server from before proactive updates says nothing of them. */}
      {hasProactive(bot) && (
        <Section title={PROACTIVE} footer={[proactiveInShort(bot.name), bot.proactive.on && proactive && standing({ ...proactive, on: true }, bot.name)].filter(Boolean).join('\n')}>
          <SwitchRow label="Send proactive updates" value={bot.proactive.on} onChange={(on) => save({ proactive: { ...bot.proactive, on } })} />
          {bot.proactive.on && (
            <Row
              label="How often"
              value={paceOptions(bot.proactive.pace === 'auto' ? proactive?.current : undefined).find(([pace]) => pace === bot.proactive.pace)?.[1]}
              opens
              onPress={() => {
                const options = paceOptions(proactive?.current)
                ActionSheetIOS.showActionSheetWithOptions({ title: 'How often it looks', message: ABOUT_AUTOMATIC(bot.name), options: [...options.map(([, label]) => label), 'Cancel'], cancelButtonIndex: options.length }, (choice) => {
                  if (choice < options.length) save({ proactive: { ...bot.proactive, pace: options[choice][0] as ProactivePace } })
                })
              }}
            />
          )}
          {bot.proactive.on && <Row label={THINGS} trailing={<Count n={proactive?.things.length} />} opens onPress={() => router.push({ pathname: '/settings/things/[botId]', params: { botId: bot.id } })} />}
          {bot.proactive.on && (
            <Row
              label={LOOKS}
              value={proactive ? (proactive.lastLook ? upper(moment(proactive.lastLook.at)) : 'None yet') : undefined}
              opens
              onPress={() => router.push({ pathname: '/settings/looks/[botId]', params: { botId: bot.id } })}
            />
          )}
          {bot.proactive.on && (
            <Row
              label={looking ? 'Looking…' : 'Look now'}
              tone="action"
              disabled={looking || !!proactive?.trouble}
              onPress={() => {
                setLooking(true)
                lookNow(bot.id).catch((e) => Alert.alert('Not looked', (e as Error).message)).finally(() => setLooking(false))
              }}
            />
          )}
        </Section>
      )}

      <Section title="Model and voice" inset={ICON_INSET} footer={calls?.available === false && calls.reason ? calls.reason : `The voice on a call comes with your ChatGPT plan, through Codex, whatever ${bot.name} itself runs on.`}>
        <ModelRow bot={bot} open={() => router.push({ pathname: '/model/[botId]', params: { botId: bot.id } })} />
        <SwitchRow icon="globe" label="Web search" detail="Use the model’s built-in search." value={bot.webSearch} onChange={(webSearch) => save({ webSearch })} />
        <Row icon="speaker" label="Voice" value={voices?.find(([voice]) => voice === (bot.voice ?? ''))?.[1] ?? (bot.voice || 'Usual')} disabled={!voices} opens onPress={() => router.push({ pathname: '/settings/voice/[botId]', params: { botId: bot.id } })} />
      </Section>

      <Section title="What it has" inset={ICON_INSET}>
        <Row
          icon="bolt"
          label="Superpowers"
          detail={needs(troubled, troubled === 1 ? '1 needs a look' : `${troubled} need a look`)}
          trailing={<Count n={bot.superpowers.length} />}
          opens
          // Opened on the ones it has, when it has any.
          onPress={() => router.push({ pathname: '/superpowers/[botId]', params: { botId: bot.id, ...(bot.superpowers.length ? { group: ACTIVE } : {}) } })}
        />
        <Row icon="clock" label="Automations" trailing={<Count n={automations} />} opens onPress={() => router.push({ pathname: '/automations', params: { bot: bot.id } })} />
        <Row
          icon="key"
          label="Logins"
          detail={needs(badLogins, `${badLogins} cannot be read`)}
          trailing={<Count n={logins?.length} />}
          opens
          onPress={() => router.push({ pathname: '/settings/logins/[botId]', params: { botId: bot.id } })}
        />
        <Row
          icon="lock"
          label="Secrets"
          detail={needs(badSecrets, `${badSecrets} cannot be read`)}
          trailing={<Count n={secrets?.length} />}
          opens
          onPress={() => router.push({ pathname: '/settings/secrets/[botId]', params: { botId: bot.id } })}
        />
        {channels.some((c) => c.me === 'joined') && <Row icon="hash" label="Channels" trailing={<Count n={inChannels} />} opens onPress={() => router.push({ pathname: '/settings/channels/[botId]', params: { botId: bot.id } })} />}
      </Section>

      <Section title="Workspace and browser" inset={ICON_INSET} footer="Show the browser window also opens it on the desktop of the computer running OpenKumi. Some sites only allow signing in that way. It takes effect the next time the browser starts.">
        <Row icon="folder" label="Explore workspace" detail={entries ? inShort(summarize(entries)) : undefined} opens onPress={() => router.push({ pathname: '/workspace/[botId]', params: { botId: bot.id } })} />
        <Row
          icon="globe"
          label="Open its browser"
          detail={browser?.running ? `Running, with ${windowCount(browser)} open` : 'Not running. It starts when the bot needs it.'}
          opens
          onPress={() => router.push({ pathname: '/browser/[botId]', params: { botId: bot.id } })}
        />
        <SwitchRow icon="monitor" label="Show the browser window" value={!bot.headless} onChange={(shown) => save({ headless: !shown })} />
        {browser?.running && <Row label="Stop its browser" tone="action" onPress={() => api('POST', `/api/bots/${bot.id}/browser/stop`).catch((e) => Alert.alert('Not stopped', (e as Error).message))} />}
      </Section>

      <Section footer="Removes its conversations, files, memory and saved logins.">
        <Row label="Delete this bot" tone="destructive" onPress={remove} />
      </Section>
    </SettingsPage>
  )
}

/** What the bot runs on; opens the same sheet as the model chip in the conversation. */
function ModelRow({ bot, open }: { bot: Bot; open: () => void }) {
  const theme = useTheme()
  const { provider, name, effort } = useBotModel(bot)
  const state = provider && !provider.connected ? `${provider.name} is not connected` : provider?.name ?? bot.provider
  return (
    <Row
      leading={provider ? <Slot><ProviderIcon provider={provider} size={20} color={theme.text} /></Slot> : undefined}
      icon={provider ? undefined : 'cpu'}
      label={name}
      detail={[state, effort && `${effort} reasoning`].filter(Boolean).join(' · ')}
      opens
      onPress={open}
    />
  )
}

const styles = StyleSheet.create({
  hero: { alignItems: 'center', gap: 10, marginBottom: -8 },
  tag: { fontSize: 12.5, paddingHorizontal: 8, paddingVertical: 2, borderWidth: StyleSheet.hairlineWidth, borderRadius: 6, overflow: 'hidden' },
})
