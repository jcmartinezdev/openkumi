// In the composer: what the bot runs on now, and how hard it is set to think when that was chosen.
// Tapping it opens the model sheet (app/model/[botId].tsx).
import { Pressable, StyleSheet, Text } from 'react-native'
import type { Bot } from '@openkumi/shared'
import { EFFORT_LABEL, useModels } from '@openkumi/client/models'
import { useStore } from '@openkumi/client/store'
import { t } from '@openkumi/client/i18n'
import { Glyph, ProviderIcon } from './icons'
import { useTheme } from './theme'

/** What a bot runs on, in words: its provider, its model's name and its reasoning level. Also shown in Settings. */
export function useBotModel(bot: Bot) {
  const provider = useStore((s) => s.providers.find((p) => p.id === bot.provider))
  const models = useModels(bot.provider, provider?.connected)
  // No model stored means the provider's own default, which is the first it lists.
  const name = (bot.model ? models.find((m) => m.id === bot.model) : models[0])?.name ?? (bot.model || t('Default'))
  const effort = bot.effort ? EFFORT_LABEL[bot.effort] : ''
  return { provider, name, effort }
}

export function ModelChip({ bot, onPress }: { bot: Bot; onPress: () => void }) {
  const theme = useTheme()
  const { provider, name, effort } = useBotModel(bot)
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={effort ? t('Model: {name}, {effort} reasoning', { name, effort }) : t('Model: {name}', { name })}
      accessibilityHint={t('Chooses what the bot runs on')}
      hitSlop={6}
      style={({ pressed }) => [styles.chip, pressed && { backgroundColor: theme.bubble }]}
      onPress={onPress}
    >
      {provider && <ProviderIcon provider={provider} size={17} color={theme.text} />}
      <Text style={[styles.name, { color: theme.text }]} numberOfLines={1}>{name}</Text>
      {!!effort && <Text style={{ color: theme.muted, fontSize: 15 }} numberOfLines={1}>· {effort}</Text>}
      <Glyph name="down" size={13} color={theme.muted} weight={2.2} />
    </Pressable>
  )
}

const styles = StyleSheet.create({
  chip: { flexDirection: 'row', alignItems: 'center', gap: 7, flexShrink: 1, height: 36, paddingHorizontal: 10, borderRadius: 18 },
  name: { flexShrink: 1, fontSize: 15, fontWeight: '500' },
})
