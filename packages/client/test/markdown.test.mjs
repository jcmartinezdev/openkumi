// Where Markdown keeps what is written as it is: code, and where links go.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { literalRanges, within } from '../src/markdown.ts'

const pieces = (text, addresses) => literalRanges(text, addresses).map(([from, to]) => text.slice(from, to))

test('blocks of code and code within a line are kept as written', () => {
  const text = 'Hi @Ana, run `ls @Ana` here:\n```sh\necho @Ana\n```\nthanks @Ana'
  assert.deepEqual(pieces(text), ['```sh\necho @Ana\n```', '`ls @Ana`'])
  const ranges = literalRanges(text)
  assert.equal(within(ranges, text.indexOf('@Ana')), false)
  assert.equal(within(ranges, text.indexOf('@Ana', 6)), true)
  assert.equal(within(ranges, text.lastIndexOf('@Ana')), false)
  // A block never closed runs to the end; a backtick with no partner is not code; `` closes only ``.
  assert.deepEqual(pieces('a\n```\nb @Ana'), ['```\nb @Ana'])
  assert.deepEqual(pieces('one ` tick'), [])
  assert.deepEqual(pieces('``a`b``'), ['``a`b``'])
  // Lines indented by four spaces after an empty line are code too; under a line of words they are not.
  assert.deepEqual(pieces('Try:\n\n    echo @Ana\n    ls\nthen @Ana'), ['    echo @Ana\n    ls\n'])
  assert.deepEqual(pieces('Try:\n    echo @Ana'), [])
  // So are they under a heading or a block of code, and indented with a space and a tab.
  assert.deepEqual(pieces('# Try\n    echo @Ana'), ['    echo @Ana'])
  assert.deepEqual(pieces('```\nx\n```\n    echo @Ana'), ['```\nx\n```', '    echo @Ana'])
  assert.deepEqual(pieces('a\n\n \techo @Ana'), [' \techo @Ana'])
})

test('with addresses, where a link goes is kept too', () => {
  const text = 'See [her page](https://example.com/@Ana), <https://x.dev/@Ana>, <ana@example.com> and www.site.org/@Ana, @Ana'
  assert.deepEqual(pieces(text, true), ['](https://example.com/@Ana)', '<https://x.dev/@Ana>', '<ana@example.com>', 'www.site.org/@Ana,'])
  assert.equal(within(literalRanges(text, true), text.lastIndexOf('@Ana')), false)
})
