// Draws the picture a shared link to the changelog, a guide or a comparison shows: one card for
// each of the three, in the website's own look, from the mascot (src/lib/brand.ts). Then each
// comparison's own picture, OpenKumi beside the other app's logo (content/compare/<slug>/logo.svg),
// into its folder as card.png: the page's `card`, shown on top of it, on its card in /compare and on
// a shared link.
//   npm run cards -w @openkumi/marketing
import fs from 'node:fs'
import path from 'node:path'
import { chromium } from 'playwright-core'
import sharp from 'sharp'
import YAML from 'yaml'
import { kumiSvg } from '../src/lib/brand.ts'

const here = path.resolve(import.meta.dirname, '..')
const font = (pkg, file) => `data:font/woff2;base64,${fs.readFileSync(path.resolve(here, '../../node_modules/@fontsource-variable', pkg, 'files', file)).toString('base64')}`

/** What each card says, and the colour of the word on a sticker. */
const CARDS = [
  { file: 'social-changelog.png', label: 'Changelog', before: 'What’s', sticker: 'new', after: 'in OpenKumi.', line: 'Every release, explained.', color: '#5ab8ff', block: '#ffd65c' },
  { file: 'social-guides.png', label: 'Guides', before: 'Set a bot up', sticker: 'for a job.', after: '', line: 'Step by step, with pictures from the app.', color: '#ffd65c', block: '#4fd6ad' },
  { file: 'social-compare.png', label: 'Compare', before: 'OpenKumi,', sticker: 'beside', after: 'the others.', line: 'Who should choose which, with sources.', color: '#ffd65c', block: '#ff7eb6' },
]

const FONTS = `
  @font-face { font-family: Display; src: url(${font('bricolage-grotesque', 'bricolage-grotesque-latin-opsz-normal.woff2')}); font-weight: 200 800; }
  @font-face { font-family: Text; src: url(${font('inter', 'inter-latin-wght-normal.woff2')}); font-weight: 100 900; }`
/** An SVG filling the box it is in, whatever size its own root says: the first of two same-named attributes is the one kept. */
const fit = (svg) => svg.replace(/<!--[\s\S]*?-->/g, '').replace(/<svg(?=[\s>])/, '<svg width="100%" height="100%"')
const escape = (text) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;')

const browser = await chromium.launch({ channel: 'chrome' })
const page = await browser.newPage({ viewport: { width: 1200, height: 630 } })
for (const card of CARDS) {
  await page.setContent(`<style>${FONTS}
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
<div class="kumi">${fit(kumiSvg('card'))}</div>`)
  await page.evaluate(() => document.fonts.ready)
  fs.writeFileSync(path.join(here, 'public', card.file), await sharp(await page.screenshot()).png({ compressionLevel: 9 }).toBuffer())
  console.log(`marketing/public/${card.file} 1200×630`)
}

// Each comparison with one other app: the two side by side, OpenKumi first, drawn twice as large
// so it stays sharp at the top of the page. The site makes the 1200×630 one for links from it.
const sharp2x = await browser.newPage({ viewport: { width: 1200, height: 630 }, deviceScaleFactor: 2 })
const compare = path.join(here, 'content/compare')

/**
 * A list of apps (`alternatives`) with a `card`, drawn like the cards of the sections above: the
 * title up to its colon, large, with its last word on a sticker and the rest of the title under it,
 * and beside it OpenKumi in front of the logos of the first four apps on the list that have a
 * comparison of their own, each drawn as on its own picture.
 */
