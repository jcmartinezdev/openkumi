// The first screen's three tabs, in the bar iOS draws: the bots, Today, and the dashboards. Today
// carries how many bots wait for their owner, and shows them first; the dashboards carry how many
// alerts are open. What is opened from a tab (a conversation, the settings, a dashboard) covers the
// bar until it is closed. Until the server has answered, or while it cannot be worked with, there
// is nothing to switch between: the bar is not there, and the bots' tab says why.
import { NativeTabs } from 'expo-router/native-tabs'
import { useWaiting } from '@openkumi/client/briefing'
import { boardName } from '@openkumi/client/dashboards'
import { t } from '@openkumi/client/i18n'
import { useStore } from '@openkumi/client/store'
import { useTheme } from '../../src/theme'

export default function Tabs() {
  const theme = useTheme()
  const ready = useStore((s) => s.loaded && !s.outdated && !s.newer)
  // A server from before dashboards has none to show.
  const boards = useStore((s) => !!s.dashboards)
  const alerts = useStore((s) => s.dashboards?.filter((d) => d.notice).length ?? 0)
  // As many as Today shows first.
  const waiting = useWaiting().length
  return (
    <NativeTabs tintColor={theme.accent} minimizeBehavior="onScrollDown" hidden={!ready}>
      <NativeTabs.Trigger name="(bots)">
        <NativeTabs.Trigger.Icon sf={{ default: 'bubble.left.and.bubble.right', selected: 'bubble.left.and.bubble.right.fill' }} />
        <NativeTabs.Trigger.Label>{t('Bots')}</NativeTabs.Trigger.Label>
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="today">
        <NativeTabs.Trigger.Icon sf={{ default: 'sun.max', selected: 'sun.max.fill' }} />
        <NativeTabs.Trigger.Label>{t('Today')}</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Badge hidden={!waiting}>{waiting ? String(waiting) : undefined}</NativeTabs.Trigger.Badge>
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="boards" hidden={!boards}>
        <NativeTabs.Trigger.Icon sf={{ default: 'tablecells', selected: 'tablecells.fill' }} />
        <NativeTabs.Trigger.Label>{boardName()}</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Badge hidden={!alerts}>{alerts ? String(alerts) : undefined}</NativeTabs.Trigger.Badge>
      </NativeTabs.Trigger>
    </NativeTabs>
  )
}
