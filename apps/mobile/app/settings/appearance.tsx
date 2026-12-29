// How the app looks on this phone: light or dark, the colour theme, the font and size messages are
// written in, and whether mascots move. Kept on the phone, as the computer keeps its own; the
// person's own themes are made on the computer and kept by their server, so the phone offers them too.
import { Pressable, StyleSheet, Text, View } from 'react-native'
import * as Haptics from 'expo-haptics'
import type { Bot } from '@openkumi/shared'
import { PALETTES, type Palette, paletteFrom, swatchColor } from '@openkumi/client/themes'
import { FONT_FAMILY, FONT_LABEL, type Prefs, TEXT_SIZE_LABEL, THEME_LABEL, setPref, setPrefs, textScaleOf, usePrefs } from '../../src/prefs'
import { Row, Section, Segments, SettingsPage, SwitchRow } from '../../src/SettingsUi'
import { BotColors, type Theme, themeOf, useAppearance, useOwnThemes, useTheme, useWornPalette } from '../../src/theme'
import { Jelly } from '../../src/Mascot'
import { LANGUAGES, type Language, t } from '@openkumi/client/i18n'
import { chooseLanguage, chosenLanguage, phoneLanguage } from '../../src/language'
import { handNow, note } from '@openkumi/client/telemetry'
import { saveSettings, useStore } from '@openkumi/client/store'

/**
 * Puts the app in a language, or back to the phone's (null). A server that keeps the language its
 * person reads OpenKumi in, and is there, is told first, before the app starts again: their bots write in it.
 */
async function switchLanguage(choice: Language | null, serverKeeps: boolean) {
  // A slow answer does not hold the switch up: the phone's own language never waits on the server.
  if (serverKeeps) await Promise.race([saveSettings({ language: choice ?? phoneLanguage() }).catch(() => {}), new Promise((done) => setTimeout(done, 3000))])
  // Recorded, and handed to the server before the app starts again, for its makers to see which languages people pick.
  note({ event: 'language changed', from: chosenLanguage() ?? 'device', to: choice ?? 'device' })
  await Promise.race([handNow().catch(() => {}), new Promise((done) => setTimeout(done, 1500))])
  await chooseLanguage(choice)
}

export default function AppearanceSettings() {
  // Only a server that is there, and keeps the language, is told it.
  const serverKeeps = useStore((s) => s.connected && s.settings.language !== undefined)
  const main = useStore((s) => s.bots[0]) as Bot | undefined
  const theme = useTheme()
  const mode = useAppearance()
  const prefs = usePrefs()
  const worn = useWornPalette()
  const own = useOwnThemes()
  const pick = <K extends keyof Prefs>(key: K, value: Prefs[K]) => (void Haptics.selectionAsync(), setPref(key, value))
  const palettes: [Palette, Prefs['ownPalette']][] = [...PALETTES.map((p) => [p, null] as [Palette, null]), ...own.map((mine) => [paletteFrom(mine), mine] as [Palette, typeof mine])]

  return (
    <SettingsPage title={t('Appearance')} subtitle={t('This phone')}>
      <Section bare title={t('Light or dark')} footer={t('System follows the phone’s own setting, light by day and dark by night if it is set to.')}>
        <View accessibilityRole="radiogroup" accessibilityLabel={t('Light or dark')} style={styles.modes}>
          {(Object.keys(THEME_LABEL) as Prefs['theme'][]).map((choice) => (
            <Pressable
              key={choice}
              accessibilityRole="radio"
              accessibilityLabel={THEME_LABEL[choice]}
              accessibilityState={{ checked: prefs.theme === choice }}
              style={({ pressed }) => [styles.mode, { backgroundColor: theme.groupCard, borderColor: prefs.theme === choice ? theme.accent : 'transparent' }, pressed && { transform: [{ scale: 0.97 }] }]}
              onPress={() => prefs.theme !== choice && pick('theme', choice)}
            >
              <View style={[styles.phone, { borderColor: theme.border }]}>
                {choice === 'system' ? (
                  <>
                    <Preview look={themeOf(worn, 'light')} />
                    <Preview look={themeOf(worn, 'dark')} />
                  </>
                ) : (
                  <Preview look={themeOf(worn, choice)} />
                )}
              </View>
              <Text style={{ color: prefs.theme === choice ? theme.text : theme.muted, fontSize: 15, fontWeight: prefs.theme === choice ? '600' : '400' }}>{THEME_LABEL[choice]}</Text>
            </Pressable>
          ))}
        </View>
      </Section>

      <Section title={t('Theme')} footer={t('Make your own themes in OpenKumi on your computer: they show up here too.')}>
        <View accessibilityRole="radiogroup" accessibilityLabel={t('Theme')} style={styles.themes}>
          {palettes.map(([palette, mine]) => {
            const on = worn.id === palette.id
            return (
              <Pressable
                key={palette.id}
                accessibilityRole="radio"
                accessibilityLabel={palette.name}
                accessibilityState={{ checked: on }}
                style={({ pressed }) => [styles.theme, pressed && { opacity: 0.7 }]}
                onPress={() => !on && (void Haptics.selectionAsync(), setPrefs({ palette: palette.id, ownPalette: mine }))}
              >
                <View style={[styles.dish, { backgroundColor: themeOf(palette, mode).group, borderColor: on ? theme.accent : theme.border, borderWidth: on ? 2.5 : StyleSheet.hairlineWidth }]}>
                  <Jelly color={swatchColor(palette, mode)} size={34} />
                </View>
                <Text style={{ color: on ? theme.text : theme.muted, fontSize: 13, fontWeight: on ? '600' : '400' }} numberOfLines={1}>{palette.name}</Text>
              </Pressable>
            )
          })}
        </View>
        <SwitchRow label={t('Bots in their own colour')} detail={t('A bot’s conversation takes its mascot’s colour.')} value={prefs.botColors} onChange={(on) => pick('botColors', on)} />
      </Section>

      <Section title={t('Conversation')} footer={t('For what is said in a conversation. The rest of the app follows the phone’s own text size.')}>
        <BotColors bot={main}>
          <Sample font={prefs.font} size={prefs.textSize} />
        </BotColors>
        <View style={styles.choices}>
          <Text style={[styles.choice, { color: theme.muted }]}>{t('Font')}</Text>
          <Segments label={t('Font')} value={prefs.font} options={(Object.keys(FONT_LABEL) as Prefs['font'][]).map((font) => [font, FONT_LABEL[font]] as const)} onChange={(font) => pick('font', font)} />
          <Text style={[styles.choice, { color: theme.muted }]}>{t('Message text size')}</Text>
          <Segments label={t('Message text size')} value={prefs.textSize} options={(Object.keys(TEXT_SIZE_LABEL) as Prefs['textSize'][]).map((size) => [size, TEXT_SIZE_LABEL[size]] as const)} onChange={(size) => pick('textSize', size)} />
        </View>
        <SwitchRow label={t('Mascots move')} detail={t('Bots squish and blink now and then.')} value={prefs.motion} onChange={(on) => pick('motion', on)} />
      </Section>

      {/* A list, as there are more languages than a row of segments has room for. */}
      <Section title={t('Language')} footer={t('Phone follows the language of this phone. The app starts again in the one you pick.')}>
        {[['phone', t('Phone ({language})', { language: LANGUAGES.find((l) => l.id === phoneLanguage())!.name })] as const, ...LANGUAGES.map((l) => [l.id, l.name] as const)].map(([choice, name]) => (
          <Row
            key={choice}
            label={name}
            checked={choice === (chosenLanguage() ?? 'phone')}
            onPress={() => choice !== (chosenLanguage() ?? 'phone') && (void Haptics.selectionAsync(), void switchLanguage(choice === 'phone' ? null : choice, serverKeeps))}
          />
        ))}
      </Section>
    </SettingsPage>
  )
}

