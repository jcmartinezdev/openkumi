// The language the person reads OpenKumi in, as their apps say it: kept with their settings, told
// to their bots, and the one a bot's instructions start in.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { after, test } from 'node:test'

// The server's modules keep their data in OPENKUMI_HOME, so it is set before they are loaded.
process.env.OPENKUMI_HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'openkumi-language-'))
const { settings, theirLanguage, updateSettings } = await import('../src/settings.ts')
const { scaffold, starterInLanguage } = await import('../src/workspace.ts')
const { workspaceDir } = await import('../src/config.ts')
after(() => fs.rmSync(process.env.OPENKUMI_HOME, { recursive: true, force: true }))

const agents = (id) => fs.readFileSync(path.join(workspaceDir(id), 'AGENTS.md'), 'utf8')

test('the language is unsaid until an app says it, and only a language the apps are in is kept', () => {
  assert.equal(settings().language, '')
  assert.equal(theirLanguage(), '')
  updateSettings({ language: 'fr' })
  assert.equal(settings().language, '', 'not one the apps are in')
  updateSettings({ language: 'es' })
  assert.equal(settings().language, 'es')
  assert.equal(theirLanguage(), 'Spanish', 'bots are told it by its English name')
  updateSettings({ language: '' })
  assert.equal(theirLanguage(), '')
})

test('a bot starts its instructions in the language its owner reads, and ones OpenKumi wrote before follow it once it is said', async () => {
  // Made before any app said which language: in English, as Kumi is on a first start.
  await scaffold('kumi', 'Kumi', 'A capable general-purpose assistant. Concise, and researches before answering when facts matter.')
  await scaffold('chef', 'Chef', '')
  await scaffold('mine', 'Mine', 'Plans my meals.')
  await scaffold('touched', 'Touched', '')
  fs.appendFileSync(path.join(workspaceDir('touched'), 'AGENTS.md'), '- Use metric.\n')
  // Renamed since: its file still has the name it was made with, and is still as OpenKumi wrote it.
  await scaffold('renamed', 'Cook', '')
  const touched = agents('touched')
  assert.match(agents('chef'), /^# Chef\n\nA general-purpose assistant: direct, concise, and careful with facts\.\n\n## How I work\n/)

  updateSettings({ language: 'es' })
  for (const id of ['kumi', 'chef', 'mine', 'touched', 'renamed']) await starterInLanguage(id)
  // What OpenKumi wrote goes over whole, Kumi's purpose too.
  assert.match(agents('kumi'), /^# Kumi\n\nUn asistente capaz para todo\. Conciso, y que investiga antes de responder cuando importan los datos\.\n\n## Cómo trabajo\n[\s\S]*## Sobre mi usuario\n/)
  assert.match(agents('chef'), /^# Chef\n\nUn asistente para todo: directo, conciso y cuidadoso con los datos\.\n\n## Cómo trabajo\n/)
  // What its owner said it is for stays in their words.
  assert.match(agents('mine'), /^# Mine\n\nPlans my meals\.\n\n## Cómo trabajo\n/)
  assert.match(agents('renamed'), /^# Cook\n\nUn asistente para todo: directo, conciso y cuidadoso con los datos\.\n\n## Cómo trabajo\n/)
  // One that was changed is theirs.
  assert.equal(agents('touched'), touched)

  // A bot made from now on starts in it.
  await scaffold('travel', 'Travel', '')
  assert.match(agents('travel'), /^# Travel\n\nUn asistente para todo: directo, conciso y cuidadoso con los datos\.\n\n## Cómo trabajo\n/)
  // Kumi made while the language is said starts in it, its purpose too.
  await scaffold('kumi2', 'Kumi', 'A capable general-purpose assistant. Concise, and researches before answering when facts matter.')
  assert.match(agents('kumi2'), /^# Kumi\n\nUn asistente capaz para todo\./)
  // And back: the starters follow a change again, OpenKumi's purposes with them.
  updateSettings({ language: 'en' })
  await starterInLanguage('chef')
  await starterInLanguage('kumi')
  assert.match(agents('chef'), /^# Chef\n\nA general-purpose assistant: direct, concise, and careful with facts\.\n\n## How I work\n/)
  assert.match(agents('kumi'), /^# Kumi\n\nA capable general-purpose assistant\. Concise, and researches before answering when facts matter\.\n\n## How I work\n/)
})

test('every superpower in Spanish has a line for each line of what it can do', () => {
  const dir = path.resolve(import.meta.dirname, '../superpowers')
  const off = []
  for (const id of fs.readdirSync(dir)) {
    const file = path.join(dir, id, 'superpower.json')
    if (!fs.existsSync(file)) continue
    const power = JSON.parse(fs.readFileSync(file, 'utf8'))
    for (const [language, said] of Object.entries(power.translations ?? {})) {
      // One line short or long, the catalog shows the English lines rather than the wrong ones.
      if (typeof said.tagline !== 'string' || !said.tagline.trim() || said.can?.length !== power.can.length) off.push(`${id} (${language})`)
    }
  }
  assert.deepEqual(off, [])
})
