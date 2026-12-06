// How both apps show a video a bot puts on YouTube (src/youtube.ts): its chapters and length, the
// facts beside it on its card, the yes button, and the words for an upload as it goes.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { after, before, test } from 'node:test'
import { build } from 'esbuild'

const out = fs.mkdtempSync(path.join(os.tmpdir(), 'openkumi-client-youtube-'))
let yt
let cards
before(async () => {
  for (const [name, file] of [['youtube', 'youtube.ts'], ['cards', 'actionCards.ts']]) {
    const bundle = path.join(out, `${name}.mjs`)
    await build({ entryPoints: [path.join(import.meta.dirname, '../src', file)], bundle: true, platform: 'node', format: 'esm', outfile: bundle, logLevel: 'warning' })
    if (name === 'youtube') yt = await import(bundle)
    else cards = await import(bundle)
  }
})
after(() => fs.rmSync(out, { recursive: true, force: true }))

const video = { path: 'files/inbox/tour.mp4', title: 'The tour', description: '', privacy: 'public', short: false, channel: 'OpenKumi', tags: [], forKids: false, altered: false, paid: false }

test('a length as YouTube shows one', () => {
  assert.deepEqual([0, 24.4, 317.6, 3723, undefined, NaN].map(yt.videoLength), ['0:00', '0:24', '5:18', '1:02:03', '', ''])
})

test('chapters are the lines that start with a time, as YouTube reads them: three or more, the first at 0:00, each later than the one before', () => {
  const description = 'OpenKumi, the tour.\n\n0:00 Intro\n0:19 Meet the crew\n1:05 - Big jobs, split up\n1:02:03 The end\n\nGet it: https://openkumi.ai'
  assert.deepEqual(yt.chaptersOf(description), [
    { at: 0, time: '0:00', title: 'Intro' },
    { at: 19, time: '0:19', title: 'Meet the crew' },
    { at: 65, time: '1:05', title: 'Big jobs, split up' },
    { at: 3723, time: '1:02:03', title: 'The end' },
  ])
  assert.deepEqual(yt.chaptersOf('0:00 Intro\n0:19 Crew'), [], 'two are not chapters')
  assert.deepEqual(yt.chaptersOf('0:05 Intro\n0:19 Crew\n1:00 End'), [], 'not from the start')
  assert.deepEqual(yt.chaptersOf('0:00 Intro\n0:19 Crew\n0:10 Back'), [], 'out of order')
})

test('the facts beside a video, and what its file is', () => {
  const short = { ...video, path: 'files/fare.mp4', short: true, width: 1080, height: 1920, size: 4.2 * 1024 * 1024, thumbnail: { path: 'files/fare-cover.jpg' }, playlist: 'OpenKumi shorts', captions: 'English, from fare.srt', tags: ['openkumi', 'ai agents', 'travel', 'flights'], altered: true }
  assert.deepEqual(yt.videoFacts(short), [
    { label: 'Thumbnail', value: 'fare-cover.jpg', thumbnail: true },
    { label: 'Playlist', value: 'OpenKumi shorts' },
    { label: 'Captions', value: 'English, from fare.srt' },
    { label: 'Made for kids', value: 'No' },
    { label: 'Tags', value: 'openkumi, ai agents +2' },
    { label: 'AI-altered', value: 'Yes' },
    { label: 'File', value: 'fare.mp4 · vertical · 4.2 MB' },
    { label: 'Paid promotion', value: 'No' },
  ])
  assert.equal(yt.fileWords({ ...video, width: 1920, height: 1080, size: 106 * 1024 * 1024 }), 'tour.mp4 · 1080p · 106.0 MB')
  assert.equal(yt.fileWords({ ...video, width: 1080, height: 1080 }), 'tour.mp4 · square')
})

test('the yes on a video’s card says what happens to it', () => {
  assert.equal(cards.yesLabel({ kind: 'call', question: 'Upload this video to OpenKumi?', video }), 'Upload')
  assert.equal(cards.yesLabel({ kind: 'call', question: 'Upload this Short to OpenKumi?', video: { ...video, publishAt: Date.now() + 86_400_000 } }), 'Schedule')
  assert.equal(cards.yesLabel({ kind: 'call', question: 'Change “The tour” on YouTube?', video: { ...video, path: undefined, id: 'abc123def45' } }), 'Change it')
  assert.equal(cards.yesLabel({ kind: 'call', question: 'Reply to Sam on YouTube?', lines: [] }), 'Reply')
  assert.equal(cards.outcomeWord('allowed', { kind: 'call', question: 'Upload this video to OpenKumi?' }), 'Uploaded')
  assert.equal(cards.outcomeWord('declined', { kind: 'call', question: 'Upload this video to OpenKumi?' }), 'Not uploaded')
})

test('an upload, in words, as it goes', () => {
  assert.deepEqual(['uploading', 'processing', 'done', 'scheduled', 'waiting', 'stopped', 'failed'].map((state) => yt.uploadMark({ state })), [
    { word: 'Uploading', tone: 'running' },
    { word: 'YouTube is processing it', tone: 'later' },
    { word: 'Uploaded', tone: 'allowed' },
    { word: 'Scheduled', tone: 'later' },
    { word: 'Waiting', tone: 'running' },
    { word: 'Stopped', tone: 'declined' },
    { word: 'Failed', tone: 'failed' },
  ])
  const MB = 1024 * 1024
  assert.equal(yt.sentWords(66 * MB, 106 * MB), '66 of 106 MB')
  assert.equal(yt.sentWords(1.5 * MB, 4.2 * MB), '1.5 of 4.2 MB')
  assert.equal(yt.sentWords(200 * 1024, 900 * 1024), '200 KB of 900 KB')
  // Nothing to say until it has gone a while; then about how long is left, at the speed it went.
  assert.equal(yt.timeLeft({ at: 0, sent: 0 }, { at: 1000, sent: MB }, 100 * MB), '')
  assert.equal(yt.timeLeft({ at: 0, sent: 0 }, { at: 10_000, sent: 26 * MB }, 106 * MB), 'About 30 seconds left')
  assert.equal(yt.timeLeft({ at: 0, sent: 0 }, { at: 10_000, sent: 10 * MB }, 106 * MB), 'About 2 minutes left')
  assert.equal(yt.timeLeft({ at: 0, sent: 0 }, { at: 10_000, sent: 104 * MB }, 106 * MB), 'Almost done')
  assert.equal(yt.upWords({ state: 'done', video: { ...video, privacy: 'unlisted' } }), 'Unlisted on OpenKumi')
  const at = new Date(2030, 11, 9, 17, 0).getTime()
  assert.equal(yt.upWords({ state: 'scheduled', video: { ...video, publishAt: at } }), 'Private until Mon 9 Dec 2030, 17:00, then public')
  assert.equal(yt.shownAsUpload({ answer: 'allowed', what: 'x', powerName: 'YouTube', upload: 'up_1' }), true)
  assert.equal(yt.shownAsUpload({ answer: 'allowed', what: 'x', powerName: 'YouTube' }), false)
})