/** A message of the owner's and a reply, in the font, size and colours picked. */
function Sample({ font, size }: { font: Prefs['font']; size: Prefs['textSize'] }) {
  const theme = useTheme()
  const scale = textScaleOf(size)
  const fontFamily = FONT_FAMILY[font]
  return (
    <View style={styles.sample}>
      <View style={[styles.bubble, { backgroundColor: theme.bubble }]}>
        <Text style={{ color: theme.text, fontSize: 16 * scale, lineHeight: 22 * scale, fontFamily }}>{t('What’s on my calendar tomorrow?')}</Text>
      </View>
      <Text style={{ color: theme.text, fontSize: 16 * scale, lineHeight: 23 * scale, fontFamily }}>{t('Two meetings: the design review at 10:00 and lunch with Sam at 13:00.')}</Text>
    </View>
  )
}

/** A small picture of a conversation in one of the dresses: a reply, then a message of the user's. */
function Preview({ look }: { look: Theme }) {
  return (
    <View style={[styles.half, { backgroundColor: look.bg }]}>
      <View style={[styles.bar, { backgroundColor: look.faint, width: '70%' }]} />
      <View style={[styles.bar, { backgroundColor: look.faint, width: '45%' }]} />
      <View style={{ flex: 1 }} />
      <View style={[styles.pill, { backgroundColor: look.bubble }]} />
      <View style={[styles.composer, { borderColor: look.border, backgroundColor: look.raised }]}>
        <View style={[styles.send, { backgroundColor: look.primary }]} />
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  modes: { flexDirection: 'row', gap: 10 },
  mode: { flex: 1, alignItems: 'center', gap: 10, paddingTop: 14, paddingBottom: 12, borderRadius: 18, borderWidth: 2 },
  phone: { flexDirection: 'row', width: 58, height: 100, borderRadius: 14, borderWidth: 1.5, overflow: 'hidden' },
  half: { flex: 1, paddingHorizontal: 5, paddingTop: 12, paddingBottom: 5, gap: 4 },
  bar: { height: 4, borderRadius: 2, opacity: 0.6 },
  pill: { alignSelf: 'flex-end', width: '75%', height: 10, borderRadius: 5, marginBottom: 2 },
  composer: { height: 12, borderRadius: 6, borderWidth: StyleSheet.hairlineWidth, alignItems: 'flex-end', justifyContent: 'center', paddingHorizontal: 1.5 },
  send: { width: 7, height: 7, borderRadius: 4 },
  themes: { flexDirection: 'row', flexWrap: 'wrap', paddingVertical: 14, paddingHorizontal: 6, rowGap: 14 },
  theme: { width: '33.33%', alignItems: 'center', gap: 6, paddingHorizontal: 4 },
  dish: { width: 58, height: 58, borderRadius: 29, alignItems: 'center', justifyContent: 'center' },
  sample: { padding: 16, gap: 12 },
  bubble: { alignSelf: 'flex-end', maxWidth: '86%', paddingHorizontal: 14, paddingVertical: 9, borderRadius: 18 },
  choices: { paddingHorizontal: 16, paddingTop: 12, paddingBottom: 16, gap: 8 },
  choice: { fontSize: 13, marginTop: 2 },
})
