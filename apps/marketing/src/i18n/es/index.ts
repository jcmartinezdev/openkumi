// The website in Spanish, one file for each page or part, by the English of each text. The words
// it keeps to are the apps' (docs/translating.md): neutral Spanish, said to "tú".
import { es as home } from './home'
import { es as integrations } from './integrations'
import { es as layout } from './layout'
import { es as notFound } from './not-found'
import { es as openSource } from './open-source'
import { es as yourData } from './your-data'

export const es: Record<string, string> = { ...layout, ...home, ...integrations, ...yourData, ...openSource, ...notFound }