async function listCard(folder, data) {
  const logos = []
  for (const app of data.apps ?? []) {
    if (!app.compare) continue
    // Never skipped for want of a logo: the page names these four as the picture's apps.
    const logo = path.join(compare, app.compare, 'logo.svg')
    if (!fs.existsSync(logo)) throw new Error(`content/compare/${app.compare} has no logo.svg, and ${path.relative(here, folder)} lists it`)
    const other = YAML.parse(fs.readFileSync(path.join(compare, app.compare, 'index.md'), 'utf8').split(/^---$/m)[1])
    const { tile = '#ffffff', color = '#17171c' } = other.rival?.logo ?? {}
    logos.push({ svg: fs.readFileSync(logo, 'utf8'), tile, color })
    if (logos.length === 4) break
  }
  if (logos.length < 4) throw new Error(`${path.relative(here, folder)}: a list's picture needs four apps with a comparison of their own (compare: <slug>)`)
  const [head, ...tail] = data.title.split(':')
  const words = head.trim().split(' ')
  const last = words.pop()
  const line = tail.join(':').trim()
  /** Where the four logos sit around OpenKumi: top left, top right, bottom left, bottom right. */
  const spots = ['left:772px;top:58px;--r:-9deg', 'left:1000px;top:66px;--r:8deg', 'left:768px;top:398px;--r:7deg', 'left:1004px;top:390px;--r:-8deg']
  await sharp2x.setContent(`<style>${FONTS}
  body { margin: 0; width: 1200px; height: 630px; overflow: hidden; position: relative; background: #faf8f4; color: #17171c; }
  .block { position: absolute; right: 0; top: 0; bottom: 0; width: 470px; border-left: 5px solid #17171c; background: #ece9f4; }
  .words { position: absolute; left: 70px; top: 0; bottom: 0; width: 620px; display: flex; flex-direction: column; justify-content: center; align-items: flex-start; gap: 26px; }
  .label { padding: 10px 20px; border: 4px solid #17171c; border-radius: 999px; background: #fff; box-shadow: 5px 5px 0 #17171c; font: 800 24px/1 Text; letter-spacing: .06em; text-transform: uppercase; transform: rotate(-3deg); }
  h1 { margin: 0; font: 800 92px/1 Display; letter-spacing: -0.05em; }
  .sticker { display: inline-block; padding: 0 .16em .06em; border: 5px solid #17171c; border-radius: .2em; background: #ffd65c; box-shadow: 8px 8px 0 #17171c; transform: rotate(-2.5deg); }
  p { margin: 0; max-width: 520px; font: 500 30px/1.3 Text; color: #55535e; }
  .site { position: absolute; left: 70px; bottom: 44px; font: 800 26px/1 Display; letter-spacing: -0.03em; }
  .tile { position: absolute; width: 160px; height: 160px; box-sizing: border-box; border: 5px solid #17171c; border-radius: 35px; box-shadow: 8px 8px 0 #17171c; display: grid; place-items: center; overflow: hidden; transform: rotate(var(--r)); }
  .tile .art { width: 96px; height: 96px; }
  .ours { left: 852px; top: 196px; width: 230px; height: 230px; border-radius: 50px; background: #5ab8ff; --r: -3deg; }
  .ours .art { width: 190px; height: 210px; margin-top: 24px; }
</style>
<div class="block"></div>
<div class="words"><span class="label">Compare</span><h1>${escape(words.join(' '))} <span class="sticker">${escape(last)}</span></h1>${line ? `<p>${escape(line)}.</p>` : ''}</div>
<span class="site">openkumi.ai</span>
${logos.map((logo, index) => `<div class="tile" style="${spots[index]};background:${logo.tile};color:${logo.color}"><div class="art">${fit(logo.svg)}</div></div>`).join('')}
<div class="tile ours"><div class="art">${fit(kumiSvg('card'))}</div></div>`)
  await sharp2x.evaluate(async () => {
    await document.fonts.ready
    // A long title is made smaller until it fits beside the logos, in two lines.
    const h1 = document.querySelector('h1')
    let size = 92
    while ((h1.scrollWidth > h1.clientWidth || h1.offsetHeight > size * 2.2) && size > 48) h1.style.fontSize = `${(size -= 2)}px`
  })
  fs.writeFileSync(path.join(folder, 'card.png'), await sharp(await sharp2x.screenshot()).png({ compressionLevel: 9 }).toBuffer())
  console.log(`marketing/${path.relative(here, folder)}/card.png 2400×1260`)
}

