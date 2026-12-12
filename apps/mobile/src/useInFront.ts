import { useEffect, useState } from 'react'
import { AppState } from 'react-native'
import { useIsFocused } from 'expo-router'

/** Only count a message as read or start spoken playback while the owner is looking. */
export function useInFront(): boolean {
  const focused = useIsFocused()
  const [active, setActive] = useState(AppState.currentState === 'active')
  useEffect(() => {
    const watching = AppState.addEventListener('change', (now) => setActive(now === 'active'))
    return () => watching.remove()
  }, [])
  return focused && active
}
