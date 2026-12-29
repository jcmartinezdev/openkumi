// A page that comes up over a screen: the iPhone's own sheet, a little lower than the screen under
// it. Android has no such sheets: there it fills the screen, so it starts below the clock itself.
import type { ReactNode } from 'react'
import { KeyboardAvoidingView, Modal } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { ANDROID } from './platform'

/** `background` is the colour of what is at its top, which runs up behind the clock on Android. */
export function PageModal({ visible = true, background, close, onDismiss, children }: { visible?: boolean; background: string; close: () => void; onDismiss?: () => void; children: ReactNode }) {
  const insets = useSafeAreaInsets()
  return (
    <Modal visible={visible} animationType="slide" presentationStyle="pageSheet" onRequestClose={close} onDismiss={onDismiss}>
      {/* It is a window of its own, which the room made for the keyboard in app/_layout.tsx does not reach. */}
      {ANDROID ? <KeyboardAvoidingView behavior="padding" style={{ flex: 1, paddingTop: insets.top, backgroundColor: background }}>{children}</KeyboardAvoidingView> : children}
    </Modal>
  )
}
