// A picture on its own, full screen, to be pinched and moved around: one sent in a conversation
// (`threadId` and `id`), or one at a server path of its own, such as a file of a bot's workspace (`path`).
// Along the bottom, it can be shared or saved to Photos.
import { Image, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native'
import { useLocalSearchParams, useRouter } from 'expo-router'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { keptAt } from '@openkumi/client/attachments'
import { useServerFile } from '@openkumi/client/store'
import { Glyph } from '../src/icons'
import { canSave, isPhoto, saveToPhotos, share } from '../src/Save'
import { ToastHost } from '../src/Toast'
import { t } from '@openkumi/client/i18n'

export default function Picture() {
  const { threadId, id, path, name } = useLocalSearchParams<{ threadId?: string; id?: string; path?: string; name: string }>()
  const at = path ?? keptAt(threadId ?? '', id ?? '')
  const source = useServerFile(at)
  const router = useRouter()
  const insets = useSafeAreaInsets()
  const file = { path: at, name }
  return (
    <View style={styles.viewer}>
      <ScrollView maximumZoomScale={5} minimumZoomScale={1} centerContent showsHorizontalScrollIndicator={false} showsVerticalScrollIndicator={false} contentContainerStyle={{ flexGrow: 1 }}>
        {source && <Image source={source} style={{ flex: 1 }} resizeMode="contain" accessibilityLabel={name} />}
      </ScrollView>
      <Pressable accessibilityRole="button" accessibilityLabel={t('Close')} hitSlop={12} onPress={() => router.back()} style={[styles.close, { top: insets.top + 8 }]}>
        <Glyph name="x" size={16} color="#fff" weight={2.4} />
      </Pressable>
      {canSave && (
        <View style={[styles.actions, { bottom: Math.max(insets.bottom, 16) + 8 }]} pointerEvents="box-none">
          <Pressable accessibilityRole="button" accessibilityLabel={t('Share')} hitSlop={6} onPress={() => void share([file])} style={({ pressed }) => [styles.button, styles.round, pressed && styles.pressed]}>
            <Glyph name="share" size={20} color="#fff" weight={2} />
          </Pressable>
          {isPhoto(name) && (
            <Pressable accessibilityRole="button" hitSlop={6} onPress={() => void saveToPhotos([file])} style={({ pressed }) => [styles.button, styles.pill, pressed && styles.pressed]}>
              <Glyph name="save" size={19} color="#fff" weight={2} />
              <Text style={styles.label}>{t('Save to Photos')}</Text>
            </Pressable>
          )}
        </View>
      )}
      {/* Over the app's own: this screen covers everything, the app's toasts included. */}
      <ToastHost below={8} />
    </View>
  )
}

const styles = StyleSheet.create({
  viewer: { flex: 1, backgroundColor: '#000' },
  close: { position: 'absolute', right: 16, width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(255,255,255,0.18)' },
  actions: { position: 'absolute', left: 0, right: 0, flexDirection: 'row', justifyContent: 'center', gap: 12 },
  button: { height: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(255,255,255,0.16)', borderWidth: StyleSheet.hairlineWidth, borderColor: 'rgba(255,255,255,0.22)' },
  round: { width: 48 },
  pill: { flexDirection: 'row', gap: 8, paddingHorizontal: 20 },
  pressed: { backgroundColor: 'rgba(255,255,255,0.28)' },
  label: { color: '#fff', fontSize: 16, fontWeight: '600' },
})
