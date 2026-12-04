// What a bot keeps an eye on, as the phone shows it in more than one place: the glyph of a thing,
// and stopping it after asking.
import { Alert } from 'react-native'
import type { Bot, ProactiveThing } from '@openkumi/shared'
import { stopFollowing } from '@openkumi/client/proactive'

/** A calendar for something with a date, a clock for something looked at again later, an eye for the rest. */
export const thingIcon = (thing: ProactiveThing) => (thing.due ? 'calendar' : thing.lookAt ? 'clock' : 'eye') as 'calendar' | 'clock' | 'eye'

/** Stops following something, after asking; `then` once it is stopped. */
export const askToStop = (bot: Pick<Bot, 'id' | 'name'>, thing: ProactiveThing, then?: () => void) =>
  Alert.alert(`Stop following “${thing.title}”?`, `${bot.name} will not raise it again.`, [
    { text: 'Cancel', style: 'cancel' },
    { text: 'Stop following', style: 'destructive', onPress: () => void stopFollowing(bot.id, thing.id).then(then, (e) => Alert.alert('Not stopped', (e as Error).message)) },
  ])
