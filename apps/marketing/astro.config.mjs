import { defineConfig } from 'astro/config'
import { satteri } from '@astrojs/markdown-satteri'
import { boxes } from './src/markdown/boxes.ts'

export default defineConfig({
  site: 'https://openkumi.ai',
  trailingSlash: 'never',
  // A page is a file of its own (about.astro: about.html), and one in a folder of its own
  // (privacy/index.astro) becomes that folder's index.html, which Vercel serves at /privacy.
  build: { format: 'preserve' },
  server: { port: Number(process.env.PORT ?? 4321) },
  // The articles under content/ have boxes and figures of their own (src/markdown/boxes.ts).
  markdown: { processor: satteri({ features: { directive: true }, mdastPlugins: [boxes] }) },
})
