// Whether what is in the message box can go: what a message waits for, and how the send button says so.
import { t } from '@openkumi/client/i18n'

/** What a message waits for before it can be sent. What was written stays in the box meanwhile. */
export type Wait = 'connection' | 'model' | 'files'

/** What a message waits for now, the first of them when there are several, or null when it can go. */
export const waitsFor = ({ connected, noModel, uploading }: { connected: boolean; noModel: boolean; uploading: boolean }): Wait | null =>
  !connected ? 'connection' : noModel ? 'model' : uploading ? 'files' : null

/** What the send button is called, for VoiceOver. */
export const sendLabel = (wait: Wait | null): string =>
  wait === 'connection' ? t('Send, once the connection is back')
  : wait === 'model' ? t('Send, once a model is connected')
  : wait === 'files' ? t('Send, once the files are added')
  : t('Send')
