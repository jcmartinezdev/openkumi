// One bot's settings, as its owner sets them: the computer's page for the bot (Settings › Bots).
// What the bot knows (its AGENTS.md and memory) it writes itself, in its workspace, which opens
// from here; the rest is what it can do.
import { useEffect, useState } from 'react'
import { ActionSheetIOS, ActivityIndicator, Alert, Pressable, StyleSheet, Text } from 'react-native'
import { useLocalSearchParams, useRouter } from 'expo-router'
import type { Bot, ProactivePace } from '@openkumi/shared'
import { windowCount } from '@openkumi/client/browser'
import { useVoiceChoices } from '@openkumi/client/calls'
import { useBotId } from '@openkumi/client/bots'
import { api, useFiles, useStore, useSuperpowers } from '@openkumi/client/store'
import { moment, triggerLabel } from '@openkumi/client/automations'
import { ABOUT_AUTOMATIC, PROACTIVE, aboutProactive, hasProactive, lookNow, lookWords, paceOptions, reviewed, standing, stopFollowing, thingWords, useProactive, verdictWords } from '@openkumi/client/proactive'
import { inShort, summarize } from '@openkumi/client/workspace'
import { NEW_LOGIN, NEW_SECRET, howLogins, loginsOf, plainSecretsOf, siteName, useSecrets } from '@openkumi/client/secrets'
import { ProviderIcon, SuperpowerIcon } from '../../../src/icons'
import { useBotModel } from '../../../src/ModelChip'
import { Field, ICON_INSET, Row, Section, SettingsPage, Slot, SwitchRow } from '../../../src/SettingsUi'
import { check, standingOf, useStatuses } from '../../../src/superpowers'
import { StandingLine } from '../../../src/PowerUi'
import { useTheme } from '../../../src/theme'
import { describeLook } from '@openkumi/client/mascot'
import { Mascot } from '../../../src/Mascot'
import { addBot, channelsOfBot, personName, removeBot, useChannels, useMe, usePeople } from '@openkumi/client/channels'
import { HashTile } from '../../../src/Channels'