for (const slug of fs.readdirSync(compare).filter((name) => fs.existsSync(path.join(compare, name, 'index.md')))) {
  const folder = path.join(compare, slug)
  const data = YAML.parse(fs.readFileSync(path.join(folder, 'index.md'), 'utf8').split(/^---$/m)[1])
  if (data.kind === 'alternatives' && data.card) {
    await listCard(folder, data)
    continue
  }
  if (data.kind !== 'vs') continue
  const logo = path.join(folder, 'logo.svg')
  if (!fs.existsSync(logo)) throw new Error(`content/compare/${slug} has no logo.svg: the other app's logo, for its picture`)
  const { tile = '#ffffff', color = '#17171c' } = data.rival.logo ?? {}
  await sharp2x.setContent(`<style>${FONTS}
  body { margin: 0; width: 1200px; height: 630px; overflow: hidden; position: relative; background: linear-gradient(90deg, #dceeff 0 50%, #ece9f4 50% 100%); color: #17171c; }
  .split { position: absolute; left: 597px; top: 0; bottom: 0; width: 6px; background: #17171c; }
  .top { position: absolute; left: 0; right: 0; top: 40px; text-align: center; }
  .label { display: inline-block; padding: 10px 20px; border: 4px solid #17171c; border-radius: 999px; background: #fff; box-shadow: 5px 5px 0 #17171c; font: 800 24px/1 Text; letter-spacing: .06em; text-transform: uppercase; transform: rotate(-3deg); }
  .tile { position: absolute; top: 120px; width: 330px; height: 330px; border: 5px solid #17171c; border-radius: 44px; box-shadow: 10px 10px 0 #17171c; display: grid; place-items: center; overflow: hidden; }
  .ours { left: 140px; background: #5ab8ff; transform: rotate(-4deg); }
  .ours .art { width: 270px; height: 300px; margin-top: 30px; }
  .theirs { left: 730px; background: ${tile}; color: ${color}; transform: rotate(4deg); }
  .theirs .art { width: 200px; height: 200px; }
  .vs { position: absolute; left: 522px; top: 214px; width: 146px; height: 146px; display: grid; place-items: center; border: 5px solid #17171c; border-radius: 50%; background: #ffd65c; box-shadow: 7px 7px 0 #17171c; font: 800 64px/1 Display; letter-spacing: -0.04em; transform: rotate(-8deg); }
  .name { position: absolute; top: 500px; width: 440px; font: 800 50px/1.1 Display; letter-spacing: -0.04em; text-align: center; white-space: nowrap; }
  .n1 { left: 85px; } .n2 { left: 675px; }
  .site { position: absolute; right: 40px; bottom: 30px; font: 800 22px/1 Display; letter-spacing: -0.03em; color: #55535e; }
</style>
<div class="split"></div>
<div class="top"><span class="label">Compare</span></div>
<div class="tile ours"><div class="art">${fit(kumiSvg('card'))}</div></div>
<div class="tile theirs"><div class="art">${fit(fs.readFileSync(logo, 'utf8'))}</div></div>
<div class="vs">vs</div>
<div class="name n1">OpenKumi</div><div class="name n2">${escape(data.rival.name)}</div>
<span class="site">openkumi.ai/compare</span>`)
  await sharp2x.evaluate(async () => {
    await document.fonts.ready
    // A long name is made smaller until it fits under its tile.
    for (const name of document.querySelectorAll('.name')) {
      let size = 50
      while (name.scrollWidth > name.clientWidth && size > 28) name.style.fontSize = `${--size}px`
    }
  })
  fs.writeFileSync(path.join(folder, 'card.png'), await sharp(await sharp2x.screenshot()).png({ compressionLevel: 9 }).toBuffer())
  console.log(`marketing/content/compare/${slug}/card.png 2400×1260`)
}
await browser.close()
