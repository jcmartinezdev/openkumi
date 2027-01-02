// Who a channel's draft names (src/tags.ts): where the @ menu opens, what becomes a tag, and what a change to the text does to the tags in it.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { after, before, test } from 'node:test'
import { build } from 'esbuild'
import { blocksOf, layoutOf } from '../src/composer.ts'

const out = fs.mkdtempSync(path.join(os.tmpdir(), 'openkumi-client-tags-'))
let tags
before(async () => {
  const bundle = path.join(out, 'tags.mjs')
  await build({ entryPoints: [path.join(import.meta.dirname, '../src/tags.ts')], bundle: true, platform: 'node', format: 'esm', outfile: bundle, logLevel: 'warning' })
  tags = await import(bundle)
})
after(() => fs.rmSync(out, { recursive: true, force: true }))

const bot = (label, owner = 'juan') => ({ mention: { kind: 'bot', owner, botId: label.toLowerCase().replaceAll(' ', '-') }, label, wakes: owner === 'juan', off: owner !== 'juan' })
const [chef, pro, travel, kumi, theirs] = [bot('Chef'), bot('Chef Pro'), bot('Travel'), bot('Kumi'), bot('Kumi', 'ana')]
const ana = { mention: { kind: 'person', person: 'ana' }, label: 'Ana', wakes: false, off: false }
const all = [chef, pro, travel, kumi, ana, theirs]
/** A draft drawn as text, its tags in brackets, and "|" where the cursor is. */
const drawn = ({ text, tags, caret }) => {
  const marks = [...tags.flatMap((t) => [[t.from, '['], [t.to, ']']]), ...(caret === undefined ? [] : [[caret, '|']])]
  return marks.sort((a, b) => b[0] - a[0] || '[|]'.indexOf(a[1]) - '[|]'.indexOf(b[1])).reduce((s, [at, mark]) => s.slice(0, at) + mark + s.slice(at), text)
}
const plain = (text) => ({ text, tags: [] })
/** "|" is where the cursor is, on an @ being written there. */
const pick = (text, who, tagsBefore = []) => {
  const at = text.indexOf('|')
  const draft = { text: text.replace('|', ''), tags: tagsBefore }
  return tags.tagged(draft, tags.typedAt(draft, at)?.from ?? at, at, who)
}

test('the @ menu opens wherever an @ is written, and not in a word, an address or code', () => {
  const typed = (text) => tags.typedAt(plain(text.replace('|', '')), text.indexOf('|'))?.typed ?? null
  assert.equal(typed('@che|'), 'che')
  assert.equal(typed('@tra| plan Friday'), 'tra', 'in front of what is written already')
  assert.equal(typed('ask @| about it'), '')
  assert.equal(typed('@Chef,@tra|'), 'tra', 'after a comma')
  assert.equal(typed('(@tra|'), 'tra')
  assert.equal(typed('@Chef P|'), 'Chef P', 'a name of two words')
  for (const text of ['me@home|', 'https://site.com/@chef|', '`@che|`', '```\n@che|\n```', 'no one|']) assert.equal(typed(text), null, text)
})

test('several are named in one draft, each put where its @ was', () => {
  const first = pick('@che|', chef)
  assert.equal(drawn(first), '[@Chef] |')
  const second = pick('@Chef and @tra| plan Friday', travel, first.tags)
  assert.equal(drawn(second), '[@Chef] and [@Travel] |plan Friday')
  assert.equal(drawn(pick('@an|@Chef go', ana, [{ from: 3, to: 8, named: chef }])), '[@Ana] |[@Chef] go')
  assert.equal(drawn(pick('@Chef,@tra|', travel, first.tags)), '[@Chef], [@Travel] |')
  assert.equal(drawn(pick('is (@che|)', chef)), 'is ([@Chef]|)')
  assert.equal(drawn(pick('@Ch|ef go', chef)), '[@Chef] |go', 'the cursor within a name')
  assert.equal(drawn(tags.untagged(second, chef.mention, second.caret)), 'and [@Travel] |plan Friday')
  assert.equal(drawn(tags.untagged(second, travel.mention, second.caret)), '[@Chef] and |plan Friday')
})

test('a whole name written by hand names someone; part of one, or one in code, does not', () => {
  const named = (text, kept = []) => drawn({ text, tags: tags.tagsOf({ text, tags: kept }, all) })
  assert.equal(named('@Chef and @travel plan Friday'), '[@Chef] and [@travel] plan Friday')
  assert.equal(named('ask @Chef'), 'ask [@Chef]', 'at the end')
  assert.equal(named('@Chef Pro, @Chef’s list. @Chef.'), '[@Chef Pro], [@Chef]’s list. [@Chef].')
  assert.equal(named('@Cheff @Chefs @chef/tools @chef.io a@Chef `@Chef`'), '@Cheff @Chefs @chef/tools @chef.io a@Chef `@Chef`')
  // Two of the same name: the reader's own, unless the other was picked.
  assert.equal(tags.tagsOf(plain('@Kumi hi'), all)[0].named, kumi)
  assert.equal(tags.tagsOf({ text: '@Kumi hi', tags: [{ from: 0, to: 5, named: theirs }] }, all)[0].named, theirs)
  assert.deepEqual(tags.toSend(plain(' @chef and @Travel, @Chef? '), all), { text: '@Chef and @Travel, @Chef?', mentions: [chef.mention, travel.mention] })
  // Where the names are in what is sent, to go on writing it from there.
  const sent = tags.asSent(plain(' @chef and @Travel, @Chef? '), all)
  assert.deepEqual(sent.tags.map((t) => sent.text.slice(t.from, t.to)), ['@Chef', '@Travel', '@Chef'])
})

