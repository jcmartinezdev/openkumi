// The notes of a GitHub release, made from that release's article on the website
// (content/changelog/<version with dashes>/index.md), so the two are written once:
//   npm run release-notes -w @openkumi/marketing -- 0.0.17 > notes.md
// The release itself runs this (.github/workflows/release.yml), and stops when the version
// being released has no article yet. How an article is written: docs/release-notes.md.
import fs from 'node:fs'
import path from 'node:path'
import { parse } from 'yaml'
import { newestFirst, releaseNotes, releaseSlug } from '../src/lib/release-text.ts'

const version = process.argv[2]
if (!/^\d+\.\d+\.\d+$/.test(version ?? '')) {
  console.error('Which release? Give its version: npm run release-notes -w @openkumi/marketing -- 0.0.17')
  process.exit(2)
}
const changelog = path.resolve(import.meta.dirname, '../content/changelog')
const file = path.join(changelog, releaseSlug(version), 'index.md')
if (!fs.existsSync(file)) {
  console.error(`Release ${version} has no article: ${path.relative(process.cwd(), file)} does not exist. It is written with the release (docs/release-notes.md).`)
  process.exit(1)
}
const [, top, body] = /^---\n([\s\S]*?)\n---\n([\s\S]*)$/.exec(fs.readFileSync(file, 'utf8')) ?? []
if (top === undefined) {
  console.error(`${file} does not start with its fields between two lines of "---".`)
  process.exit(1)
}
const meta = parse(top)
if (meta.version !== version) {
  console.error(`${file} says it is version ${meta.version}, not ${version}.`)
  process.exit(1)
}
// The release before this one, for the link to everything that changed.
const versions = fs
  .readdirSync(changelog, { withFileTypes: true })
  .filter((entry) => entry.isDirectory() && /^\d+-\d+-\d+$/.test(entry.name))
  .map((entry) => entry.name.replaceAll('-', '.'))
  .sort(newestFirst)
const before = versions[versions.indexOf(version) + 1]
process.stdout.write(releaseNotes({ ...meta, publishedAt: new Date(meta.publishedAt) }, body, before))
