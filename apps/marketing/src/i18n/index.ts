// The website in more than one language. Text is written in English where it is shown and looked up
// as it is, as in the apps (docs/translating.md): `t('Download')` is "Descargar" on a Spanish page
// and "Herunterladen" on a German one. Each language's words are in a folder of their own (es/,
// de/, fr/, pt/), one file for each page or part.
//
// A page that is in every language is one file under pages/[...lang]/, made once for each: the
// English at its address (/your-data), the others under their language's (/es/your-data,
// /fr/your-data). The rest of the site (the changelog, the guides, the comparisons, the privacy
// policy and the imprint) is in English only, and a link to it goes to the English from any page.
import { LANGUAGES, translator, type Language } from '@openkumi/shared/i18n'
import { de } from './de'
import { es } from './es'
import { fr } from './fr'
import { pt } from './pt'

export type { Language }
export { LANGUAGES }

const WORDS: Record<Language, Record<string, string>> = { en: {}, es, de, fr, pt }

/** The tile each language has in the menus, in one of the site's colours. */
export const TILE: Record<Language, string> = { en: 'var(--sky)', es: 'var(--tang)', de: 'var(--mint)', fr: 'var(--berry)', pt: 'var(--lemon)' }

/** The pages that are in every language, by their English address. */
const IN_EVERY_LANGUAGE = [/^\/$/, /^\/integrations(\/[^/]+)?$/, /^\/your-data$/, /^\/open-source$/]
export const inEveryLanguage = (path: string) => IN_EVERY_LANGUAGE.some((page) => page.test(path))

/** For `getStaticPaths` of a page under pages/[...lang]/: one page for each language, the English one with no language in its address. */
export const everyLanguage = () => LANGUAGES.map(({ id }) => ({ params: { lang: id === 'en' ? undefined : id }, props: { lang: id } }))

/** A page's address in English, from its address in any language: /es/your-data → /your-data. */
export function english(pathname: string): string {
  const [, first, ...rest] = pathname.split('/')
  if (!LANGUAGES.some(({ id }) => id !== 'en' && id === first)) return pathname.replace(/(.)\/$/, '$1')
  return `/${rest.join('/')}`.replace(/(.)\/$/, '$1')
}

/**
 * Where a link goes on a page in `lang`: to the same page in that language when it is in every
 * language (/your-data → /es/your-data, /#faq → /es#faq), else as it is.
 */
export function localized(lang: Language, href: string): string {
  if (lang === 'en' || !href.startsWith('/') || href.startsWith('//')) return href
  const [, path, rest] = /^([^?#]*)(.*)$/.exec(href)!
  if (!inEveryLanguage(path)) return href
  return `/${lang}${path === '/' ? '' : path}${rest}`
}

/** What a page in `lang` writes with: its words, and where its links go. */
export function words(lang: Language) {
  const { t, tx, rich } = translator(lang, WORDS[lang])
  const days = new Intl.DateTimeFormat(lang === 'en' ? 'en-GB' : lang, { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })
  // `rich` without a context (`tx`'s `which`): the check finds a text by its first argument alone.
  return { lang, t, tx, rich: <T>(text: string, values: Record<string, unknown>) => rich<T>(text, values), link: (href: string) => localized(lang, href), date: (day: Date) => days.format(day) }
}

/** Words kept in a variable to be put through `t` where they are shown: marked so they are found to be translated. */
export const msg = <T extends string>(text: T): T => text
