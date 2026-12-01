// Puts the server together as it is shipped: its sources as they are in apps/server (they are
// not bundled; Node runs the TypeScript as it is), its superpowers and master prompt, and the
// packages it needs to run. Those are copied from this repository's node_modules, so what is
// shipped is what was tested. Nothing in it is compiled for a particular computer, so the same
// folder goes into the desktop app (apps/desktop/scripts/dist.mjs) and into every server archive
// (archive.mjs).
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'

export const ROOT = path.resolve(import.meta.dirname, '..', '..', '..')
const modules = path.join(ROOT, 'node_modules')

/** Copies the server's own files into `dir`. */
export function stageServer(dir) {
  for (const part of ['src', 'superpowers', 'master-prompt.md', 'package.json']) fs.cpSync(path.join(ROOT, 'apps', 'server', part), path.join(dir, part), { recursive: true })
  fs.cpSync(path.join(ROOT, 'LICENSE'), path.join(dir, 'LICENSE'))
  stageGoogleClient(dir)
}

/**
 * OpenKumi's client at Google, which signing in with Google needs (apps/server/src/google/account.ts),
 * goes in beside the server. It is not in the repository: a release is given it by the two values
 * named below, and a build made by hand takes the file from apps/server when it is there. Without
 * it the build still works, and says of Gmail and Google Calendar that it cannot sign in.
 */
function stageGoogleClient(dir) {
  const { OPENKUMI_GOOGLE_CLIENT_ID: id, OPENKUMI_GOOGLE_CLIENT_SECRET: secret } = process.env
  const own = path.join(ROOT, 'apps', 'server', 'google-client.json')
  if (id && secret) fs.writeFileSync(path.join(dir, 'google-client.json'), JSON.stringify({ client_id: id, client_secret: secret }) + '\n')
  else if (fs.existsSync(own)) fs.cpSync(own, path.join(dir, 'google-client.json'))
  else console.warn('No Google client given (OPENKUMI_GOOGLE_CLIENT_ID and OPENKUMI_GOOGLE_CLIENT_SECRET): this build cannot sign in with Google.')
}

/** Copies the packages the server needs to run into `dir`, which becomes its node_modules. */
export function stagePackages(dir) {
  const npm = process.platform === 'win32' ? 'npm.cmd' : 'npm'
  const needed = execFileSync(npm, ['ls', '--omit=dev', '--all', '--parseable', '-w', '@openkumi/server'], { cwd: ROOT, encoding: 'utf8', shell: process.platform === 'win32' })
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line.startsWith(modules + path.sep) && !line.startsWith(path.join(modules, '@openkumi') + path.sep))
  if (!needed.length) throw new Error('The server’s packages were not found. Run "npm install" first.')
  for (const from of new Set(needed)) fs.cpSync(from, path.join(dir, path.relative(modules, from)), { recursive: true })
}
