// The three main tabs. A pushed chat or artifact covers the bar until closed.
import { useEffect, useRef } from 'react'
import { useRouter } from 'expo-router'
import { NativeTabs } from 'expo-router/native-tabs'
import { useWaiting } from '@openkumi/client/briefing'
import { t } from '@openkumi/client/i18n'
import { useStore } from '@openkumi/client/store'
import { ANDROID } from '../../src/platform'
import { useTheme } from '../../src/theme'

export default function Tabs() {
  const theme = useTheme()
  const router = useRouter()
  const ready = useStore((s) => s.loaded && !s.outdated && !s.newer)
  // Not on the first load, which a link may have opened on another tab: only once it was ready.
  const was = useRef(ready)
  useEffect(() => {
    if (was.current && !ready) router.navigate('/')
    was.current = ready
  }, [ready, router])
  const available = useStore((s) => !!s.artifacts)
  // As many as Today shows first.
  const waiting = useWaiting().length
  return (
    <NativeTabs tintColor={theme.accent} minimizeBehavior="never" hidden={!ready}>
      <NativeTabs.Trigger name="(bots)">
        <NativeTabs.Trigger.Icon {...(ANDROID ? { src: require('../../assets/tabs/bots.png') } : { sf: { default: 'bubble.left.and.bubble.right', selected: 'bubble.left.and.bubble.right.fill' } })} />
        <NativeTabs.Trigger.Label>{t('Bots')}</NativeTabs.Trigger.Label>
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="today">
        <NativeTabs.Trigger.Icon {...(ANDROID ? { src: require('../../assets/tabs/today.png') } : { sf: { default: 'sun.max', selected: 'sun.max.fill' } })} />
        <NativeTabs.Trigger.Label>{t('Today')}</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Badge hidden={!waiting}>{waiting ? String(waiting) : undefined}</NativeTabs.Trigger.Badge>
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="library" hidden={!available}>
        <NativeTabs.Trigger.Icon {...(ANDROID ? { src: require('../../assets/tabs/artifacts.png') } : { sf: { default: 'square.stack', selected: 'square.stack.fill' } })} />
        <NativeTabs.Trigger.Label>{t('Artifacts')}</NativeTabs.Trigger.Label>
      </NativeTabs.Trigger>
    </NativeTabs>
  )
}
