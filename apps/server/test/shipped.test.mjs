// The server ships as its sources, with the packages it needs from npm beside them
// (scripts/stage.mjs), but not OpenKumi's own packages (packages/shared and the like): Node does not
// run TypeScript from inside node_modules. So the server may take only types from them, which Node
// leaves out; a value from one would stop the installed server from starting, while every test run
// from this repository still passed.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { test } from 'node:test'

test('the server takes only types from OpenKumi’s own packages, which are not shipped with it', () => {
  const src = path.resolve(import.meta.dirname, '..', 'src')
  const found = []
  for (const file of fs.readdirSync(src, { recursive: true }).filter((f) => f.endsWith('.ts'))) {
    const text = fs.readFileSync(path.join(src, file), 'utf8')
    for (const m of text.matchAll(/\b(import|export)\s+(?!type\s)(?:[^'";]*?\sfrom\s+)?['"](@openkumi\/[^'"]+)['"]|\bimport\(\s*['"](@openkumi\/[^'"]+)['"]/g)) found.push(`${file}: ${m[2] ?? m[3]}`)
  }
  assert.deepEqual(found, [])
})
