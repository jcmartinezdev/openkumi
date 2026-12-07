// Plain words that can be selected where they are, as in the iPhone's own apps: touch and hold a
// word, drag the handles, then Copy, Look Up, Translate or Share. React Native's own text can only
// be copied whole, so these are drawn by the iPhone's text view, read-only. A bot's Markdown has a
// text view of its own (src/Markdown.tsx).
import type { ReactNode } from 'react'
import { type StyleProp, Text, TextInput, type TextStyle } from 'react-native'

/** `children` are the words, with any `<Text>` spans styled inside them (a mention, say). */
export function SelectableText({ children, style }: { children: ReactNode; style?: StyleProp<TextStyle> }) {
  return (
    <TextInput editable={false} multiline scrollEnabled={false} accessibilityRole="text" style={[{ padding: 0 }, style]}>
      <Text>{children}</Text>
    </TextInput>
  )
}
