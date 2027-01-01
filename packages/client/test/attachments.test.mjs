// A photo taken in a chat on Android, cut to what the camera showed of it (src/attachments.ts).
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { after, before, test } from 'node:test'
import { build } from 'esbuild'

const out = fs.mkdtempSync(path.join(os.tmpdir(), 'openkumi-client-attachments-'))
/** What the files it is bundled with take from the store. Nothing of it is used here. */
const NAMES = ['ApiError', 'api', 'currentLink', 'onEnvironmentChange', 'onState', 'passing', 'request', 'saveSettings', 'stateNow', 'useStore']
const noStore = {
  name: 'no-store',
  setup(bundling) {
    bundling.onResolve({ filter: /^\.\/store$/ }, () => ({ path: 'store', namespace: 'left-out' }))
    bundling.onLoad({ filter: /.*/, namespace: 'left-out' }, () => ({ contents: `const none = () => {}\nexport { ${NAMES.map((name) => `none as ${name}`).join(', ')} }`, loader: 'js' }))
  },
}
let cropTo
before(async () => {
  const bundle = path.join(out, 'attachments.mjs')
  await build({ stdin: { contents: `export { cropTo } from '../src/attachments'`, resolveDir: import.meta.dirname, loader: 'ts' }, bundle: true, platform: 'node', format: 'esm', outfile: bundle, logLevel: 'error', plugins: [noStore] })
  ;({ cropTo } = await import(bundle))
})
after(() => fs.rmSync(out, { recursive: true, force: true }))

test('a photo is cut to the middle that was seen of it', () => {
  // An upright photo behind a place about as wide as it is high: its top and foot were not seen.
  assert.deepEqual(cropTo({ width: 3000, height: 4000 }, { width: 400, height: 440 }), { originX: 0, originY: 350, width: 3000, height: 3300 })
  // A wide one: its sides were not.
  assert.deepEqual(cropTo({ width: 4000, height: 3000 }, { width: 400, height: 400 }), { originX: 500, originY: 0, width: 3000, height: 3000 })
  // Seen whole, or near enough that cutting it would only cost time.
  assert.equal(cropTo({ width: 3000, height: 4000 }, { width: 300, height: 400 }), null)
  assert.equal(cropTo({ width: 3000, height: 4000 }, { width: 300, height: 396 }), null)
  // Never past its edge.
  for (let w = 300; w < 420; w++) {
    const cut = cropTo({ width: 3072, height: 4080 }, { width: w, height: 401 })
    if (cut) assert.ok(cut.originX >= 0 && cut.originY >= 0 && cut.originX + cut.width <= 3072 && cut.originY + cut.height <= 4080, String(w))
  }
})
