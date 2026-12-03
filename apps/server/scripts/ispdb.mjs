// Makes src/mail/ispdb.json from Mozilla's database of mail providers (ISPDB), which OpenKumi ships
// a copy of so that finding a mailbox's servers asks nobody. Run it with a checkout of
// https://github.com/thunderbird/autoconfig:
//   node apps/server/scripts/ispdb.mjs <path to the checkout>
// The database is under the Mozilla Public License 2.0; the copy says so and where it came from.
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseAutoconfig } from '../src/mail/autoconfig.ts'

const repo = process.argv[2]
if (!repo || !fs.existsSync(path.join(repo, 'ispdb'))) {
  console.error('Give the path to a checkout of https://github.com/thunderbird/autoconfig')
  process.exit(1)
}
const [commit, date] = execFileSync('git', ['-C', repo, 'log', '-1', '--format=%H %cs'], { encoding: 'utf8' }).trim().split(' ')
const providers = []
const domains = {}
for (const file of fs.readdirSync(path.join(repo, 'ispdb')).filter((f) => f.endsWith('.xml')).sort()) {
  const config = parseAutoconfig(fs.readFileSync(path.join(repo, 'ispdb', file), 'utf8'), '%emaildomain%')
  if (!config) continue
  const at = providers.length
  providers.push({
    name: config.name || file.replace(/\.xml$/, ''),
    imap: [config.imap.host, config.imap.port, config.imap.secure],
    smtp: [config.smtp.host, config.smtp.port, config.smtp.secure],
    ...(config.localUser ? { localUser: true } : {}),
    ...(config.noPassword ? { noPassword: true } : {}),
  })
  for (const domain of config.domains) domains[domain] ??= at
}
const out = {
  about: 'Mail providers and their servers, taken from Mozilla’s ISPDB. Made by apps/server/scripts/ispdb.mjs: do not edit by hand.',
  source: 'https://github.com/thunderbird/autoconfig',
  commit,
  date,
  licence: 'Mozilla Public License 2.0, https://www.mozilla.org/MPL/2.0/',
  providers,
  domains,
}
const target = path.join(path.dirname(fileURLToPath(import.meta.url)), '../src/mail/ispdb.json')
fs.writeFileSync(target, JSON.stringify(out) + '\n')
console.log(`${providers.length} providers, ${Object.keys(domains).length} domains → ${path.relative(process.cwd(), target)}`)
