// Where a bot signs in to a superpower's app, asked as a sheet over its page: on this phone, with
// the accounts Safari has, or inside the bot's own browser, which suits a different account; an app
// that refuses any other way back offers only the bot's browser. The superpower is active once the
// bot is signed in. "again" signs a bot in that was signed out. One the owner runs themselves, such
// as Home Assistant, is asked the address of first; "change" gives it another, which means signing
// in again there.
import { useState } from 'react'
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native'
import { useLocalSearchParams, useRouter } from 'expo-router'
import { useBotId } from '@openkumi/client/bots'
import { useStore, useSuperpowers } from '@openkumi/client/store'
import { t } from '@openkumi/client/i18n'
import { Glyph, type GlyphName, SuperpowerIcon } from '../../../../src/icons'
import { failed, signIn } from '../../../../src/superpowers'
import { useTheme } from '../../../../src/theme'

export default function SignInSheet() {
  const theme = useTheme()
  const router = useRouter()
  const { botId: given, id, again, change } = useLocalSearchParams<{ botId: string; id: string; again?: string; change?: string }>()
  // Its id may change while this is open: the screen goes on with the bot.
  const botId = useBotId(given)
  const bot = useStore((s) => s.bots.find((b) => b.id === botId))
  // Fetched if it is not held yet (this screen can be the first shown, from a link).
  useSuperpowers()
  const power = useStore((s) => s.superpowers.find((p) => p.id === id))
  const had = useStore((s) => s.superpowerStatus[botId]?.[id]?.address)
  const [starting, setStarting] = useState<'app' | 'bot' | null>(null)
  const [error, setError] = useState('')
  const [address, setAddress] = useState(had ?? '')
  if (!bot || !power) return null

  const choose = async (via: 'app' | 'bot') => {
    setStarting(via)
    setError('')
    try {
      await signIn(bot, power, via, router, () => router.back(), address)
    } catch (e) {
      setError(failed(t('Couldn’t start the sign-in'), e))
      setStarting(null)
    }
  }
  const title = change
    ? t('Change {power}’s address', { power: power.name })
    : again
      ? t('Sign {bot} in to {power} again', { bot: bot.name, power: power.name })
      : t('Activate {power}', { power: power.name })

  return (
    <ScrollView style={{ flex: 1 }} contentContainerStyle={styles.sheet} bounces={false}>
      <View style={styles.head}>
        <SuperpowerIcon power={power} size={40} />
        <View style={{ flex: 1 }}>
          <Text accessibilityRole="header" style={[styles.title, { color: theme.text }]}>{title}</Text>
          {(!again || !!change) && <Text style={[styles.subtitle, { color: theme.faint }]}>{t('for {name}', { name: bot.name })}</Text>}
        </View>
        <Pressable accessibilityRole="button" accessibilityLabel={t('Close')} hitSlop={8} style={[styles.close, { backgroundColor: theme.bubble }]} onPress={() => router.back()}>
          <Glyph name="x" size={13} color={theme.muted} weight={2.4} />
        </Pressable>
      </View>
      <Text style={[styles.text, { color: theme.muted }]}>
        {change
          ? t('{bot} signs in again at the new address. Its sign-in at the old one is forgotten as soon as you go on.', { bot: bot.name })
          : power.address
            ? t('Say where your {power} is. Then {bot} signs in to it inside its own browser.', { bot: bot.name, power: power.name })
            : power.loopback
              ? t('{bot} signs in to {power} inside its own browser. To sign in with your own browser, activate it from the OpenKumi app on your computer.', { bot: bot.name, power: power.name })
              : power.botBrowserOnly
                ? t('{bot} signs in to {power} inside its own browser, the only way {power} allows.', { bot: bot.name, power: power.name })
              : t('Choose where {bot} signs in to {power}.', { bot: bot.name, power: power.name })}
        {again ? '' : ` ${t('It is active once {name} is signed in.', { name: bot.name })}`}
      </Text>
      {power.address && (
        <View style={styles.address}>
          <Text style={[styles.addressLabel, { color: theme.text }]}>{power.address.ask}</Text>
          <TextInput
            accessibilityLabel={power.address.ask}
            style={[styles.input, { color: theme.text, borderColor: theme.border, backgroundColor: theme.groupCard }]}
            value={address}
            onChangeText={setAddress}
            placeholder={power.address.example}
            placeholderTextColor={theme.faint}
            autoCapitalize="none"
            autoCorrect={false}
            keyboardType="url"
            returnKeyType="go"
            editable={!starting}
            onSubmitEditing={() => !starting && void choose('bot')}
          />
          <Text style={[styles.addressHint, { color: theme.faint }]}>{t('The computer that runs {name} has to reach it there. An address that starts with http:// has to be in numbers, as in the example.', { name: bot.name })}</Text>
        </View>
      )}
      {/* What the owner does on the service's page, such as making T3 Code's pairing code first. */}
      {!!power.signInSteps?.length && (
        <View accessibilityLabel={t('How to sign {bot} in to {power}', { bot: bot.name, power: power.name })} style={styles.steps}>
          {power.signInSteps.map((step, i) => (
            <View key={i} style={styles.step}>
              <Text style={[styles.stepNumber, { color: theme.faint }]}>{i + 1}.</Text>
              <Text style={[styles.stepText, { color: theme.muted }]}>{step.split('{bot}').join(bot.name)}</Text>
            </View>
          ))}
        </View>
      )}
      {!!error && (
        <View accessibilityRole="alert" style={[styles.error, { backgroundColor: theme.errTint }]}>
          <Glyph name="info" size={16} color={theme.err} weight={2.2} />
          <Text style={[styles.errorText, { color: theme.err }]}>{error}</Text>
        </View>
      )}
      <View style={[styles.card, { backgroundColor: theme.groupCard }]}>
        {!power.botBrowserOnly && (
          <>
            <Choice icon="phone" label={t('Sign in on this phone')} detail={t('With an account you use in Safari on this phone.')} busy={starting === 'app'} disabled={!!starting} onPress={() => void choose('app')} />
            <View style={[styles.line, { backgroundColor: theme.border }]} />
          </>
        )}
        <Choice
          icon="globe"
          label={t('Sign in inside {name}’s browser', { name: bot.name })}
          detail={power.botBrowserOnly ? t('On the computer that runs {name}.', { name: bot.name }) : t('On the computer that runs {name}. Good for a different account.', { name: bot.name })}
          busy={starting === 'bot'}
          disabled={!!starting}
          onPress={() => void choose('bot')}
        />
      </View>
    </ScrollView>
  )
}

