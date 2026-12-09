// The website in French, one file for each page or part, by the English of each text. The words
// it keeps to are the apps' (docs/translating.md): plain French, said to "vous".
import { fr as home } from './home'
import { fr as integrations } from './integrations'
import { fr as layout } from './layout'
import { fr as notFound } from './not-found'
import { fr as openSource } from './open-source'
import { fr as yourData } from './your-data'

export const fr: Record<string, string> = { ...layout, ...home, ...integrations, ...yourData, ...openSource, ...notFound }
