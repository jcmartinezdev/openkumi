// The apps' words in the language in use (the engine is @openkumi/shared/i18n), with a way to draw
// a text whose parts are drawn differently: `richText('Open <b>Settings</b>', { b: (s) => <b>{s}</b> })`.
import { Fragment, type ReactNode, createElement } from 'react'
import { rich } from '@openkumi/shared/i18n'

export { LANGUAGES, type Language, isLanguage, language, locale, msg, pickLanguage, t, tx } from '@openkumi/shared/i18n'

type Drawn = ReactNode | ((inside: ReactNode) => ReactNode)

/**
 * A text in the language in use, drawn: a value may be something drawn (a link, a name in bold),
 * and a tag's function draws what is inside it. `which` is as `tx`'s.
 */
export function richText(text: string, values: Record<string, Drawn>, which?: string): ReactNode {
  // Each tag's function is given what is inside it as one thing to draw, and the parts are handed
  // to React one by one, so none of them needs a key.
  const given = Object.fromEntries(
    Object.entries(values).map(([name, value]) => [name, typeof value === 'function' ? (inside: ReactNode[]) => value(createElement(Fragment, null, ...inside)) : value]),
  )
  return createElement(Fragment, null, ...rich<ReactNode>(text, given, which))
}
