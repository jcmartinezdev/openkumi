import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { after } from 'node:test'

// A private copy can read a scenario beside the executable. Windows needs
// a Node launcher even when the test uses the default scenario.
export function opencodeBin(dir, name = 'fake-opencode') {
  const source = path.join(import.meta.dirname, 'fake-opencode.mjs')
  if (!dir) {
    if (process.platform !== 'win32') return source
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'opencode-bin-'))
    after(() => fs.rmSync(dir, { recursive: true, force: true }))
  }
  const script = path.join(dir, `${name}.mjs`)
  fs.copyFileSync(source, script)
  if (process.platform === 'win32') {
    const launcher = path.join(dir, `${name}.cmd`)
    fs.writeFileSync(launcher, `@"${process.execPath}" "${script}" %*\r\n`)
    return launcher
  }
  fs.chmodSync(script, 0o755)
  return script
}
