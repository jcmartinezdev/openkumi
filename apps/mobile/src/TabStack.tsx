// Each tab of the first screen has a bar of its own on top, as the screens pushed over the tabs
// have (app/_layout.tsx): a stack that holds only the tab's page, in the same colours. The call
// bar's room is kept by the screen that holds the tabs, so it is not kept here again.
import { Stack } from 'expo-router'
import { useAppearance, useTheme } from './theme'

/** `grouped` is for a page of rows on the grey of the phone's own Settings, as the dashboards are. */
export function TabStack({ grouped = false }: { grouped?: boolean }) {
  const theme = useTheme()
  const appearance = useAppearance()
  const background = grouped ? theme.group : theme.bg
  return (
    <Stack
      screenOptions={{
        headerStyle: { backgroundColor: background },
        headerTintColor: theme.text,
        headerShadowVisible: false,
        contentStyle: { backgroundColor: background },
        headerBackButtonDisplayMode: 'minimal',
        statusBarStyle: appearance === 'dark' ? 'light' : 'dark',
      }}
    />
  )
}
