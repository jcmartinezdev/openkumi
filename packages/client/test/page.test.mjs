import assert from 'node:assert/strict'
import test from 'node:test'
import { boxed, pageDocument } from '../src/page.ts'

const html = '<p title="a &amp; b">Private & "quoted"</p><script>go("x")</script>'

test('what makes a call is taken from an artifact before anything of its own runs, and from no other page', () => {
  const artifact = pageDocument(html, 'light', true)
  const gone = artifact.indexOf('delete window.RTCPeerConnection')
  assert.ok(gone > 0 && gone < artifact.indexOf('Private'))
  // The first script of the document, before the design's.
  assert.equal(artifact.lastIndexOf('<script>', gone), artifact.indexOf('<script>'))
  assert.ok(!pageDocument(html, 'light').includes('RTCPeerConnection'))
})

test('a boxed artifact is whole, in a frame that allows scripts and nothing else', () => {
  const page = pageDocument(html, 'dark', true)
  const box = boxed(page)
  const [, sandbox, quoted] = /<iframe sandbox="([^"]*)" srcdoc="([^"]*)"><\/iframe>/.exec(box)
  assert.equal(sandbox, 'allow-scripts')
  assert.equal(quoted.replace(/&quot;/g, '"').replace(/&amp;/g, '&'), page)
  // Its own policy names no frames, so what it says of everything else goes for them: none from anywhere.
  const policy = /http-equiv="Content-Security-Policy" content="([^"]*)"/.exec(box)[1]
  assert.match(policy, /^default-src 'none';/)
  assert.ok(!policy.includes('frame-src'))
})
