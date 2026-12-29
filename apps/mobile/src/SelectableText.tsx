// Plain words that can be selected where they are, as in the iPhone's own apps: touch and hold a
// word, drag the handles, then Copy, Look Up, Translate or Share. React Native's own text can only
// be copied whole, so these are drawn by the iPhone's text view, read-only. A bot's Markdown has a
// text view of its own (src/Markdown.tsx). On Android it is the other way round: its own text can be
// selected in part, and a field that cannot be written in cannot be selected at all.
import type { ReactNode } from 'react'
import { type StyleProp, Text, TextInput, type TextStyle } from 'react-native'
import { ANDROID } from './platform'

/** `children` are the words, with any `<Text>` spans styled inside them (a mention, say). */
export function SelectableText({ children, style }: { children: ReactNode; style?: StyleProp<TextStyle> }) {
  if (ANDROID) return <Text selectable style={style}>{children}</Text>
  return (
    <TextInput editable={false} multiline scrollEnabled={false} accessibilityRole="text" style={[{ padding: 0 }, style]}>
      <Text>{children}</Text>
    </TextInput>
  )
}
