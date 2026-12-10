// The order the bots are listed in, on the phone's first screen and in the computer's sidebar:
// the computer's Settings › General › Order of the bots. Kept on the server, so every device
// lists them the same way.
import { Alert } from 'react-native'
import * as Haptics from 'expo-haptics'
import type { BotSort } from '@openkumi/shared'
import { BOT_SORTS, useBotOrder } from '@openkumi/client/bots'
import { t } from '@openkumi/client/i18n'
import { useSession } from '../../src/session'
import { Row, Section, SettingsPage } from '../../src/SettingsUi'

/** What each order does, said under its name. */
const SORT_HINTS: Record<BotSort, string> = {
  created: t('The oldest bot first'),
  recent: t('The one you last talked with first'),
  manual: t('Hold a bot, then drag it into place'),
}

export default function BotOrderSettings() {
  const { server } = useSession()
  const { sort, choose } = useBotOrder()
  const pick = (value: BotSort) => {
    if (value === sort) return
    void Haptics.selectionAsync()
    void choose(value).catch((e) => Alert.alert(t('Not saved'), (e as Error).message))
  }
  return (
    <SettingsPage title={t('Order of the bots')} subtitle={server?.name}>
      <Section footer={t('How this phone lists your bots, and the sidebar on your computer with it. In your own order, hold a bot in the list, then drag it to where you want it.')}>
        {BOT_SORTS.map(([value, label]) => <Row key={value} label={label} detail={SORT_HINTS[value]} checked={sort === value} onPress={() => pick(value)} />)}
      </Section>
    </SettingsPage>
  )
}