function Choice({ icon, label, detail, busy, disabled, onPress }: { icon: GlyphName; label: string; detail: string; busy: boolean; disabled: boolean; onPress: () => void }) {
  const theme = useTheme()
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled, busy }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [styles.choice, pressed && { backgroundColor: theme.bubble }, disabled && !busy && { opacity: 0.45 }]}
    >
      <View style={styles.choiceIcon}><Glyph name={icon} size={21} color={theme.text} weight={1.7} /></View>
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={[styles.choiceLabel, { color: theme.text }]}>{label}</Text>
        <Text style={[styles.choiceDetail, { color: theme.muted }]}>{busy ? t('Starting…') : detail}</Text>
      </View>
      <Glyph name="chevron" size={15} color={theme.faint} weight={2.2} />
    </Pressable>
  )
}

const styles = StyleSheet.create({
  sheet: { paddingHorizontal: 16, paddingTop: 24, paddingBottom: 8, gap: 14 },
  head: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 4 },
  title: { fontSize: 19, fontWeight: '700' },
  subtitle: { fontSize: 13.5 },
  close: { width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  text: { fontSize: 14.5, lineHeight: 20, paddingHorizontal: 4 },
  error: { flexDirection: 'row', gap: 8, alignItems: 'flex-start', borderRadius: 12, paddingHorizontal: 12, paddingVertical: 10 },
  errorText: { flex: 1, fontSize: 14, lineHeight: 19 },
  address: { gap: 6, paddingHorizontal: 4 },
  addressLabel: { fontSize: 15, fontWeight: '600' },
  addressHint: { fontSize: 13, lineHeight: 18 },
  steps: { gap: 8, paddingHorizontal: 4 },
  step: { flexDirection: 'row', gap: 6 },
  stepNumber: { fontSize: 14, lineHeight: 19, minWidth: 16 },
  stepText: { flex: 1, fontSize: 14, lineHeight: 19 },
  input: { minHeight: 46, borderRadius: 12, borderWidth: StyleSheet.hairlineWidth, paddingHorizontal: 14, fontSize: 16.5 },
  card: { borderRadius: 16, overflow: 'hidden' },
  line: { height: StyleSheet.hairlineWidth, marginLeft: 52 },
  choice: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 56, paddingHorizontal: 16, paddingVertical: 12 },
  choiceIcon: { width: 24, alignItems: 'center' },
  choiceLabel: { fontSize: 16.5, lineHeight: 21 },
  choiceDetail: { fontSize: 13.5, lineHeight: 18 },
})
