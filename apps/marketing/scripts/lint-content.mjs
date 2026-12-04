// Reads the articles under content/ for what the writing rules ask (content/WRITING.md) and a
// build cannot check: claims the site does not make, a number of superpowers, long dashes. It
// only warns, and never stops anything: a warning is fixed, or said in the pull request why not.
//   npm run lint:content -w @openkumi/marketing [-- content/changelog/0-0-17]
import fs from 'node:fs'
import path from 'node:path'

const here = path.resolve(import.meta.dirname, '..')
const RULES = [
  { find: /never leaves? (your|the|this) (computer|machine|mac|device)/gi, say: 'Things do leave the computer: to the AI provider, and to the apps a bot is set up with. Say what stays and what goes (pages/your-data).' },
  { find: /\b(nowhere else|no other (app|tool|assistant)|the only (app|tool|assistant))\b/gi, say: 'A claim about every other app cannot be checked. Say what OpenKumi does.' },
  { find: /\b(\d+|dozens of|hundreds of)\+? (superpowers|integrations)\b/gi, say: 'No number of superpowers: it grows with every release. Say "a lot of", or name them. (A release may say how many it adds.)', skip: /\bmore\b/i },
  { find: /—|\s–\s/g, say: 'No long dashes in running text. Use a comma, a colon or two sentences.' },
  { find: /\b(100% (private|secure|safe)|completely (private|secure)|fully (private|secure)|unhackable|military[- ]grade)\b/gi, say: 'An absolute claim about privacy or security. Say what is done, and where its limits are (docs: security/limits).' },
  { find: /\b(simply|just|easily|seamless(ly)?|effortless(ly)?|powerful|robust|revolutionary|game[- ]chang\w+|cutting[- ]edge|supercharge\w*|unlock\w*|leverage\w*|delve\w*)\b/gi, say: 'A word that sells instead of telling. Say what happens.', skip: /\bjust (ask|say|tell)\b/i },
]

const given = process.argv.slice(2)
const files = []
;(function walk(folder) {
  for (const entry of fs.readdirSync(folder, { withFileTypes: true })) {
    const file = path.join(folder, entry.name)
    if (entry.isDirectory()) walk(file)
    else if (entry.name === 'index.md') files.push(file)
  }
})(path.join(here, 'content'))
const wanted = files.filter((file) => !given.length || given.some((part) => file.includes(path.resolve(part)) || file.includes(part)))

let warnings = 0
for (const file of wanted) {
  const lines = fs.readFileSync(file, 'utf8').split('\n')
  lines.forEach((line, index) => {
    // The addresses of pictures and pages are not writing.
    const text = line.replace(/\]\([^)]*\)/g, ']').replace(/^(cover|docs|site): .*/, '')
    for (const rule of RULES) {
      for (const match of text.matchAll(rule.find)) {
        const around = text.slice(Math.max(0, match.index - 12), match.index + match[0].length + 12)
        if (rule.skip?.test(around)) continue
        warnings++
        console.log(`${path.relative(here, file)}:${index + 1}  "${match[0]}"\n    ${rule.say}`)
      }
    }
  })
}
console.log(warnings ? `\n${warnings} warning${warnings === 1 ? '' : 's'} in ${wanted.length} article${wanted.length === 1 ? '' : 's'}.` : `Nothing to say about ${wanted.length} article${wanted.length === 1 ? '' : 's'}.`)