export default function BotSettings() {
  const theme = useTheme()
  const router = useRouter()
  const params = useLocalSearchParams<{ botId: string }>()
  // Its id may change while this is open, here or on another device: the screen goes on with the bot.
  const botId = useBotId(params.botId)
  const stored = useStore((s) => s.bots.find((b) => b.id === botId))
  const main = useStore((s) => s.bots[0]?.id === botId && s.bots.length > 1)
  const browser = useStore((s) => s.browsers[botId])
  // Fetched as the screen opens, for the names and icons of the ones the bot has.
  const { superpowers: powers } = useSuperpowers()
  const zone = useStore((s) => s.about.timeZone)
  const statuses = useStatuses(botId)
  const { entries } = useFiles(botId)
  const { data: vault, error: secretsError, loading: askingVault } = useSecrets(botId)
  const secrets = vault && plainSecretsOf(vault.secrets)
  const logins = vault && loginsOf(vault.secrets)
  // Still on its way, or asked for again (after a reconnect or a change): an empty list from before is not said to be empty now.
  const waitingForVault = !secretsError && (!vault || askingVault)
  const allAutomations = useStore((s) => s.automations)
  const calls = useStore((s) => s.calls)
  const voices = useVoiceChoices(stored?.voice ?? '')
  const channels = useChannels()
  const proactive = useProactive(botId).data
  const [looking, setLooking] = useState(false)
  const people = usePeople()
  const me = useMe()
  /** What was just changed, shown at once instead of when the server has said so. */
  const [changed, setChanged] = useState<Partial<Bot> | null>(null)
  /**
   * The id: shown, until Change id is pressed; then typed in, and changed with Save. What the other
   * bots, automations and links name the bot by is not changed by a field that was merely left, as
   * the others here are saved.
   */
  const [editingId, setEditingId] = useState(false)
  const [newId, setNewId] = useState(stored?.id ?? '')
  const [moving, setMoving] = useState(false)
  // Changed here or elsewhere: what is shown is the id it has now, as the server made it ("Trip Planner" is "trip-planner").
  useEffect(() => {
    if (!editingId) setNewId(stored?.id ?? '')
  }, [stored?.id, editingId])
  // Nothing connects until it is needed, so how the bot's services stand is asked for here.
  useEffect(() => void check(botId).catch(() => {}), [botId])
  useEffect(() => setChanged(null), [stored])

  // Gone, because it was deleted here or elsewhere.
  if (!stored) return null
  const bot = { ...stored, ...changed }
  const automations = allAutomations.filter((a) => a.botId === bot.id)

  const save = (patch: Partial<Bot>) => {
    setChanged((before) => ({ ...before, ...patch }))
    api('PATCH', `/api/bots/${bot.id}`, patch).catch((e) => (setChanged(null), Alert.alert('Not saved', (e as Error).message)))
  }
  const stopEditingId = () => (setEditingId(false), setNewId(bot.id))
  const move = () => {
    const id = newId.trim()
    if (id === bot.id) return stopEditingId()
    setMoving(true)
    api('POST', `/api/bots/${bot.id}/move`, { id })
      .then(() => setEditingId(false), (e) => Alert.alert('Id not changed', (e as Error).message))
      .finally(() => setMoving(false))
  }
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

  return (
    <SettingsPage title={bot.name} subtitle="Bot settings">
      <Pressable accessibilityRole="button" accessibilityLabel={`Change ${bot.name}’s look`} style={styles.hero} onPress={openLook}>
        <Mascot look={bot.look} emoji={bot.emoji} size={120} live />
        {main && <Text style={[styles.tag, { color: theme.muted, borderColor: theme.border }]}>Main assistant</Text>}
      </Pressable>

      <Section>
        <Field label="Name" value={bot.name} required onCommit={(name) => save({ name })} />
        <Row label="Look" detail={bot.choosingLook ? 'Choosing its look…' : describeLook(bot.look)} opens onPress={openLook} />
      </Section>

      <Section
        title="Id"
        footer={`What the other bots and automations call ${bot.name} by, and the name of its folder. It was made from its first name, and changing the name leaves it as it is.${bot.formerIds?.length ? ` Its earlier ${bot.formerIds.length > 1 ? 'ids' : 'id'}, ${bot.formerIds.join(', ')}, still ${bot.formerIds.length > 1 ? 'reach' : 'reaches'} it.` : ''}`}
      >
        {editingId ? (
          <>
            <Field label="Id" value={newId} onChange={setNewId} autoCapitalize="none" autoFocus />
            <Row label={moving ? 'Saving…' : 'Save'} tone="action" disabled={!newId.trim() || moving} onPress={move} />
            <Row label="Cancel" disabled={moving} onPress={stopEditingId} />
          </>
        ) : (
          <>
            <Row label="Id" value={bot.id} />
            <Row label="Change id" tone="action" onPress={() => setEditingId(true)} />
          </>
        )}
      </Section>

      <Section title="What it is for" footer="One line. The other bots are told it, so they know what to pass on to this bot. Only you change it: here, or by asking your main assistant.">
        <Field label="What it is for" multiline value={bot.description} placeholder="For example: plans trips and books travel." onCommit={(description) => save({ description })} />
      </Section>

      <Section title="Rules from you" footer={`${bot.name} follows these and cannot change them. Its own instructions, which it writes and updates itself, are in its workspace.`}>
        <Field label="Rules" multiline value={bot.rules} placeholder="For example: never send an email without asking me first." onCommit={(rules) => save({ rules })} />
      </Section>

      {/* A server from before proactive updates says nothing of them. */}
      {hasProactive(bot) && (
        <>
          <Section title={PROACTIVE} footer={[aboutProactive(bot.name), proactive && standing({ ...proactive, on: bot.proactive.on }, bot.name)].filter(Boolean).join('\n\n')}>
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
          {bot.proactive.on && proactive && (
            <Section title="Keeping an eye on" footer={[`What ${bot.name} has noted to come back to. Remove anything you do not want raised.`, reviewed(proactive)].filter(Boolean).join('\n\n')}>
              {proactive.things.map((thing) => {
                const words = thingWords(thing)
                return (
                  <Row
                    key={thing.id}
                    label={thing.title}
                    detail={[words.due, words.rest].filter(Boolean).join(' · ')}
                    trailing={<Text style={{ color: theme.err, fontSize: 15 }}>Remove</Text>}
                    onPress={() =>
                      Alert.alert(`Stop following “${thing.title}”?`, `${bot.name} will not raise it again.`, [
                        { text: 'Cancel', style: 'cancel' },
                        { text: 'Stop following', style: 'destructive', onPress: () => void stopFollowing(bot.id, thing.id).catch((e) => Alert.alert('Not stopped', (e as Error).message)) },
                      ])
                    }
                  />
                )
              })}
              {!proactive.things.length && <Row label="Nothing yet" />}
            </Section>
          )}
          {/* Why the pace is where it is: the updates the last weekly review read, each with how it was taken. */}
          {bot.proactive.on && !!proactive?.review?.updates.length && (
            <Section title="Last review" footer={ABOUT_AUTOMATIC(bot.name)}>
              {proactive.review.updates.map((update) => (
                <Row key={update.itemId} label={`“${update.text}”`} detail={`${moment(update.at)} · ${verdictWords(update.verdict)}`} />
              ))}
            </Section>
          )}
          {bot.proactive.on && !!proactive?.looks.length && (
            <Section title="Recent looks">
              {proactive.looks.slice(0, 5).map((look) => {
                const words = lookWords(look)
                return <Row key={look.id} label={words.line} detail={[moment(look.at), words.sub].filter(Boolean).join(' · ')} />
              })}
            </Section>
          )}
        </>
      )}

      <Section title="Workspace" inset={ICON_INSET} footer={`${bot.name} keeps these itself.`}>
        <Row icon="folder" label="Explore workspace" detail={entries ? inShort(summarize(entries)) : undefined} opens onPress={() => router.push({ pathname: '/workspace/[botId]', params: { botId: bot.id } })} />
      </Section>

      <Section title="Model" inset={ICON_INSET}>
        <ModelRow bot={bot} open={() => router.push({ pathname: '/model/[botId]', params: { botId: bot.id } })} />
        <SwitchRow label="Web search" detail="Use the model’s built-in search." value={bot.webSearch} onChange={(webSearch) => save({ webSearch })} />
      </Section>

      <Section title="Calls" footer={calls?.available === false && calls.reason ? calls.reason : `The voice on a call comes with your ChatGPT plan, through Codex, whatever ${bot.name} itself runs on.`}>
        <Row label="Voice" value={voices?.find(([voice]) => voice === (bot.voice ?? ''))?.[1] ?? (bot.voice || 'Usual')} disabled={!voices} opens onPress={() => router.push({ pathname: '/settings/voice/[botId]', params: { botId: bot.id } })} />
      </Section>

      {/* Only the ones the bot has; the others are a tap away, so the page does not list every superpower there is. */}
      <Section
        title="Superpowers"
        inset={ICON_INSET}
        footer="What the bot can do beyond its own tools. Only you can activate one; the bot cannot. Each bot signs in to an app in its own browser, so each can use a different account."
      >
        {powers.filter((power) => bot.superpowers.includes(power.id)).map((power) => (
          <Row
            key={power.id}
            leading={<Slot><SuperpowerIcon power={power} /></Slot>}
            label={power.name}
            detail={<StandingLine standing={standingOf(bot.id, power, statuses?.[power.id])} />}
            opens
            onPress={() => router.push({ pathname: '/superpowers/[botId]/[id]', params: { botId: bot.id, id: power.id } })}
          />
        ))}
        <Row icon="compass" label="Browse superpowers" tone="action" opens onPress={() => router.push({ pathname: '/superpowers/[botId]', params: { botId: bot.id } })} />
      </Section>

      <Section title="Logins" inset={ICON_INSET} footer={secretsError ? `Its logins could not be fetched: ${secretsError}` : `${howLogins(bot.name)} You can also sign in yourself in its browser, and say yes when you are asked whether to save it.`}>
        {logins?.map((login) => (
          <Row
            key={login.name}
            icon="key"
            label={siteName(login.sites[0])}
            detail={login.problem ? 'Cannot be read: enter the password again' : login.user}
            opens
            onPress={() => router.push({ pathname: '/settings/secrets/[botId]/[name]', params: { botId: bot.id, name: login.name } })}
          />
        ))}
        {/* Still on its way, or there are none: never the same sight, or a slow answer reads as an empty vault. Ones already shown stay while they are asked for again. */}
        {waitingForVault && !logins?.length && <Row label="Loading…" trailing={<ActivityIndicator size="small" color={theme.faint} />} />}
        {!waitingForVault && logins && !logins.length && <Row label="None yet" />}
        <Row icon="plus" label="Add a login" tone="action" onPress={() => router.push({ pathname: '/settings/secrets/[botId]/[name]', params: { botId: bot.id, name: NEW_LOGIN } })} />
      </Section>

      <Section title="Secrets" inset={ICON_INSET} footer={secretsError ? `Its secrets could not be fetched: ${secretsError}` : `Keys and passwords ${bot.name} works with. They are kept encrypted: it uses one by name without seeing it, and each is sent only to the site it is for.`}>
        {secrets?.map((secret) => (
          <Row
            key={secret.name}
            icon="key"
            label={secret.name}
            detail={secret.problem ? 'Cannot be read: enter it again' : `${secret.what ? `${secret.what} · ` : ''}${secret.sites.join(', ')}`}
            opens
            onPress={() => router.push({ pathname: '/settings/secrets/[botId]/[name]', params: { botId: bot.id, name: secret.name } })}
          />
        ))}
        {waitingForVault && !secrets?.length && <Row label="Loading…" trailing={<ActivityIndicator size="small" color={theme.faint} />} />}
        {!waitingForVault && secrets && !secrets.length && <Row label="None yet" />}
        <Row icon="plus" label="Add a secret" tone="action" onPress={() => router.push({ pathname: '/settings/secrets/[botId]/[name]', params: { botId: bot.id, name: NEW_SECRET } })} />
      </Section>

      <Section title="Automations" inset={ICON_INSET}>
        {automations.map((automation) => (
          <Row
            key={automation.id}
            icon={automation.trigger.kind === 'time' ? 'clock' : automation.trigger.kind === 'watch' ? 'eye' : 'bolt'}
            label={automation.title}
            detail={automation.enabled ? triggerLabel(automation.trigger, zone) : 'Paused'}
            opens
            onPress={() => router.push({ pathname: '/automations/[id]', params: { id: automation.id } })}
          />
        ))}
        <Row icon="plus" label="New automation" tone="action" onPress={() => router.push({ pathname: '/automations/[id]', params: { id: 'new', botId: bot.id } })} />
      </Section>

      {channels.some((c) => c.me === 'joined') && (
        <Section title="Channels" inset={56} footer={`Only you can ask ${bot.name} to work in a channel, by mentioning it there. It reads what others post, but acts only on your word.`}>
          {channelsOfBot(channels, me, bot.id).map((c) => {
            const others = [
              ...c.people.filter((p) => p.state === 'joined' && p.person !== me).map((p) => personName(people, p.person)),
              ...c.bots.filter((b) => !b.removedAt && !(b.owner === me && b.id === bot.id)).map((b) => b.name),
            ]
            const added = c.bots.find((b) => b.owner === me && b.id === bot.id)?.addedAt ?? c.createdAt
            const when = new Date(added).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })
            return (
              <Row
                key={c.id}
                leading={<HashTile size={28} />}
                label={`#${c.name}`}
                detail={c.archivedAt ? `Archived · added ${when}` : `${others.length ? `With ${others.join(', ')}` : 'On its own'} · added ${when}`}
                trailing={!c.archivedAt ? <Text style={{ color: theme.err, fontSize: 15 }}>Remove</Text> : undefined}
                onPress={
                  c.archivedAt
                    ? () => router.push({ pathname: '/channel/[id]', params: { id: c.id } })
                    : () =>
                        Alert.alert(`Take ${bot.name} out of #${c.name}?`, 'What it posted there stays. You can add it again.', [
                          { text: 'Cancel', style: 'cancel' },
                          { text: 'Take out', style: 'destructive', onPress: () => void removeBot(c.id, bot.id).catch((e) => Alert.alert('Not taken out', (e as Error).message)) },
                        ])
                }
              />
            )
          })}
          <Row
            icon="plus"
            label="Add to a channel"
            tone="action"
            onPress={() => {
              const open = channels.filter((c) => c.me === 'joined' && !c.archivedAt && !channelsOfBot([c], me, bot.id).length)
              if (!open.length) return Alert.alert('Nowhere to add it', `${bot.name} is in every channel you are in.`)
              ActionSheetIOS.showActionSheetWithOptions({ title: `Add ${bot.name} to a channel`, options: [...open.map((c) => `#${c.name}`), 'Cancel'], cancelButtonIndex: open.length }, (choice) => {
                if (choice < open.length) void addBot(open[choice].id, bot.id).catch((e) => Alert.alert('Not added', (e as Error).message))
              })
            }}
          />
        </Section>
      )}

      <Section
        title="Browser"
        inset={ICON_INSET}
        footer="Show the browser window also opens it on the desktop of the computer running OpenKumi. Some sites only allow signing in that way. It takes effect the next time the browser starts."
      >
        <Row
          icon="globe"
          label="Open its browser"
          detail={browser?.running ? `Running, with ${windowCount(browser)} open` : 'Not running. It starts when the bot needs it.'}
          opens
          onPress={() => router.push({ pathname: '/browser/[botId]', params: { botId: bot.id } })}
        />
        <SwitchRow label="Show the browser window" value={!bot.headless} onChange={(shown) => save({ headless: !shown })} />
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
