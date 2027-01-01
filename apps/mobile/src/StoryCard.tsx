// Where a month's story is opened from (app/story.tsx): a card on Stats › Team View, and on Today
// in the first week of a month until it is opened or put away. Nothing is shown where there is no
// story to tell.
import { Pressable, StyleSheet, Text, View } from 'react-native'
import { useRouter } from 'expo-router'
import { isNews, useStory } from '@openkumi/client/story'
import { useStore } from '@openkumi/client/store'
import { t } from '@openkumi/client/i18n'
import { Glyph } from './icons'
import { Mascot } from './Mascot'
import { dressOf } from './StoryPages'
import { monthName, sawStory, useSeenStory } from './storyWords'
import { useAppearance, useTheme } from './theme'

/** The first days of a month, when the month that is over is pointed at; the story itself knows better (isNews). */
const early = () => new Date().getDate() <= 8

export function StoryCard({ onToday }: { onToday?: boolean }) {
  const theme = useTheme()
  const dark = useAppearance() === 'dark'
  const router = useRouter()
  const database = useStore((s) => s.database)
  const seen = useSeenStory()
  const story = useStory(!onToday || early())
  if (!story || (onToday && (!isNews(story) || seen === story.month.key))) return null
  const dress = dressOf('cover', theme, dark)
  const crowd = (story.pages[0].kind === 'cover' ? story.pages[0].bots : []).slice(0, 3)
  return (
    <View>
      <Pressable
        accessibilityRole="button"
        style={({ pressed }) => [styles.card, { backgroundColor: dress.back, opacity: pressed ? 0.85 : 1, paddingRight: onToday ? 46 : 16 }]}
        onPress={() => router.push('/story')}
      >
        <View style={styles.crowd}>
          {crowd.map((id, i) => {
            const bot = story.bots.find((b) => b.id === id)
            return <View key={id} style={i > 0 && { marginLeft: -14 }}><Mascot look={bot?.look} emoji={bot?.emoji ?? '🤖'} size={48} crop="head" /></View>
          })}
        </View>
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={{ color: dress.ink, fontSize: 17, fontWeight: '800', letterSpacing: -0.3 }}>{story.soFar ? t('{month} with your bots, so far', { month: monthName(story) }) : t('{month} with your bots', { month: monthName(story) })}</Text>
          <Text style={{ color: dress.ink, fontSize: 14, opacity: 0.85 }}>{t('Your month as a story')}</Text>
        </View>
        {!onToday && <Glyph name="chevron" size={18} color={dress.ink} weight={2.2} />}
      </Pressable>
      {onToday && (
        <Pressable accessibilityRole="button" accessibilityLabel={t('Hide')} hitSlop={8} style={styles.hide} onPress={() => sawStory(database, story)}>
          <Glyph name="x" size={15} color={dress.ink} weight={2.2} />
        </Pressable>
      )}
    </View>
  )
}

const styles = StyleSheet.create({
  card: { borderRadius: 18, padding: 16, minHeight: 78, flexDirection: 'row', alignItems: 'center', gap: 13, overflow: 'hidden' },
  // They look over the card's own edge.
  crowd: { flexDirection: 'row', alignSelf: 'flex-end', marginBottom: -16 },
  hide: { position: 'absolute', right: 8, top: 0, bottom: 0, width: 34, alignItems: 'center', justifyContent: 'center' },
})
