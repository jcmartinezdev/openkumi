// One superpower, for one bot: the phone's version of its page on the computer. The top says what it
// is for and either activates it or says how it stands, with what can be done about that; once it is
// active, how the bot may use it (its settings, as on the computer); then what a bot can do with it,
// what it gives a bot (the skill to read, the app's tools, a webhook), and its own page, its README.
// Once the main button scrolls away, the bar repeats it.
import { type ReactNode, useEffect, useRef, useState } from 'react'
import { ActivityIndicator, Alert, Linking, Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native'
import { useLocalSearchParams, useRouter } from 'expo-router'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import * as Haptics from 'expo-haptics'
import type { Bot, Superpower, SuperpowerStatus } from '@openkumi/shared'
import { useBotId } from '@openkumi/client/bots'
import { shortAddress, unwrap } from '@openkumi/client/superpowers'
import { hookStanding } from '@openkumi/client/webhooks'
import { useStore, useSuperpowers } from '@openkumi/client/store'
import { t } from '@openkumi/client/i18n'
import { Glyph, SuperpowerIcon } from '../../../../src/icons'
import { Markdown } from '../../../../src/Markdown'
import { PowerSettingsSections } from '../../../../src/PowerSettings'
import { ScreenTitle } from '../../../../src/ScreenTitle'
import { ICON_INSET, Row, Section } from '../../../../src/SettingsUi'
import { activate, check, deactivate, signInWithAccount, signsInWithAccountHere, useAttempt } from '../../../../src/superpowers'
import { type Theme, useTheme } from '../../../../src/theme'
import { Toolbar } from '../../../../src/Toolbar'

/** The top's main button, which the bar repeats once it has scrolled away, in fewer words. */
interface Main {
  label: string
  short: string
  run: () => void
  busy?: boolean
}

export default function SuperpowerScreen() {
  const theme = useTheme()
  const router = useRouter()
  const insets = useSafeAreaInsets()
  const { botId: given, id } = useLocalSearchParams<{ botId: string; id: string }>()
  // Its id may change while this is open: the screen goes on with the bot.
  const botId = useBotId(given)
  const bot = useStore((s) => s.bots.find((b) => b.id === botId))
  // Fetched if it is not held yet (this screen can be the first shown, from a link).
  useSuperpowers()
  const power = useStore((s) => s.superpowers.find((p) => p.id === id))
  const status = useStore((s) => s.superpowerStatus[botId]?.[id])
  const hook = useStore((s) => s.hooks.find((h) => h.botId === botId && h.power === id))
  const attempt = useAttempt(botId, id)
  const large = useWindowDimensions().fontScale > 1.35
  /** Where the main button ends (where the top is, and where the button is in it), and whether it has scrolled out of sight. */
  const [heroY, setHeroY] = useState(0)
  const [buttonEnd, setButtonEnd] = useState(Infinity)
  const [past, setPast] = useState(false)
  useEffect(() => void (power?.service && check(botId).catch(() => {})), [botId, power?.service])
  // Turning green once connected is felt as well as seen.
  const was = useRef(status?.state)
  useEffect(() => {
    if (was.current && was.current !== 'connected' && status?.state === 'connected') void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success)
    was.current = status?.state
  }, [status?.state])
  if (!bot || !power) return null

  const on = bot.superpowers.includes(power.id)
  // One activated with an app-specific password is activated in the desktop app, where the password is typed in once. What the bot may do with it is set here too, once it is active.
  const onComputer = (again: boolean) =>
    Alert.alert(
      again ? t('A new password for {name}', { name: power.name }) : t('Activate {name} on your computer', { name: power.name }),
      `${
        power.password?.find
          ? t('{power} is activated with your email address and a password, which are given on your computer.', { power: power.name })
          : t('{power} takes an app-specific password from Apple.', { power: power.name })
      } ${
        again
          ? t('In the OpenKumi app on your computer, open {bot}’s settings, then Superpowers, then {power}, and replace its password there.', { bot: bot.name, power: power.name })
          : t('In the OpenKumi app on your computer, open {bot}’s settings, then Superpowers, then {power}. Once it is active, what {bot} may do with it can be changed here too.', { bot: bot.name, power: power.name })
      }`,
    )
  // One signed in to with an account at the service's maker (Google) is activated on the computer too, where what the
  // bot may use is picked before it is active. Signed out, it signs in again here: the phone waits for Google's way
  // back itself. An app built before sends the owner to the computer for that as well.
  const withAccount = (again: boolean) =>
    again && signsInWithAccountHere
      ? void signInWithAccount(bot, power)
      : Alert.alert(
          again ? t('Sign in to {name} again on your computer', { name: power.name }) : t('Activate {name} on your computer', { name: power.name }),
          again
            ? t('{power} is signed in to with your {account} Account, in the browser of a computer. In the OpenKumi app there, open {bot}’s settings, then Superpowers, then {power}, and sign in again.', { power: power.name, account: power.signInWith?.name, bot: bot.name })
            : t('{power} is signed in to with your {account} Account, in the browser of a computer. In the OpenKumi app there, open {bot}’s settings, then Superpowers, then {power}. Once it is active, what {bot} may do with it can be changed here too.', { power: power.name, account: power.signInWith?.name, bot: bot.name }),
        )
  const signIn = (again = false, change = false) =>
    power.password
      ? onComputer(again)
      : power.signInWith
        ? withAccount(again)
        : router.push({ pathname: '/superpowers/[botId]/[id]/sign-in', params: { botId: bot.id, id: power.id, ...(again ? { again: '1' } : {}), ...(change ? { change: '1' } : {}) } })
  const main: Main | null = !on
    ? attempt.busy === 'activating' || attempt.busy === 'signing-in'
      ? { label: attempt.busy === 'signing-in' ? t('Signing in…') : t('Activating…'), short: '', run: () => {}, busy: true }
      : { label: t('Activate superpower'), short: t('Activate'), run: () => (power.signIn ? signIn() : void activate(bot, power)) }
    : attempt.busy === 'signing-in'
      ? { label: t('Signing in…'), short: '', run: () => {}, busy: true }
      : status?.state === 'needs-login' && power.signIn
      ? { label: t('Sign in again'), short: t('Sign in again'), run: () => signIn(true) }
      : status?.state === 'error'
        ? { label: t('Try again'), short: t('Try again'), run: () => void check(bot.id).catch(() => {}) }
        : null
  const files = power.files
  const openFiles = () =>
    files.length === 1
      ? router.push({ pathname: '/superpowers/[botId]/[id]/file', params: { botId: bot.id, id: power.id, path: files[0] } })
      : router.push({ pathname: '/superpowers/[botId]/[id]/files', params: { botId: bot.id, id: power.id } })
  const site = power.site ? new URL(power.site).host.replace(/^www\./, '') : ''

  return (
    <>
      <ScreenTitle title={power.name} subtitle={bot.name} reserve={past && main ? (main.busy ? 44 : main.short.length * 10 + 32) : 0} />
      {past && main && (
        <Toolbar placement="right">
          {main.busy ? (
            <Toolbar.View>
              <ActivityIndicator accessibilityLabel={main.label} color={theme.muted} style={{ width: 44 }} />
            </Toolbar.View>
          ) : (
            <Toolbar.Button accessibilityLabel={main.label} onPress={main.run}>{main.short}</Toolbar.Button>
          )}
        </Toolbar>
      )}
      <ScrollView
        style={{ flex: 1, backgroundColor: theme.group }}
        contentContainerStyle={[styles.page, { paddingBottom: Math.max(insets.bottom, 16) + 24 }]}
        // Its settings have fields (an address to add, a line a mail ends with): kept clear of the keyboard, as on every settings page.
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="interactive"
        automaticallyAdjustKeyboardInsets
        scrollEventThrottle={32}
        onScroll={(e) => setPast(e.nativeEvent.contentOffset.y > heroY + buttonEnd)}
      >
        <View style={styles.hero} onLayout={(e) => setHeroY(e.nativeEvent.layout.y)}>
          <View style={styles.heroTop}>
            <SuperpowerIcon power={power} size={64} />
            <View style={styles.heroText}>
              {/* At the larger text sizes the bar's title is smaller than the page's text, so the name is said here too. */}
              {large && <Text accessibilityRole="header" style={[styles.tagline, { color: theme.text, fontWeight: '700' }]}>{power.name}</Text>}
              <Text style={[styles.tagline, { color: theme.text }]}>{power.tagline}</Text>
              <View style={styles.pills}>
                {power.categories.map((c) => (
                  <Pressable
                    key={c}
                    accessibilityRole="link"
                    accessibilityHint={t('Shows the superpowers in {group}', { group: c })}
                    hitSlop={{ top: 8, bottom: 8, left: 2, right: 2 }}
                    style={({ pressed }) => [styles.pill, { backgroundColor: pressed ? theme.bubble : theme.groupCard, borderColor: theme.border }]}
                    onPress={() => router.dismissTo({ pathname: '/superpowers/[botId]', params: { botId: bot.id, group: c, at: String(Date.now()) } })}
                  >
                    <Text style={[styles.pillText, { color: theme.text }]}>{c}</Text>
                    <Glyph name="chevron" size={10} color={theme.faint} weight={2.6} />
                  </Pressable>
                ))}
              </View>
            </View>
          </View>
          <Top bot={bot} power={power} status={status} on={on} main={main} hooked={!!hook} placed={setButtonEnd} changeAddress={() => signIn(true, true)} />
        </View>

        {/* How the bot may use it, once it is active for the bot: its own settings, a choice for each action, its sign-in. */}
        {on && <PowerSettingsSections bot={bot} power={power} replace={() => signIn(true)} />}

        <Section title={t('What a bot can do with it')} inset={ICON_INSET}>
          {power.can.map((line) => (
            <View key={line} style={styles.can}>
              <View style={styles.canMark}><Glyph name="check" size={17} color={theme.ok} weight={2.2} /></View>
              <Text style={[styles.canText, { color: theme.text }]}>{line}</Text>
            </View>
          ))}
        </Section>

        <Section title={t('What it gives a bot')} inset={ICON_INSET}>
          {files.length > 0 && (
            <Row
              icon="book"
              label={files.length > 1 ? t('Read the skill · {count} files', { count: files.length }) : t('Read the skill')}
              detail={
                files.length > 1
                  ? t('{file} and {count} more · what {bot} follows when a task calls for it', { file: files[0], count: files.length - 1, bot: bot.name })
                  : t('{file} · what {bot} follows when a task calls for it', { file: files[0], bot: bot.name })
              }
              opens
              onPress={openFiles}
            />
          )}
          {!!power.service && (
            <Row
              icon="plug"
              label={t('{name} tools', { name: power.name })}
              detail={power.signIn ? t('From {service}. Each bot uses its own sign-in, kept where the bot itself cannot read it.', { service: power.service }) : t('From {service}.', { service: power.service })}
            />
          )}
          {/* A webhook is set up on the computer; here is only how it stands. */}
          {power.hooks && on && (
            <Row icon="bolt" label={t('Webhook')} detail={hook ? hookStanding(hook, power.name) : t('Not set up. Set it up on {name}’s page in OpenKumi on your computer.', { name: power.name })} />
          )}
        </Section>

        <Section title={t('About')} inset={ICON_INSET}>
          <View style={styles.about}><Markdown text={unwrap(power.about)} /></View>
          {!!site && <Row icon="globe" label={site} detail={t('Opens in your browser')} onPress={() => void Linking.openURL(power.site)} />}
        </Section>
      </ScrollView>
    </>
  )
}

