import { useRef, useState } from 'react'
import { Pressable, StyleSheet, Text, TextInput, type TextInputInstance, View } from 'react-native'
import { useRouter } from 'expo-router'
import type { ArtifactSummary } from '@openkumi/shared'
import { examples, useArtifactPrompt } from '@openkumi/client/artifacts'
import { t } from '@openkumi/client/i18n'
import { Avatar, Note, Row, Section } from './SettingsUi'
import { Glyph } from './icons'
import { useTheme } from './theme'

export function ArtifactPrompt({ initial, target, close }: { initial?: string; target?: ArtifactSummary; close?: () => void }) {
  const router = useRouter()
  const theme = useTheme()
  const [picking, setPicking] = useState(false)
  const input = useRef<TextInputInstance>(null)
  const prompt = useArtifactPrompt(bot => {
    close?.()
    router.push({ pathname: '/chat/[id]', params: { id: 'bot:' + bot } })
  }, target, initial)
  const placeholder = target ? t('What should change?') : t('Describe a live artifact…')
  const choose = !target && !initial && prompt.bots.length > 1
  return (
    <View style={{ gap: 16 }}>
      <View style={{ gap: 6 }}>
        <Text accessibilityRole="header" style={[styles.heading, { color: theme.text }]}>
          {target ? t('Change “{title}”', { title: target.title }) : t('What would you like to build?')}
        </Text>
        {!target && <Text style={{ color: theme.muted, fontSize: 15, lineHeight: 21 }}>{t('Design a page with your bot in chat. It lives here and can refresh on a schedule.')}</Text>}
      </View>
      <View style={{ gap: 14, borderRadius: 18, padding: 14, backgroundColor: theme.groupCard }}>
        <TextInput
          ref={input} value={prompt.text} onChangeText={prompt.setText} editable={!prompt.sending}
          multiline autoFocus={!!close} accessibilityLabel={placeholder} placeholder={placeholder} placeholderTextColor={theme.faint}
          style={{ minHeight: 88, maxHeight: 200, fontSize: 16, color: theme.text, textAlignVertical: 'top' }}
        />
        <View style={styles.row}>
          <Pressable accessibilityRole="button" disabled={!choose} onPress={() => setPicking(!picking)} style={[styles.row, { flexShrink: 1 }]}>
            <Avatar bot={prompt.bot} size={28} />
            <Text numberOfLines={1} style={{ color: theme.text, flexShrink: 1, fontWeight: '500' }}>{prompt.bot?.name}</Text>
            {choose && <Glyph name="chevron" size={13} color={theme.muted} />}
          </Pressable>
          <Pressable accessibilityRole="button" disabled={!prompt.ready} onPress={prompt.send} style={[styles.send, { backgroundColor: prompt.ready ? theme.primary : theme.bubble }]}>
            <Text style={{ color: prompt.ready ? theme.onPrimary : theme.faint, fontWeight: '600' }}>{t('Ask in chat')}</Text>
          </Pressable>
        </View>
      </View>
      {!!prompt.error && <Note tone="error">{prompt.error}</Note>}
      {picking && <Section>
        {prompt.bots.map(bot => <Row key={bot.id} leading={<Avatar bot={bot} size={30} />} label={bot.name} checked={bot.id === prompt.bot?.id} onPress={() => { prompt.pick(bot.id); setPicking(false) }} />)}
      </Section>}
      {!target && examples().map((example, i) => (
        <Pressable key={example} accessibilityRole="button" style={styles.row} onPress={() => { prompt.setText(example); input.current?.focus() }}>
          <Glyph name={i === 0 ? 'clock' : i === 1 ? 'file' : 'table'} color={theme.accent} size={18} />
          <Text style={{ flex: 1, color: theme.muted, fontSize: 15, lineHeight: 21 }}>{example}</Text>
        </Pressable>
      ))}
      {close && <Pressable accessibilityRole="button" onPress={close} style={{ padding: 10 }}><Text style={{ color: theme.accent, textAlign: 'center', fontSize: 16 }}>{t('Cancel')}</Text></Pressable>}
    </View>
  )
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, justifyContent: 'space-between' },
  send: { paddingVertical: 11, paddingHorizontal: 16, borderRadius: 20 },
  heading: { fontSize: 24, letterSpacing: -0.5, fontWeight: '700' },
})
