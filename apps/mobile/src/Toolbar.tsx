// What is in the bar at the top of a screen: buttons, a menu, a title of ours. On the iPhone it is
// the phone's own bar (Expo Router's); on Android it is drawn by src/Toolbar.android.tsx, which
// takes the same parts written the same way.
import { Stack } from 'expo-router'

export const Toolbar = Stack.Toolbar