/**
 * The top of the page, under what it is for: the main button, or how the superpower stands for the
 * bot. Every state takes the same place, so the page below never jumps. Deactivate is right under
 * how it stands, as the computer has it by the name.
 */
function Top({ bot, power, status, on, main, hooked, placed, changeAddress }: { bot: Bot; power: Superpower; status: SuperpowerStatus | undefined; on: boolean; main: Main | null; hooked: boolean; placed: (end: number) => void; changeAddress: () => void }) {
  const theme = useTheme()
  const router = useRouter()
  const attempt = useAttempt(bot.id, power.id)
  // With no main button there is nothing for the bar to repeat.
  useEffect(() => void (!main && placed(Infinity)), [!main])
  const button = main && <MainButton main={main} theme={theme} placed={placed} />
  const error = attempt.error && (
    <View style={styles.error}>
      <Glyph name="info" size={15} color={theme.err} weight={2.2} />
      <Text style={[styles.errorText, { color: theme.err }]}>{attempt.error}</Text>
    </View>
  )
  if (!on) {
    return (
      <>
        {button}
        {error ?? (
          <Text style={[styles.hint, { color: theme.muted }]}>
            {!power.signIn
              ? t('Nothing to sign in to. {bot} can use it as soon as it is active.', { bot: bot.name })
              : power.address
                ? t('Next, you say where your {power} is, and {bot} signs in to it inside its own browser.', { bot: bot.name, power: power.name })
                : power.botBrowserOnly
                ? t('Next, {bot} signs in to {power} inside its own browser.', { bot: bot.name, power: power.name })
                : t('Next, you choose where {bot} signs in to {power}.', { bot: bot.name, power: power.name })}
          </Text>
        )}
      </>
    )
  }
  const off = (
    <View style={[styles.offCard, { backgroundColor: theme.groupCard }]}>
      {/* Where the owner said it is, for a service they run themselves; another address means signing in again there. */}
      {power.address && !!status?.address && status.state !== 'needs-login' && (
        <>
          <Row label={t('Change address')} detail={shortAddress(status.address)} opens disabled={attempt.busy === 'deactivating'} onPress={changeAddress} />
          <View style={{ height: StyleSheet.hairlineWidth, marginLeft: 16, backgroundColor: theme.border }} />
        </>
      )}
      <Row
        label={attempt.busy === 'deactivating' ? t('Deactivating…') : t('Deactivate superpower')}
        tone={attempt.busy === 'deactivating' ? 'normal' : 'destructive'}
        disabled={attempt.busy === 'deactivating'}
        onPress={() => deactivate(bot, power, status, hooked)}
      />
    </View>
  )
  const ok = (detail: string) => <Standing theme={theme} tone="ok" title={t('Active for {name}', { name: bot.name })} detail={detail} lead={<Glyph name="check" size={17} color={theme.okText} weight={2.4} />} />
  const state = !power.service ? 'skill' : (status?.state ?? 'connecting')
  return (
    <>
      {state === 'skill' && ok(t('Nothing to sign in to.'))}
      {state === 'connected' &&
        ok(
          status!.signedIn
            ? t('Signed in · {count, plural, one {# tool} other {# tools}}', { count: status!.tools })
            : t('Connected · {count, plural, one {# tool} other {# tools}}', { count: status!.tools }),
        )}
      {state === 'connecting' && <Standing theme={theme} tone="wait" title={t('Connecting to {name}…', { name: power.name })} lead={<ActivityIndicator size="small" color={theme.muted} />} />}
      {state === 'needs-login' && (
        <Standing theme={theme} tone="bad" title={t('Not signed in any more')} detail={t('{bot} cannot use {power} until it signs in again.', { bot: bot.name, power: power.name })} lead={<Glyph name="warn" size={17} color={theme.err} weight={2.2} />} />
      )}
      {state === 'error' && (
        <Standing
          theme={theme}
          tone="bad"
          title={t('Couldn’t connect to {name}', { name: power.name })}
          detail={t('Tap for the details.')}
          lead={<Glyph name="info" size={17} color={theme.err} weight={2.2} />}
          onPress={() => router.push({ pathname: '/superpowers/[botId]/[id]/problem', params: { botId: bot.id, id: power.id } })}
        />
      )}
      {button}
      {state === 'error' && <Text style={[styles.hint, { color: theme.muted }]}>{t('Also retries {name}’s other apps that are down.', { name: bot.name })}</Text>}
      {off}
      {error}
    </>
  )
}

