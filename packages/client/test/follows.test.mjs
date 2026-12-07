// What both apps say of work a bot has OpenKumi follow in an app (src/follows.ts): the word on its
// card, the line under its title, what it says beneath, and the line for a message that woke the bot.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { after, before, test } from 'node:test'
import { build } from 'esbuild'

const out = fs.mkdtempSync(path.join(os.tmpdir(), 'openkumi-client-follows-'))
let follows
before(async () => {
  const bundle = path.join(out, 'follows.mjs')
  await build({ entryPoints: [path.join(import.meta.dirname, '../src/follows.ts')], bundle: true, platform: 'node', format: 'esm', outfile: bundle, logLevel: 'warning' })
  follows = await import(bundle)
})
after(() => fs.rmSync(out, { recursive: true, force: true }))

const card = (extra) => ({ type: 'follow', id: 'fw_1', power: 't3-code', powerName: 'T3 Code', noun: 'thread', title: 'Make the video', state: 'following', since: Date.UTC(2026, 11, 7, 10, 33), ...extra })

test('the word on its card, and whether it can still be stopped', () => {
  const marks = ['following', 'needs_you', 'done', 'failed', 'interrupted', 'unfollowed', 'lost'].map((state) => [state, follows.followMark(card({ state })), follows.stillFollowed(state)])
  assert.deepEqual(marks, [
    ['following', { word: 'Following', tone: 'later' }, true],
    ['needs_you', { word: 'Needs you', tone: 'running' }, true],
    ['done', { word: 'Done', tone: 'allowed' }, false],
    ['failed', { word: 'Failed', tone: 'failed' }, false],
    ['interrupted', { word: 'Stopped in T3 Code', tone: 'declined' }, false],
    ['unfollowed', { word: 'Not followed', tone: 'declined' }, false],
    ['lost', { word: 'Lost track', tone: 'failed' }, false],
  ])
})

test('the line under its title: since when it is followed, or when it ended and after how long', () => {
  assert.match(follows.followLine(card()), /^Thread in T3 Code · followed since \d\d:\d\d$/)
  const since = card().since
  assert.match(follows.followLine(card({ state: 'done', ended: since + 23 * 60_000 })), /^Thread in T3 Code · ended \d\d:\d\d, after 23 min$/)
  assert.deepEqual([20_000, 60_000, 65 * 60_000, 120 * 60_000, 3 * 86_400_000].map(follows.lasted), ['under a minute', '1 min', '1 h 5 min', '2 h', '3 days'])
})

test('what its card says beneath: what waits for the owner, what stands in the way, and why following it ended', () => {
  assert.equal(follows.followAbout(card()), '')
  assert.equal(follows.followAbout(card({ state: 'needs_you' })), 'It waits for an approval or an answer from you in T3 Code.')
  assert.equal(follows.followAbout(card({ note: 'T3 Code is not open on this computer. Open it, then try again.' })), 'T3 Code is not open on this computer. Open it, then try again. Following goes on once it can.')
  assert.equal(follows.followAbout(card({ state: 'unfollowed', note: 'You stopped following it.' })), 'You stopped following it.')
  assert.equal(follows.followAbout(card({ state: 'done' })), '')
})

test('a message that woke the bot about it, in a line', () => {
  const note = (state, extra) => follows.followNoteWords({ id: 'fw_1', power: 't3-code', powerName: 'T3 Code', noun: 'thread', title: 'Make the video', state, ...extra })
  assert.deepEqual(
    [note('done'), note('needs_you'), note('failed'), note('interrupted'), note('lost', { note: 'T3 Code said: thread_not_found' })],
    [
      'T3 Code thread “Make the video” is done',
      'T3 Code thread “Make the video” waits for you',
      'T3 Code thread “Make the video” failed',
      'T3 Code thread “Make the video” was stopped in T3 Code',
      'Stopped following T3 Code thread “Make the video”: T3 Code said: thread_not_found',
    ],
  )
  assert.equal(follows.stopFollowingPath('kumi bot', 'fw_1'), '/api/bots/kumi%20bot/follows/fw_1/stop')
})
