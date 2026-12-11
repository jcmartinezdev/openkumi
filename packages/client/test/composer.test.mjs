// What the computer's composer shows (lines, `code`, blocks of code) and the Markdown it sends.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { blocksOf, closesCode, layoutOf, opensCode, runsOf, textOf } from '../src/composer.ts'

test('a message goes back to the same text after being read into blocks', () => {
  for (const text of [
    '',
    'hello',
    'two\nlines',
    'a blank line\n\nbetween',
    'ends with a new line\n',
    'use `npm test` here',
    'code with a tick: ``a`b`` and `` `x ``',
    'Here it is:\n```ts\nconst a = 1\n\nconst b = 2\n```\nThanks',
    '```\nno language\n```',
    '```\n\n```',
    '````md\n```js\ninner\n```\n````',
    'a lone ` tick and ```js on a line with words',
    '``` not a fence because of the words after it',
  ]) {
    assert.equal(textOf(blocksOf(text)), text, JSON.stringify(text))
  }
})

test('lines and code are told apart as Markdown would', () => {
  assert.deepEqual(blocksOf('Look:\n```py\nprint(1)\n```\nok'), [
    { kind: 'line', runs: [{ text: 'Look:' }] },
    { kind: 'code', language: 'py', text: 'print(1)' },
    { kind: 'line', runs: [{ text: 'ok' }] },
  ])
  // A block of code that is never closed runs to the end, and is closed when sent.
  assert.deepEqual(blocksOf('```js\nlet a'), [{ kind: 'code', language: 'js', text: 'let a' }])
  assert.equal(textOf(blocksOf('```js\nlet a')), '```js\nlet a\n```')
  // An empty block is written with its empty line.
  assert.equal(textOf(blocksOf('```\n```')), '```\n\n```')
  // ~~~ opens one too, and only ~~~ closes it.
  assert.deepEqual(blocksOf('~~~\n```\n~~~'), [{ kind: 'code', language: '', text: '```' }])
  assert.deepEqual(runsOf('run `a` and ``b``'), [{ text: 'run ' }, { text: 'a', code: true }, { text: ' and ' }, { text: 'b', code: true }])
  assert.deepEqual(runsOf('`unclosed'), [{ text: '`unclosed' }])
  assert.deepEqual(runsOf('`` `x ``'), [{ text: '`x', code: true }])
  assert.equal(opensCode('```c++'), 'c++')
  assert.equal(opensCode('```'), '')
  assert.equal(opensCode('```js and words'), null)
  assert.equal(closesCode('```  '), true)
  assert.equal(closesCode('```js'), false)
})

test('code that holds ``` is fenced with more, so it stays one block', () => {
  const blocks = [{ kind: 'code', language: 'md', text: '```js\nx\n```' }]
  assert.equal(textOf(blocks), '````md\n```js\nx\n```\n````')
  assert.deepEqual(blocksOf(textOf(blocks)), blocks)
})

test('each place in a block is found in the text, as dictation needs', () => {
  const { text, at } = layoutOf(blocksOf('ab `cd` e\n```ts\nxy\n```\nz'))
  assert.equal(text, 'ab `cd` e\n```ts\nxy\n```\nz')
  // In the line: a, b, space, then the code's c and d inside the ticks, then the space after them.
  assert.deepEqual(at[0], [0, 1, 2, 4, 5, 7, 8, 9])
  // In the code: after "```ts\n".
  assert.deepEqual(at[1], [16, 17, 18])
  assert.deepEqual(at[2], [23, 24])
  assert.equal(text.slice(at[1][0], at[1][2]), 'xy')
})

test('each block has its whole place in the text, a block of code with its fences', () => {
  const { text, spans } = layoutOf(blocksOf('ab\n```ts\nxy\n```\nz'))
  assert.deepEqual(spans.map(([from, to]) => text.slice(from, to)), ['ab', '```ts\nxy\n```', 'z'])
})

test('code with a great many fences in it is fenced without running out of room', () => {
  const blocks = [{ kind: 'code', language: '', text: '```\n'.repeat(200_000) }]
  assert.equal(textOf(blocks).slice(0, 5), '````\n')
})