function MainButton({ main, theme, placed }: { main: Main; theme: Theme; placed: (end: number) => void }) {
  const plain = main.label === t('Try again')
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: !!main.busy, busy: !!main.busy }}
      disabled={main.busy}
      onLayout={(e) => placed(e.nativeEvent.layout.y + e.nativeEvent.layout.height)}
      onPress={main.run}
      style={({ pressed }) => [styles.button, { backgroundColor: theme.primary, opacity: main.busy ? 0.55 : pressed ? 0.8 : 1 }]}
    >
      {main.busy && <ActivityIndicator size="small" color={theme.onPrimary} />}
      {plain && <Glyph name="retry" size={17} color={theme.onPrimary} weight={2} />}
      <Text style={[styles.buttonText, { color: theme.onPrimary }]}>{main.label}</Text>
    </Pressable>
  )
}

/** How it stands, in the button's place: green when it works, red when it does not, plain while waiting. */
function Standing({ theme, tone, title, detail, lead, onPress }: { theme: Theme; tone: 'ok' | 'bad' | 'wait'; title: string; detail?: string; lead: ReactNode; onPress?: () => void }) {
  const background = tone === 'ok' ? theme.okTint : tone === 'bad' ? theme.errTint : theme.groupCard
  const body = (
    <>
      <View style={styles.standingLead}>{lead}</View>
      <View style={{ flex: 1, gap: 1 }}>
        <Text style={[styles.standingTitle, { color: theme.text }]}>{title}</Text>
        {!!detail && <Text style={[styles.standingDetail, { color: theme.muted }]}>{detail}</Text>}
      </View>
      {onPress && <Glyph name="chevron" size={15} color={theme.muted} weight={2.2} />}
    </>
  )
  return onPress ? (
    <Pressable accessibilityRole="button" accessibilityHint={t('Shows the error in full')} onPress={onPress} style={({ pressed }) => [styles.standing, { backgroundColor: background, opacity: pressed ? 0.7 : 1 }]}>{body}</Pressable>
  ) : (
    <View accessible style={[styles.standing, { backgroundColor: background }]}>{body}</View>
  )
}

