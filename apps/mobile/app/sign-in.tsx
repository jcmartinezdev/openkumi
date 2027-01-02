// Signing in to OpenKumi Connect, the other way to start that the welcome offers where the app was
// built with the service's address (src/connect.ts): for someone who has an account there, or was
// invited. No code is typed: the computer with their bots lets the phone in by itself.
import { Redirect } from 'expo-router'
import { useEffect } from 'react'
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native'
import { placeId, placeName } from '@openkumi/client/connect'
import { locale, t } from '@openkumi/client/i18n'
import { CONNECT, choose, forgetWaiting, look, start, startOver, useSigningIn, watching } from '../src/connect'
import { Glyph } from '../src/icons'
import { ScreenTitle } from '../src/ScreenTitle'
import { useTheme } from '../src/theme'

/** When a sign-in that waits runs out: the hour when that is within a day, the day otherwise. */
const until = (time: number) => (time - Date.now() < 24 * 60 * 60_000 ? new Date(time).toLocaleString(locale(), { weekday: 'long', hour: 'numeric', minute: '2-digit' }) : new Date(time).toLocaleDateString(locale(), { weekday: 'long', day: 'numeric', month: 'long' }))

const WORKING = {
  browser: t('Waiting for you to sign in…'),
  service: t('Finding where your bots are…'),
  computer: t('Getting in at your computer…'),
}

/** Only where the app was built with the service's address. A link that opens this screen anywhere else goes to the app's start. */
export default function SignIn() {
  return CONNECT ? <SigningIn /> : <Redirect href="/" />
}

function SigningIn() {
  const theme = useTheme()
  const { phase, error } = useSigningIn()
  // What gets in while this is open says so here first.
  useEffect(() => watching(), [])

  const primary = (label: string, onPress: () => void) => (
    <Pressable accessibilityRole="button" style={[styles.button, { backgroundColor: theme.primary }]} onPress={onPress}>
      <Text style={[styles.buttonText, { color: theme.onPrimary }]}>{label}</Text>
    </Pressable>
  )
  const plain = (label: string, onPress: () => void) => (
    <Pressable accessibilityRole="button" style={[styles.button, { borderColor: theme.border, borderWidth: 1 }]} onPress={onPress}>
      <Text style={[styles.buttonText, { color: theme.text }]}>{label}</Text>
    </Pressable>
  )
  const lead = (words: string) => <Text style={[styles.lead, { color: theme.muted }]}>{words}</Text>
  const as = 'email' in phase && phase.email ? <Text style={[styles.as, { color: theme.faint }]}>{phase.email}</Text> : null

  return (
    <>
      <ScreenTitle title={phase.at === 'choosing' ? t('Where are your bots?') : phase.at === 'in' ? t('You are in') : t('Sign in')} />
      <ScrollView contentContainerStyle={styles.page}>
        {phase.at === 'idle' && (
          <>
            {lead(t('Sign in with your OpenKumi Connect account. The computer that has your bots lets this phone in by itself, with no code to type.'))}
            {lead(t('For now this phone has to be on the same network as that computer.'))}
            {primary(t('Sign in'), () => void start())}
          </>
        )}
        {phase.at === 'working' && (
          <View style={styles.working}>
            <ActivityIndicator color={theme.text} />
            <Text style={[styles.lead, { color: theme.muted, marginBottom: 0 }]}>{WORKING[phase.on]}</Text>
          </View>
        )}
        {phase.at === 'none' && (
          <>
            {as}
            {lead(t('No computer has bots of this account yet. If you were invited a moment ago, sign in again shortly.'))}
            {primary(t('Sign in again'), () => void start())}
          </>
        )}
        {phase.at === 'choosing' && (
          <>
            {as}
            {phase.places.map(({ place, near }) => (
              <Pressable
                key={placeId(place)}
                accessibilityRole="button"
                accessibilityLabel={placeName(place)}
                style={({ pressed }) => [styles.place, { borderColor: theme.border, backgroundColor: pressed ? theme.bubble : theme.card }]}
                onPress={() => void choose(place)}
              >
                <Glyph name="monitor" size={22} color={theme.text} weight={1.7} />
                <View style={{ flex: 1, gap: 2 }}>
                  <Text style={[styles.placeName, { color: theme.text }]}>{placeName(place)}</Text>
                  <Text style={[styles.placeDetail, { color: theme.muted }]}>{near ? t('{group} · on this network', { group: place.group.name }) : t('{group} · not on this network', { group: place.group.name })}</Text>
                </View>
                <Glyph name="chevron" size={18} color={theme.faint} weight={2} />
              </Pressable>
            ))}
            <Text style={[styles.foot, { color: theme.faint }]}>{t('This phone shows one computer’s bots at a time. For now that computer has to be on the network this phone is on: one that is not is waited for.')}</Text>
            {plain(t('Cancel'), startOver)}
          </>
        )}
        {phase.at === 'waiting' && (
          <>
            {as}
            <Text accessibilityRole="header" style={[styles.heading, { color: theme.text }]}>{t('Waiting for {computer}’s network', { computer: phase.place.computer.name })}</Text>
            {lead(t('{computer} does not answer from the network this phone is on. The phone gets in by itself the first time it does, while this app is open.', { computer: phase.place.computer.name }))}
            {lead(t('Your sign-in is kept on this phone only until then, and until {when} at most. After that, sign in again.', { when: until(phase.until) }))}
            {primary(t('Look again'), () => void look(true))}
            {plain(t('Forget'), () => void forgetWaiting())}
          </>
        )}
        {phase.at === 'in' && (
          <>
            {as}
            {lead(t('This phone is paired with your bots on {computer}. From here on it works like any paired phone, at home even when OpenKumi Connect cannot be reached.', { computer: phase.place.computer.name }))}
            {primary(t('Open my bots'), phase.open)}
          </>
        )}
        {!!error && <Text accessibilityRole="alert" style={[styles.error, { color: theme.err }]}>{error}</Text>}
      </ScrollView>
    </>
  )
}

const styles = StyleSheet.create({
  page: { padding: 20, gap: 10 },
  lead: { fontSize: 15, lineHeight: 22, marginBottom: 4 },
  as: { fontSize: 13 },
  heading: { fontSize: 19, lineHeight: 25, fontWeight: '700' },
  working: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12 },
  place: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, borderWidth: 1, borderRadius: 14 },
  placeName: { fontSize: 16, fontWeight: '600' },
  placeDetail: { fontSize: 13, lineHeight: 18 },
  foot: { fontSize: 13, lineHeight: 19, marginTop: 4 },
  button: { height: 48, borderRadius: 12, alignItems: 'center', justifyContent: 'center', marginTop: 6 },
  buttonText: { fontSize: 16, fontWeight: '600' },
  error: { fontSize: 14, lineHeight: 20 },
})
