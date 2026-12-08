// The website in German, one file for each page or part, by the English of each text. The words
// it keeps to are the apps' (docs/translating.md): plain German, said to "du".
import { de as home } from './home'
import { de as integrations } from './integrations'
import { de as layout } from './layout'
import { de as notFound } from './not-found'
import { de as openSource } from './open-source'
import { de as yourData } from './your-data'

export const de: Record<string, string> = { ...layout, ...home, ...integrations, ...yourData, ...openSource, ...notFound }