const styles = StyleSheet.create({
  page: { paddingHorizontal: 16, paddingTop: 14, gap: 26 },
  hero: { gap: 14, paddingHorizontal: 4 },
  heroTop: { flexDirection: 'row', alignItems: 'center', gap: 14, flexWrap: 'wrap' },
  heroText: { flex: 1, minWidth: 200, gap: 8 },
  tagline: { fontSize: 16.5, lineHeight: 22 },
  pills: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  pill: { flexDirection: 'row', alignItems: 'center', gap: 3, height: 28, paddingLeft: 11, paddingRight: 8, borderRadius: 14, borderWidth: StyleSheet.hairlineWidth },
  pillText: { fontSize: 13, fontWeight: '500' },
  button: { minHeight: 50, borderRadius: 14, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10, paddingHorizontal: 16 },
  buttonText: { fontSize: 17, fontWeight: '600' },
  hint: { fontSize: 13.5, lineHeight: 18, marginTop: -6, paddingHorizontal: 4 },
  error: { flexDirection: 'row', gap: 7, alignItems: 'flex-start', marginTop: -4, paddingHorizontal: 4 },
  errorText: { flex: 1, fontSize: 13.5, lineHeight: 18 },
  standing: { flexDirection: 'row', alignItems: 'center', gap: 10, borderRadius: 14, paddingHorizontal: 14, paddingVertical: 12 },
  standingLead: { width: 20, alignItems: 'center' },
  standingTitle: { fontSize: 15.5, fontWeight: '600' },
  standingDetail: { fontSize: 13.5, lineHeight: 18 },
  offCard: { borderRadius: 14, overflow: 'hidden' },
  can: { flexDirection: 'row', alignItems: 'flex-start', gap: 12, paddingHorizontal: 16, paddingVertical: 11 },
  canMark: { width: 24, alignItems: 'center', paddingTop: 2 },
  canText: { flex: 1, fontSize: 16.5, lineHeight: 21 },
  about: { paddingHorizontal: 16, paddingTop: 12, paddingBottom: 4 },
})
