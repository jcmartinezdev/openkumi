import assert from 'node:assert/strict'
import { test } from 'node:test'
import { beside, between, fitImage, suggest } from '../../web/src/screenSelection.ts'

test('clicking a section follows its edges and ignores text inside it', () => {
  const width = 900
  const height = 600
  const data = new Uint8ClampedArray(width * height * 4)
  for (let y = 110; y < 320; y++) data.fill(255, 4 * (width * y + 280), 4 * (width * y + 770))
  for (let y = 182; y < 195; y++) data.fill(0, 4 * (width * y + 410), 4 * (width * y + 430))
  const card = suggest({ width, height, data }, { x: 470, y: 189 })
  assert.deepEqual(card, { x: 280, y: 110, width: 490, height: 210 })
})

test('a selection stays inside the still even at a corner or with a different display aspect ratio', () => {
  const width = 900
  const height = 600
  const data = new Uint8ClampedArray(width * height * 4)
  for (const x of [0, width]) for (const y of [0, height]) {
    const area = suggest({ width, height, data }, { x, y })
    assert.ok(area.x >= 0 && area.y >= 0 && area.x + area.width <= width && area.y + area.height <= height)
    assert.ok(area.width > 0 && area.height > 0 && area.width < width && area.height < height)
  }
  assert.deepEqual(fitImage({ width: 2400, height: 1200 }, width, height), { x: 0, y: 75, width, height: 450 })
  assert.deepEqual(between({ x: 520, y: 215 }, { x: 10, y: 20 }), { x: 10, y: 20, width: 510, height: 195 })
})

test('a question sits on the side with room, or above or below a wide selection', () => {
  const place = (x, y, width = 200) => beside({ x, y, width, height: 100 }, 360, 190, 900, 600)
  assert.ok(place(20, 200).x > 220)
  assert.ok(place(680, 200).x + 360 < 680)
  assert.ok(place(0, 0, 900).y > 100)
  assert.ok(place(0, 500, 900).y + 190 < 500)
  assert.ok(place(10, 500).y + 190 <= 600)
})
