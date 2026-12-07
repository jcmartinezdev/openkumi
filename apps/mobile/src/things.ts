// What a bot keeps an eye on, as the phone shows it in more than one place: the glyph of a thing,
// and stopping it after asking.
import { Alert } from 'react-native'
import type { Bot, ProactiveThing } from '@openkumi/shared'
import { stopFollowing } from '@openkumi/client/proactive'
import { t } from '@openkumi/client/i18n'

/** A calendar for something with a date, a clock for something looked at again later, an eye for the rest. */
export const thingIcon = (thing: ProactiveThing) => (thing.due ? 'calendar' : thing.lookAt ? 'clock' : 'eye') as 'calendar' | 'clock' | 'eye'

/** Stops following something, after asking. */
export const askToStop = (bot: Pick<Bot, 'id' | 'name'>, thing: ProactiveThing) =>
  Alert.alert(t('Stop following “{title}”?', { title: thing.title }), t('{name} will not raise it again.', { name: bot.name }), [
    { text: t('Cancel'), style: 'cancel' },
    { text: t('Stop following'), style: 'destructive', onPress: () => void stopFollowing(bot.id, thing.id).catch((e) => Alert.alert(t('Not stopped'), (e as Error).message)) },
  ])
