// What a program the app ran has printed is read to its end before it is taken for its answer
// (src/said.ts): that it ended can be told before the last of what it printed has come. The
// program is played here, since which of the two comes first is not something a test can choose
// with a real one.
import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import { PassThrough } from 'node:stream'
import { test } from 'node:test'
import { whatItSaid } from '../src/said.ts'

const wait = (ms) => new Promise((r) => setTimeout(r, ms))

/** A program that was started, with what it prints into. */
function program() {
  const it = new EventEmitter()
  it.stdout = new PassThrough()
  it.stderr = new PassThrough()
  return it
}

test('what a program printed is its answer even when its ending is told before that has been read', async () => {
  const child = program()
  const said = whatItSaid(child)
  // As the app's own way of starting a program does it on a busy computer: ended first, and what it printed a moment later.
  child.emit('exit', 0)
  await wait(20)
  child.stdout.end('{"person":{"name":"ana","port":4974}}\n')
  child.stderr.end()
  assert.deepEqual(await said, { code: 0, out: '{"person":{"name":"ana","port":4974}}\n', wrong: '' })
})

test('what a program printed before it ended is there as well, with how it ended and what it said went wrong', async () => {
  const child = program()
  const said = whatItSaid(child)
  child.stdout.end('{"error":"ana has bots here already."}\n')
  child.stderr.end('a warning\n')
  await wait(20)
  child.emit('exit', 1)
  assert.deepEqual(await said, { code: 1, out: '{"error":"ana has bots here already."}\n', wrong: 'a warning\n' })
})

test('a program whose printing never ends, because something it started still holds it, is not waited for long', async () => {
  const child = program()
  const began = Date.now()
  const said = whatItSaid(child, 150)
  child.stdout.write('{"ok":true}\n')
  child.emit('exit', 0)
  assert.deepEqual(await said, { code: 0, out: '{"ok":true}\n', wrong: '' })
  const took = Date.now() - began
  assert.ok(took >= 140 && took < 1500, `waited ${took} ms`)
})

test('a program that prints nowhere the app reads has ended when it says so', async () => {
  const child = Object.assign(new EventEmitter(), { stdout: null, stderr: null })
  const said = whatItSaid(child)
  child.emit('exit', 3)
  assert.deepEqual(await said, { code: 3, out: '', wrong: '' })
})
