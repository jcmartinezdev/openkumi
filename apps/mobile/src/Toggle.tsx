// A switch. The iPhone's is the system's own. Android would draw the knob in its accent colour, and
// what is off so dark in a dark app that it cannot be seen, so those two are given there.
import { Switch, type SwitchProps } from 'react-native'
import { ANDROID } from './platform'
import { useTheme } from './theme'

/** `on` is the colour it has when it is on, when not the iPhone's green. */
export function Toggle({ on, ...rest }: Omit<SwitchProps, 'trackColor' | 'thumbColor'> & { on?: string }) {
  const theme = useTheme()
  if (ANDROID) return <Switch {...rest} trackColor={{ true: on ?? theme.switch, false: `${theme.faint}66` }} thumbColor="#ffffff" />
  return <Switch {...rest} trackColor={on ? { true: on } : undefined} />
}
