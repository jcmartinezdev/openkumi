// A time, a day, or both, picked in a row. The iPhone's picker is a button that shows what is
// picked; Android's is a dialog, opened from a button of ours that shows the same.
import { useState } from 'react'
import { Pressable, StyleSheet, Text } from 'react-native'
import DateTimePicker, { DateTimePickerAndroid } from '@react-native-community/datetimepicker'
import { locale } from '@openkumi/client/i18n'
import { ANDROID } from './platform'
import { useAppearance, useTheme } from './theme'

interface DatePickProps {
  accessibilityLabel?: string
  value: Date
  mode: 'time' | 'date' | 'datetime'
  minimumDate?: Date
  onChange: (picked: Date) => void
}

export function DatePick(props: DatePickProps) {
  const appearance = useAppearance()
  if (ANDROID) return <Opened {...props} />
  const { accessibilityLabel, value, mode, minimumDate, onChange } = props
  return <DateTimePicker accessibilityLabel={accessibilityLabel} value={value} mode={mode} display="compact" locale={locale()} minimumDate={minimumDate} themeVariant={appearance} onValueChange={(_, picked) => onChange(picked)} />
}

const DAY = { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' } as const
const TIME = { hour: '2-digit', minute: '2-digit' } as const

function Opened({ accessibilityLabel, value, mode, minimumDate, onChange }: DatePickProps) {
  const theme = useTheme()
  const [open, setOpen] = useState(false)
  const shown = mode === 'time' ? value.toLocaleTimeString(locale(), TIME) : mode === 'date' ? value.toLocaleDateString(locale(), DAY) : `${value.toLocaleDateString(locale(), DAY)}, ${value.toLocaleTimeString(locale(), TIME)}`
  const show = (part: 'time' | 'date', from: Date, picked: (date: Date) => void) =>
    DateTimePickerAndroid.open({ mode: part, value: from, minimumDate: part === 'date' ? minimumDate : undefined, onValueChange: (_, date) => (setOpen(false), picked(date)), onDismiss: () => setOpen(false) })
  /** Never before the first time allowed: the dialog for a time knows nothing of the day. */
  const settle = (date: Date) => onChange(minimumDate && date < minimumDate ? minimumDate : date)
  const press = () => {
    if (open) return
    setOpen(true)
    if (mode !== 'datetime') return show(mode, value, settle)
    // The day, then the time on it.
    show('date', value, (day) => {
      const from = new Date(day)
      from.setHours(value.getHours(), value.getMinutes(), 0, 0)
      show('time', from, (time) => {
        from.setHours(time.getHours(), time.getMinutes(), 0, 0)
        settle(from)
      })
    })
  }
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={accessibilityLabel} accessibilityValue={{ text: shown }} hitSlop={6} onPress={press} style={({ pressed }) => [styles.button, { backgroundColor: theme.bubble, opacity: pressed ? 0.7 : 1 }]}>
      <Text style={{ color: theme.text, fontSize: 16, lineHeight: 22 }}>{shown}</Text>
    </Pressable>
  )
}

const styles = StyleSheet.create({ button: { alignSelf: 'flex-start', borderRadius: 8, paddingHorizontal: 12, paddingVertical: 6 } })
