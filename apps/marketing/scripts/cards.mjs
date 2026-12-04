// Draws the picture a shared link to the changelog, a guide or a comparison shows: one card for
// each of the three, in the website's own look, from the mascot (src/lib/brand.ts).
//   npm run cards -w @openkumi/marketing
import fs from 'node:fs'
import path from 'node:path'
import { chromium } from 'playwright-core'
import sharp from 'sharp'
import { kumiSvg } from '../src/lib/brand.ts'

const here = path.resolve(import.meta.dirname, '..')
const font = (pkg, file) => `data:font/woff2;base64,${fs.readFileSync(path.resolve(here, '../../node_modules/@fontsource-variable', pkg, 'files', file)).toString('base64')}`

/** What each card says, and the colour of the word on a sticker. */
const CARDS = [
  { file: 'social-changelog.png', label: 'Changelog', before: 'What’s', sticker: 'new', after: 'in OpenKumi.', line: 'Every release, explained.', color: '#5ab8ff', block: '#ffd65c' },
  { file: 'social-guides.png', label: 'Guides', before: 'Set a bot up', sticker: 'for a job.', after: '', line: 'Step by step, with pictures from the app.', color: '#ffd65c', block: '#4fd6ad' },
  { file: 'social-compare.png', label: 'Compare', before: 'OpenKumi,', sticker: 'beside', after: 'the others.', line: 'Who should choose which, with sources.', color: '#ffd65c', block: '#ff7eb6' },
]

const browser = await chromium.launch({ channel: 'chrome' })
const page = await browser.newPage({ viewport: { width: 1200, height: 630 } })
for (const card of CARDS) {
  await page.setContent(`<style>
  @font-face { font-family: Display; src: url(${font('bricolage-grotesque', 'bricolage-grotesque-latin-opsz-normal.woff2')}); font-weight: 200 800; }
  @font-face { font-family: Text; src: url(${font('inter', 'inter-latin-wght-normal.woff2')}); font-weight: 100 900; }
  body { margin: 0; width: 1200px; height: 630px; overflow: hidden; position: relative; background: #faf8f4; color: #17171c; }
  .block { position: absolute; right: 0; top: 0; bottom: 0; width: 400px; border-left: 5px solid #17171c; background: ${card.block}; }
  .kumi { position: absolute; right: 44px; top: 138px; width: 312px; height: 350px; transform: rotate(6deg); }
  .words { position: absolute; left: 72px; top: 0; bottom: 0; width: 700px; display: flex; flex-direction: column; justify-content: center; align-items: flex-start; gap: 26px; }
  .label { padding: 10px 20px; border: 4px solid #17171c; border-radius: 999px; background: #fff; box-shadow: 5px 5px 0 #17171c; font: 800 24px/1 Text; letter-spacing: .06em; text-transform: uppercase; transform: rotate(-3deg); }
  h1 { margin: 0; font: 800 94px/1.02 Display; letter-spacing: -0.05em; }
  .sticker { display: inline-block; padding: 0 .16em .04em; border: 5px solid #17171c; border-radius: .2em; background: ${card.color}; box-shadow: 8px 8px 0 #17171c; transform: rotate(-2.5deg); }
  p { margin: 0; font: 500 31px/1.3 Text; color: #55535e; }
  .name { position: absolute; left: 72px; bottom: 46px; font: 800 30px/1 Display; letter-spacing: -0.03em; }
</style>
<div class="block"></div>
<div class="words"><span class="label">${card.label}</span><h1>${card.before} <span class="sticker">${card.sticker}</span> ${card.after}</h1><p>${card.line}</p></div>
<span class="name">openkumi.ai</span>
<div class="kumi">${kumiSvg('card').replace('<svg ', '<svg width="100%" height="100%" ')}</div>`)
  await page.evaluate(() => document.fonts.ready)
  fs.writeFileSync(path.join(here, 'public', card.file), await sharp(await page.screenshot()).png({ compressionLevel: 9 }).toBuffer())
  console.log(`marketing/public/${card.file} 1200×630`)
}
await browser.close()
