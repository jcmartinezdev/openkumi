import { useEffect, useState } from 'react'

/** Only count a message as read or start spoken playback while the owner is looking. */
export function useInFront(): boolean {
  const now = () => document.visibilityState === 'visible' && document.hasFocus()
  const [inFront, setInFront] = useState(now)
  useEffect(() => {
    const look = () => setInFront(now())
    addEventListener('focus', look)
    addEventListener('blur', look)
    document.addEventListener('visibilitychange', look)
    return () => {
      removeEventListener('focus', look)
      removeEventListener('blur', look)
      document.removeEventListener('visibilitychange', look)
    }
  }, [])
  return inFront
}
