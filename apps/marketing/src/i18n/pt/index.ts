// The website in Brazilian Portuguese, one file for each page or part, by the English of each
// text. The words it keeps to are the apps' (docs/translating.md): plain Portuguese, said to "você".
import { pt as home } from './home'
import { pt as integrations } from './integrations'
import { pt as layout } from './layout'
import { pt as notFound } from './not-found'
import { pt as openSource } from './open-source'
import { pt as yourData } from './your-data'

export const pt: Record<string, string> = { ...layout, ...home, ...integrations, ...yourData, ...openSource, ...notFound }