test('a tag stays on its name as the text around it changes, and goes whole', () => {
  const draft = pick('ask @che|now', chef)
  assert.equal(drawn(draft), 'ask [@Chef] |now')
  const to = (text) => drawn(tags.edited(draft, text))
  assert.equal(to('please ask @Chef now'), 'please |ask [@Chef] now')
  assert.equal(to('ask @Chef now, ok'), 'ask [@Chef] now, ok|')
  assert.equal(to('ask @Che now'), 'ask | now', 'its last letter taken')
  assert.equal(to('ask @Cxhef now'), 'ask @Cx|hef now', 'written into')
  assert.equal(to(''), '|')
})

test('an @ begun by the button is after a space, and is gone again when nobody is picked', () => {
  assert.equal(drawn(tags.begun(plain('ask'), 3)), 'ask @|')
  assert.equal(drawn(tags.begun(plain('ask  about it'), 4)), 'ask @| about it')
  assert.equal(drawn(tags.begun(plain('```\ncode\n```'), 6)), '```\ncode\n```\n@|', 'not in the code')
  assert.equal(drawn(tags.unbegun(plain('ask @ about it'), 5)), 'ask | about it')
  assert.equal(drawn(tags.unbegun(plain('ask @ch about it'), 7)), 'ask @ch| about it')
})

test('a draft is led by the bot that is answered, in place of the one before it, and keeps what was written', () => {
  const lead = (draft, led, who) => {
    const next = tags.leadWith(draft, led, who)
    return [drawn(next.draft), next.led]
  }
  assert.deepEqual(lead(plain(''), '', kumi), ['[@Kumi] ', '@Kumi '])
  assert.deepEqual(lead(plain('two bags'), '', kumi), ['[@Kumi] two bags', '@Kumi '])
  assert.deepEqual(lead(plain('@Kumi two bags'), '@Kumi ', chef), ['[@Chef] two bags', '@Chef '])
  assert.deepEqual(lead(plain('@Kumi two bags'), '@Kumi ', null), ['two bags', ''])
  assert.deepEqual(lead(plain('ask @Kumi'), '', kumi), ['ask @Kumi', ''], 'named by the reader')
  assert.deepEqual(lead(plain('@Kumi two bags'), '', null), ['@Kumi two bags', ''], 'and then it is not taken out')
  assert.deepEqual(lead({ text: '@Kumi hi', tags: [{ from: 0, to: 5, named: theirs }] }, '', kumi), ['[@Kumi] [@Kumi] hi', '@Kumi '], 'someone else’s of the same name')
})

test('a message that was not sent is put back in front, with who it names', () => {
  const sent = pick('@che|', chef)
  assert.equal(drawn({ ...tags.putBack(sent, pick('@tra|', travel)), caret: undefined }), '[@Chef] \n\n[@Travel] ')
  assert.equal(tags.putBack(sent, tags.EMPTY), sent)
  // Only files went with it: nothing goes in front.
  assert.equal(drawn({ ...tags.putBack(tags.EMPTY, pick('@tra|', travel)), caret: undefined }), '[@Travel] ')
})

test('the composer holds a tag as one character, and gives the same text and tags back', () => {
  const text = 'ask @Chef to `run` @Travel\n```\n@Chef\n```\n@Ana'
  const kept = tags.tagsOf(plain(text), all)
  const blocks = blocksOf(text, kept)
  assert.deepEqual(blocks[0].runs.map((r) => r.text), ['ask ', '@Chef', ' to ', 'run', ' ', '@Travel'])
  const layout = layoutOf(blocks)
  assert.equal(layout.text, text)
  assert.deepEqual(layout.tags, kept)
  // Before the tag, after it, and on through the words.
  assert.deepEqual(layout.at[0].slice(3, 7), [3, 4, 9, 10])
})

test('on the phone, a name written by hand is a tag once the cursor leaves it, and the cursor is not put down within one', () => {
  const kept = (text) => drawn(tags.adopted(plain(text.replace('|', '')), all, text.includes('|') ? text.indexOf('|') : null))
  /** Typed a letter at a time, as the phone hears of it. */
  const typed = (text) => drawn({ ...[...text].reduce((d, _, i) => tags.adopted(tags.edited(d, text.slice(0, i + 1)), all, i + 1), tags.EMPTY), caret: undefined })
  assert.equal(typed('@Chef '), '@Chef ', '"@Chef Pro" may be coming')
  assert.equal(typed('@Chef Pro go'), '[@Chef Pro] go')
  assert.equal(typed('@Chef plan it'), '[@Chef] plan it')
  assert.equal(typed('@Travel '), '[@Travel] ')
  assert.equal(kept('ask |@Chef'), 'ask [@Chef]')
  assert.equal(kept('@Chef and @Tra|vel'), '[@Chef] and @Travel')
  assert.equal(kept('@Chef and @Travel'), '[@Chef] and [@Travel]')
  const draft = tags.adopted(plain('ask @Chef now'), all, 13)
  assert.equal(tags.adopted(draft, all, 6), draft, 'a tag stays one')
  assert.deepEqual([3, 4, 5, 6, 8, 9, 10].map((at) => tags.besideTag(draft, at)), [3, 4, 4, 9, 9, 9, 10])
})
