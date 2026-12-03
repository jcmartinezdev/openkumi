import fs from 'node:fs'
import { createRequire } from 'node:module'
import path from 'node:path'
import { type Plugin, defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

const port = Number(process.env.OPENKUMI_DEV_PORT ?? 5173)

/**
 * What pdf.js reads besides a PDF while drawing it (see PdfPages.tsx): character maps for Asian
 * text, the standard fonts a PDF may name without carrying, the decoders for scanned pages and a
 * colour profile. Served under /pdfjs/ while developing and put there in the built interface.
 * PDF scripts never run, so their engine (QuickJS) is left out.
 */
function pdfFiles(): Plugin {
  const root = path.dirname(createRequire(import.meta.url).resolve('pdfjs-dist/package.json'))
  const FOLDERS = ['cmaps', 'standard_fonts', 'wasm', 'iccs']
  const wanted = (folder: string, name: string) => FOLDERS.includes(folder) && !name.startsWith('quickjs') && fs.existsSync(path.join(root, folder, name))
  return {
    name: 'openkumi-pdf-files',
    configureServer(server) {
      server.middlewares.use('/pdfjs', (req, res, next) => {
        const [folder, name, ...rest] = decodeURIComponent((req.url ?? '').split('?')[0]).split('/').filter(Boolean)
        if (rest.length || !folder || !name || name.includes('..') || !wanted(folder, name)) return next()
        res.setHeader('Content-Type', name.endsWith('.wasm') ? 'application/wasm' : name.endsWith('.js') ? 'text/javascript' : 'application/octet-stream')
        res.end(fs.readFileSync(path.join(root, folder, name)))
      })
    },
    generateBundle() {
      for (const folder of FOLDERS) {
        for (const name of fs.readdirSync(path.join(root, folder))) {
          if (wanted(folder, name)) this.emitFile({ type: 'asset', fileName: `pdfjs/${folder}/${name}`, source: fs.readFileSync(path.join(root, folder, name)) })
        }
      }
    },
  }
}

// The interface is built into the desktop app, which hands these files to its own window. While
// developing, the app passes its window's requests on to this server instead, so changes show at once.
export default defineConfig({
  plugins: [react(), pdfFiles()],
  build: { outDir: 'dist', emptyOutDir: true, target: 'esnext' },
  worker: { format: 'es' },
  server: {
    host: '127.0.0.1',
    port,
    strictPort: true,
    // The window's own address is not one a socket can be opened to, so live updates connect here directly.
    hmr: { protocol: 'ws', host: '127.0.0.1', clientPort: port },
  },
})
