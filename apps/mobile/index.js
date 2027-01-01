// Where the app starts. The app itself is its screens (app/, which expo-router finds); before
// them comes what the app does when a car is its only screen (src/car.ts), which has to be there
// whether or not the phone's window ever opens. First of all, the language it is in, so that
// everything after it is in that language. The app's widgets (src/widgets.ts) and its share sheet
// (src/share.ts) are told of what changes from the start, too.
import './src/language'
import './src/car'
import './src/widgets'
import './src/share'
import 'expo-router/entry'
