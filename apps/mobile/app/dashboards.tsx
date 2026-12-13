import { useMemo, useState } from 'react'
import { Linking, Pressable, Text, TextInput, View } from 'react-native'
import { useRouter, useLocalSearchParams } from 'expo-router'
import { boardName, DashboardScreen, draftItemOf, plot, type DashboardUI } from '@openkumi/client/dashboards'
import { useStore } from '@openkumi/client/store'
import { locale } from '@openkumi/client/i18n'
import { Avatar, SettingsPage } from '../src/SettingsUi'
import { useTheme } from '../src/theme'

const controls: Omit<DashboardUI, 'connect'> = {
  Box: ({ kind, children }) => {
    const theme = useTheme()
    const row = kind === 'row' || kind === 'line'
    const card = kind === 'warning' || kind === 'card' || kind === 'hero' || kind === 'banner'
    return (
      <View
        style={[
          { gap: kind === 'space' ? 18 : kind === 'line' ? 10 : 8, flexShrink: 1 },
          row && { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center' },
          kind === 'line' && { justifyContent: 'space-between', borderTopWidth: 1, borderColor: theme.border, paddingTop: 10 },
          card && {
            backgroundColor: kind === 'warning' ? theme.errTint : kind === 'banner' ? theme.freshTint : theme.groupCard,
            borderRadius: 18,
            padding: 16,
            gap: 12,
          },
        ]}
      >
        {children}
      </View>
    )
  },
  Text: ({ tone, children }) => {
    const theme = useTheme()
    return (
      <Text
        accessibilityRole={tone === 'title' ? 'header' : undefined}
        style={{
          color: tone === 'small' ? theme.muted : tone === 'error' ? theme.err : tone === 'accent' ? theme.accent : theme.text,
          fontSize: tone === 'small' ? 13 : tone === 'title' ? 26 : tone === 'metric' ? 34 : 16,
          flexShrink: 1,
          fontVariant: ['tabular-nums'],
          fontWeight: tone && tone !== 'small' ? '600' : '400',
        }}
      >
        {children}
      </Text>
    )
  },
  Button: ({ on, kind, disabled, children }) => {
    const theme = useTheme()
    return (
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ disabled, selected: kind === 'active' }}
        onPress={on}
        disabled={disabled}
        style={({ pressed }) => ({
          minHeight: 44,
          flexShrink: 1,
          justifyContent: 'center',
          borderRadius: 12,
          paddingHorizontal: kind === 'link' ? 2 : 12,
          paddingVertical: 9,
          opacity: disabled || pressed ? 0.48 : 1,
          backgroundColor: kind === 'link' ? 'transparent' : kind === 'primary' ? theme.primary : kind === 'active' ? theme.freshTint : theme.bubble,
        })}
      >
        <Text
          style={{
            fontWeight: '600',
            fontSize: 15,
            color:
              kind === 'link' || kind === 'active' ? theme.accent : kind === 'primary' ? theme.onPrimary : kind === 'danger' ? theme.err : theme.text,
          }}
        >
          {children}
        </Text>
      </Pressable>
    )
  },
  Face: ({ id }) => <Avatar bot={useStore((s) => s.bots.find((b) => b.id === id))} />,
  Input: ({ label, value, set, hint, multi }) => {
    const theme = useTheme()
    return (
      <View style={{ gap: 6 }}>
        <Text style={{ fontWeight: '500', color: theme.text }}>{label}</Text>
        <TextInput
          value={value}
          onChangeText={set}
          accessibilityLabel={label}
          placeholder={hint}
          placeholderTextColor={theme.muted}
          multiline={multi}
          autoCapitalize="none"
          autoCorrect={false}
          style={{
            borderRadius: 12,
            borderColor: theme.border,
            borderWidth: 1,
            color: theme.text,
            backgroundColor: theme.bg,
            padding: 12,
            minHeight: multi ? 110 : 46,
            fontSize: 16,
          }}
        />
      </View>
    )
  },
  Chart: ({ points, bars, name, every }) => {
    const theme = useTheme()
    const [width, measure] = useState(0)
    const dots = plot(points, bars, every)
    const stamp = (at: number) => new Date(at).toLocaleDateString(locale(), { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })
    if (!dots.length) return null
    const values = dots.map((p) => p.point.value!)
    return (
      <View accessible accessibilityLabel={name + ' · ' + Math.min(...values) + ' – ' + Math.max(...values)}>
        <View onLayout={(e) => measure(e.nativeEvent.layout.width)} style={{ height: 100 }}>
          {[6, 50, 94].map((top) => (
            <View key={top} style={{ position: 'absolute', top, left: 0, right: 0, height: 1, backgroundColor: theme.border }} />
          ))}
          {width > 0 &&
            dots.map(({ x, y, base, gap, point }, i) => {
              const left = (x * width) / 320
              const prev = dots[i - 1]
              const dx = prev && !gap ? ((prev.x - x) * width) / 320 : 0
              const dy = prev && !gap ? prev.y - y : 0
              const length = Math.max(3, Math.hypot(dx, dy))
              return (
                <View
                  key={point.at}
                  style={[
                    { position: 'absolute', backgroundColor: theme.accent, borderRadius: 2 },
                    bars
                      ? { left: left - 2, top: Math.min(y, base), width: 4, height: Math.max(1, Math.abs(base - y)) }
                      : {
                          left: left + dx / 2 - length / 2,
                          top: y + dy / 2 - 1,
                          width: length + 1,
                          height: 2,
                          transform: [{ rotate: Math.atan2(dy, dx) + 'rad' }],
                        },
                  ]}
                />
              )
            })}
        </View>
        <Text style={{ color: theme.muted, fontSize: 12 }}>
          {stamp(points[0].at)} – {stamp(points[points.length - 1].at)}
        </Text>
      </View>
    )
  },
  link: (url) => void Linking.openURL(url),
}

export default function Dashboards() {
  const router = useRouter()
  const { id, bot } = useLocalSearchParams<{ id?: string; bot?: string }>()
  const database = useStore((s) => s.database)
  const ui = useMemo<DashboardUI>(
    () => ({
      ...controls,
      connect: (botId, keys) => router.push({ pathname: keys ? '/settings/secrets/[botId]' : '/superpowers/[botId]', params: { botId } }),
    }),
    [router],
  )
  return (
    <SettingsPage title={boardName()}>
      <DashboardScreen
        key={JSON.stringify([database, id, bot])}
        id={id}
        bot={bot}
        ui={ui}
        go={(next, owner) => {
          if (!next) return router.back()
          const target = { pathname: '/dashboards' as const, params: { id: next, ...(owner ? { bot: owner } : {}) } }
          if (id === 'new' || draftItemOf(id)) router.replace(target)
          else router.push(target)
        }}
      />
    </SettingsPage>
  )
}
