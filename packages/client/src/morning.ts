// Today's skyline (packages/client/src/morning.ts) at four times of day, with the main assistant
// holding something that says what the summary is about. Same shapes as the app's; only the
// colours, the sun or moon, the stars and what is in the paws change.
import type { Look } from '@openkumi/shared'
import { UNDECIDED, drawMascot, signColors } from './mascot'

export type Time = 'dawn' | 'day' | 'dusk' | 'night'
export type Hold = 'coffee' | 'clipboard' | 'letter' | 'writing' | 'lemonade' | 'book' | 'sleep'
type Sign = ReturnType<typeof signColors>

const INK = '#2b2333'
const hex = (c: string) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16))
const mix = (a: string, b: string, t: number) => '#' + hex(a).map((v, i) => Math.round(v + (hex(b)[i] - v) * t).toString(16).padStart(2, '0')).join('')

interface Palette {
  sky: [string, string, string, string]
  glow: [string, string, string]
  glowOpacity: number
  sun: { x: number; y: number; r: number; core: string; halo: string; moon?: boolean }
  cloud: string; cloudOpacity: number; cloudLine: string
  birds: string | null
  far: string; near: string
  sea: [string, string, string]
  beam: [string, string]; beamOpacity: number; ripple: string
  bridge: string; bridgeLight: string
  land: string; boat: string; sail: string; wake: string
  fg: string; pier: string
  desk: [string, string, string, string]; deskShadow: string
  trunk: string; treeLight: string; tree: (c: string) => string
  house: (c: string) => string; shade: string; roof: [string, string, string]; window: [string, string]
  stars: number; spark: string
}

const DUSK: Palette = {
  sky: ['#50598e', '#c88a9a', '#ffbf86', '#ffe4ac'],
  glow: ['#ffe796', '#ffb05b', '#ff9c6a'], glowOpacity: 1,
  sun: { x: 345, y: 72, r: 22.5, core: '#fff7bf', halo: '#ffda91' },
  cloud: '#ffddb8', cloudOpacity: 0.75, cloudLine: '#ffedd0', birds: '#5d425d',
  far: '#e18a7f', near: '#ae6982', sea: ['#f8a88a', '#987ab0', '#4c5791'],
  beam: ['#ffffc2', '#ffd896'], beamOpacity: 1, ripple: '#ffe0a9',
  bridge: '#965264', bridgeLight: '#ffe3a5',
  land: '#7f5981', boat: '#735572', sail: '#fff3cd', wake: '#fdd1af',
  fg: '#51426b', pier: '#2b2744',
  desk: ['#f8ac81', '#cb7a62', '#925060', '#492e54'], deskShadow: '#3a233a',
  trunk: '#463559', treeLight: '#df9a85', tree: (c) => c,
  house: (c) => c, shade: '#613e65', roof: ['#9a4851', '#e47754', '#923e4e'], window: ['#553651', '#ffeea2'],
  stars: 1, spark: '#fff6dc',
}

const PALETTES: Record<Time, Palette> = {
  // Before noon: the sun just over the hills on the left of the bay, a cooler pink sky.
  dawn: {
    ...DUSK,
    sky: ['#3f4f8f', '#b58fbf', '#ffb3a1', '#ffe2c4'],
    glow: ['#fff0b8', '#ffb9a0', '#ff9fb0'], glowOpacity: 0.9,
    sun: { x: 352, y: 80, r: 19, core: '#fff8d8', halo: '#ffd4b0' },
    cloud: '#ffd9d2', cloudOpacity: 0.7, cloudLine: '#ffeae4', birds: '#6a4f72',
    far: '#d98c9e', near: '#a3708f', sea: ['#f5b7b0', '#a189bd', '#56609a'],
    beam: ['#fffbe0', '#ffd9c6'], ripple: '#ffe9da',
    bridge: '#8c5a78', bridgeLight: '#ffe9c8',
    land: '#7c6190', boat: '#71597c', fg: '#4f4775',
    desk: ['#f6b39a', '#c98073', '#8f586e', '#46305a'],
    house: (c) => mix(c, '#f2a6b6', 0.18), tree: (c) => mix(c, '#5a4a80', 0.2),
    stars: 0.35,
  },
  // Afternoon: high sun, blue sky and water, green hills, the houses in their own colours.
  day: {
    ...DUSK,
    sky: ['#3f8fe0', '#7fbdf2', '#bfe2fb', '#e6f5ff'],
    glow: ['#fffef0', '#fff6c8', '#ffffff'], glowOpacity: 0.55,
    sun: { x: 350, y: 24, r: 15, core: '#fffdf0', halo: '#fff3b8' },
    cloud: '#ffffff', cloudOpacity: 0.95, cloudLine: '#ffffff', birds: '#46607e',
    far: '#86b4c8', near: '#6c9db0', sea: ['#8fd3ec', '#3f97c8', '#2a6ca0'],
    beam: ['#ffffff', '#dff3ff'], beamOpacity: 0.35, ripple: '#f0fbff',
    bridge: '#c4553f', bridgeLight: '#ffd7c4',
    land: '#5f9474', boat: '#4f7a8c', sail: '#ffffff', wake: '#e8f7ff',
    fg: '#3f7262', pier: '#2f4f4a',
    desk: ['#e9c39a', '#c99a6e', '#8f6a4e', '#4b3a34'], deskShadow: '#3b2e2a',
    trunk: '#5b4a3a', treeLight: '#a8d49a', tree: (c) => mix(c, '#2f7a52', 0.62),
    house: (c) => mix(c, '#ffe0c0', 0.12), shade: '#5a6e86', roof: ['#a24a3e', '#e0664a', '#8e3e34'], window: ['#4c6278', '#d9f1ff'],
    stars: 0, spark: '#ffffff',
  },
  dusk: DUSK,
  // Night: a moon instead of the sun, many stars, lit windows and bridge lights.
  night: {
    ...DUSK,
    sky: ['#0e1330', '#1b2453', '#2c3870', '#3c4a85'],
    glow: ['#e8edff', '#9fb2ff', '#6f86ff'], glowOpacity: 0.45,
    sun: { x: 348, y: 28, r: 14, core: '#f4f2ff', halo: '#c9d2ff', moon: true },
    cloud: '#4a5793', cloudOpacity: 0.45, cloudLine: '#6a77b0', birds: null,
    far: '#27305e', near: '#1f2752', sea: ['#2d3a72', '#1b2450', '#10152f'],
    beam: ['#e6eaff', '#9aa8ff'], beamOpacity: 0.5, ripple: '#c9d2ff',
    bridge: '#55608f', bridgeLight: '#ffd98a',
    land: '#1c2347', boat: '#252d56', sail: '#c9cde8', wake: '#8f9bd6',
    fg: '#151a3a', pier: '#0d1126',
    desk: ['#3c3f74', '#2c2f5c', '#22254a', '#141633'], deskShadow: '#0a0c1e',
    trunk: '#141832', treeLight: '#3b4778', tree: (c) => mix(c, '#121734', 0.7),
    house: (c) => mix(c, '#1d2348', 0.72), shade: '#0f1430', roof: ['#2a2f5a', '#3a3f70', '#22264a'], window: ['#ffcf6a', '#ffe9a6'],
    stars: 1, spark: '#fffbe8',
  },
}

/** What the main assistant holds, drawn on the mascot's 200-unit square in front of its body. */
const paws = ({ paw, pawEdge }: Sign, at: [number, number][]) =>
  at.map(([x, y]) => `<ellipse cx="${x}" cy="${y}" rx="13" ry="13.5" fill="${paw}" stroke="${pawEdge}" stroke-width="1.5"/><ellipse cx="${x - 4}" cy="${y - 4}" rx="4" ry="3" fill="#fff" opacity=".56" transform="rotate(-39 ${x - 4} ${y - 4})"/>`).join('')

const HOLD: Record<Exclude<Hold, 'coffee' | 'sleep'>, (s: Sign) => string> = {
  // Something waits for the owner: a clipboard with one box still open.
  clipboard: (s) => `<g transform="rotate(-6 100 165)">
<rect x="66" y="132" width="68" height="66" rx="8" fill="#000" opacity=".18" transform="translate(0 3)"/>
<rect x="66" y="132" width="68" height="66" rx="8" fill="#c2875a"/>
<rect x="72" y="139" width="56" height="54" rx="4" fill="#fffdf6"/>
<rect x="88" y="127" width="24" height="12" rx="4" fill="#8e98ad"/><rect x="94" y="124" width="12" height="6" rx="3" fill="#6f7890"/>
<g stroke-linecap="round" stroke-linejoin="round" fill="none">
<rect x="78" y="146" width="10" height="10" rx="2.5" stroke="#3fae6a" stroke-width="2.4"/><path d="M80 151l2.5 2.5 5-6" stroke="#3fae6a" stroke-width="2.6"/>
<path d="M94 151h26" stroke="#c9c3b8" stroke-width="3.4"/>
<rect x="78" y="164" width="10" height="10" rx="2.5" stroke="#3fae6a" stroke-width="2.4"/><path d="M80 169l2.5 2.5 5-6" stroke="#3fae6a" stroke-width="2.6"/>
<path d="M94 169h20" stroke="#c9c3b8" stroke-width="3.4"/>
<rect x="78" y="180" width="10" height="10" rx="2.5" stroke="#f08a3c" stroke-width="2.6"/>
<path d="M94 185h24" stroke="#f08a3c" stroke-width="3.6"/>
</g>${paws(s, [[66, 168], [134, 168]])}</g>`,
  // New updates since the summary: a letter with a heart seal.
  letter: (s) => `<g transform="rotate(-5 100 165)">
<rect x="60" y="141" width="80" height="52" rx="7" fill="#000" opacity=".16" transform="translate(0 3)"/>
<rect x="60" y="141" width="80" height="52" rx="7" fill="#fff8ea" stroke="#000" stroke-opacity=".12" stroke-width="1.5"/>
<path d="M62 145l38 27 38-27" fill="none" stroke="#e6d6bd" stroke-width="3" stroke-linejoin="round"/>
<path d="M100 178c-10-6-5-13 0-8 5-5 10 2 0 8" fill="#ff5c7a"/>
<circle cx="132" cy="141" r="9" fill="#ff5c7a" stroke="#fff" stroke-width="2"/>
${paws(s, [[62, 168], [138, 168]])}</g>`,
  // The summary is being written: a notepad and a pencil.
  writing: (s) => `<g transform="rotate(-4 100 165)">
<rect x="64" y="134" width="62" height="62" rx="6" fill="#000" opacity=".16" transform="translate(0 3)"/>
<rect x="64" y="134" width="62" height="62" rx="6" fill="#ffe680"/>
<rect x="64" y="134" width="62" height="10" rx="5" fill="#f2b84b"/>
<g stroke="#c9a440" stroke-width="2.4" stroke-linecap="round"><path d="M72 155h44M72 166h44M72 177h30"/></g>
<path d="M72 155h30" stroke="#4b5bd6" stroke-width="2.8" stroke-linecap="round"/>
</g>
<g transform="rotate(38 130 150)"><rect x="124" y="112" width="12" height="52" rx="2" fill="#ffb23f"/><rect x="124" y="112" width="12" height="8" rx="2" fill="#ff8fa3"/><rect x="124" y="119" width="12" height="4" fill="#c7cbd6"/><path d="M124 164l6 12 6-12z" fill="#f5d6a8"/><path d="M128.5 173l1.5 3 1.5-3z" fill="${INK}"/></g>
${paws(s, [[66, 170], [134, 160]])}`,
  // An afternoon with nothing special: a glass of lemonade.
  lemonade: (s) => `<g transform="rotate(-4 100 165)">
<path d="M114 118l-10 30" stroke="#ff6f91" stroke-width="5" stroke-linecap="round"/>
<path d="M72 138h56l-6 50q-1 7-8 7H86q-7 0-8-7z" fill="#000" opacity=".16" transform="translate(0 3)"/>
<path d="M72 138h56l-6 50q-1 7-8 7H86q-7 0-8-7z" fill="#e8f6ff" opacity=".9"/>
<path d="M75 150h50l-4 38q-1 5-6 5H85q-5 0-6-5z" fill="#ffe36b"/>
<rect x="84" y="156" width="12" height="12" rx="3" fill="#fff" opacity=".6" transform="rotate(14 90 162)"/><rect x="102" y="164" width="11" height="11" rx="3" fill="#fff" opacity=".55" transform="rotate(-10 107 170)"/>
<circle cx="126" cy="140" r="12" fill="#c6e86a" stroke="#8fbf3a" stroke-width="2"/><path d="M126 130v20M116 140h20" stroke="#8fbf3a" stroke-width="1.5"/>
${paws(s, [[68, 168], [132, 168]])}</g>`,
  // An evening with nothing special: a book.
  book: (s) => `<g transform="rotate(-4 100 165)">
<path d="M58 144q21-8 42 2 21-10 42-2v46q-21-8-42 2-21-10-42-2z" fill="#000" opacity=".16" transform="translate(0 3)"/>
<path d="M58 144q21-8 42 2 21-10 42-2v46q-21-8-42 2-21-10-42-2z" fill="#6a5acd"/>
<path d="M62 145q19-6 37 2v42q-18-8-37-2zM101 147q18-8 37-2v42q-19-6-37 2z" fill="#fffaf0"/>
<g stroke="#d8cfc0" stroke-width="2" stroke-linecap="round"><path d="M68 155q12-3 25 1M68 163q12-3 25 1M68 171q12-3 25 1M107 156q12-4 25-1M107 164q12-4 25-1M107 172q12-4 25-1"/></g>
${paws(s, [[60, 168], [140, 168]])}</g>`,
}

/** The face: open eyes as drawn, closed for sleep. */
function sleepy(body: string) {
  return body
    .replace(/<g class="m-eyes">.*?<\/g>/, `<g class="m-eyes" fill="none" stroke="${INK}" stroke-width="3.6" stroke-linecap="round"><path d="M72 101q8 7 16 0"/><path d="M112 101q8 7 16 0"/></g>`)
    .replace(/<path d="M92 112 Q100 120 108 112"[^>]*\/>/, `<ellipse cx="100" cy="116" rx="4" ry="3.2" fill="${INK}" opacity=".85"/>`)
}

function mascot(look: Look, hold: Hold, id: string) {
  if (hold === 'coffee') return drawMascot(look, '', { mug: true, id }).body
  if (hold === 'sleep') {
    // Paws folded low, no sign, and a few z's above the head.
    const body = drawMascot(look, '', { id, hold: (s) => paws(s, [[78, 176], [122, 176]]) }).body
    return sleepy(body) + `<g fill="#fff" font-family="ui-rounded,'SF Pro Rounded',system-ui,sans-serif" font-weight="800"><text x="150" y="62" font-size="20" opacity=".8">z</text><text x="164" y="40" font-size="28">Z</text></g>`
  }
  return drawMascot(look, '', { id, hold: HOLD[hold] }).body
}

export function mood(hour: number, writing: boolean, waiting: boolean, fresh: boolean) {
  const time: Time = hour < 5 || hour >= 22 ? 'night' : hour < 12 ? 'dawn' : hour < 18 ? 'day' : 'dusk'
  const hold: Hold = writing ? 'writing' : waiting ? 'clipboard' : fresh ? 'letter'
    : time === 'night' ? 'sleep' : time === 'dawn' ? 'coffee' : time === 'day' ? 'lemonade' : 'book'
  return { time, hold }
}

export function morning(look: Look | undefined, dark: boolean, { time, hold } = mood(new Date().getHours(), false, false, false)) {
  const P = PALETTES[time]
  const bg = dark ? '#21233f' : time === 'night' ? '#e9ecfb' : time === 'day' ? '#eaf4ff' : '#fff1d9'
  const color = dark ? '#ffffff' : '#412d25'
  // The light theme lightens the top of the sky the way the app does.
  const sky = dark ? P.sky : [time === 'night' ? '#2c3870' : time === 'day' ? '#7fc4f6' : '#8ecaf5', time === 'dusk' ? '#ffd5af' : P.sky[1], P.sky[2], P.sky[3]]
  const s = P.sun
  const dx = s.x - 345
  const moonCut = s.moon ? `<mask id="crescent"><circle cx="${s.x}" cy="${s.y}" r="${s.r + 1}" fill="#fff"/><circle cx="${s.x + 7}" cy="${s.y - 5}" r="${s.r}" fill="#000"/></mask>` : ''
  const extraStars = time === 'night'
    ? `<path d="M150 30h.1M176 52h.1M222 8h.1M240 48h.1M262 30h.1M300 40h.1M330 22h.1M352 8h.1M366 44h.1M408 60h.1M440 50h.1M470 8h.1M500 40h.1M512 20h.1M380 30h.1M455 70h.1" stroke="#fffbe8" stroke-width="1.6" stroke-linecap="round"/>`
    : ''
  const svg = `<svg xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 520 142" aria-hidden="true" fill="none" xmlns="http://www.w3.org/2000/svg">
<defs>
 <linearGradient id="sky" x2="0" y2="1"><stop stop-color="${sky[0]}"/><stop offset=".265" stop-color="${sky[1]}"/><stop offset=".55" stop-color="${sky[2]}"/><stop offset=".72" stop-color="${sky[3]}"/></linearGradient>
 <radialGradient id="light"><stop stop-color="${P.glow[0]}"/><stop offset=".34" stop-color="${P.glow[1]}" stop-opacity=".85"/><stop offset="1" stop-color="${P.glow[2]}" stop-opacity="0"/></radialGradient>
 <linearGradient id="dissolve"><stop stop-color="${bg}"/><stop offset=".27" stop-color="${bg}"/><stop offset=".435" stop-color="${bg}" stop-opacity=".97"/><stop offset=".535" stop-color="${bg}" stop-opacity=".79"/><stop offset=".61" stop-color="${bg}" stop-opacity=".15"/><stop offset=".67" stop-color="${bg}" stop-opacity="0"/></linearGradient>
 <linearGradient id="sea" x2="0" y2="1"><stop stop-color="${P.sea[0]}"/><stop offset=".6" stop-color="${P.sea[1]}"/><stop offset="1" stop-color="${P.sea[2]}"/></linearGradient>
 <linearGradient id="desk" x2="0" y2="1"><stop stop-color="${P.desk[0]}"/><stop offset=".22" stop-color="${P.desk[1]}"/><stop offset=".25" stop-color="${P.desk[2]}"/><stop offset="1" stop-color="${P.desk[3]}"/></linearGradient>
 <linearGradient id="beam" x2="0" y2="1"><stop stop-color="${P.beam[0]}"/><stop offset="1" stop-color="${P.beam[1]}" stop-opacity="0"/></linearGradient>
 <path id="spark" d="M0-3.8Q.2-.3 3.5 0Q.2.3 0 3.8Q-.2.3-3.5 0Q-.2-.3 0-3.8" fill="${P.spark}"/>
 <g id="tree"><path d="M-1 0v-14h2V0" fill="${P.trunk}"/><path d="M0-29Q-3-24-4-10C-4-4 4-4 4-10Q3-24 0-29" fill="currentColor"/><path d="M0-28Q-4-12-2-9Q-3-16 0-28" fill="${P.treeLight}"/></g>
 <g id="house"><path d="M0 0v-21h27V0" fill="currentColor"/><path d="M19 0v-21h8V0" fill="${P.shade}" opacity=".56"/><path d="M-3-21l6-6h20l7 6" fill="${P.roof[0]}"/><path d="M-3-21l6-6h20l-5 6" fill="${P.roof[1]}"/><path d="M0-21h27" stroke="${P.roof[2]}"/><path d="M4-16h2v5H4zm6 0h2v5h-2zm5 0h2v5h-2zm-11 9h2v5H4zm11 0h2v5h-2z" fill="${P.window[0]}"/><path d="M4-16h2v5H4zm11 9h2v5h-2" fill="${P.window[1]}"/><path d="M9 0v-7q1.5-2 3 0v7" fill="${P.window[0] === '#ffcf6a' ? '#2a2f5a' : P.window[0]}"/></g>
 ${moonCut}
</defs>
<path fill="url(#sky)" d="M0 0h520v142H0z"/>
<circle cx="${s.x}" cy="${s.y}" r="95" fill="url(#light)" opacity="${P.glowOpacity}"/>
<circle cx="${s.x}" cy="${s.y}" r="${s.r + 5.5}" fill="${s.halo}" opacity=".32"/>
<circle cx="${s.x}" cy="${s.y}" r="${s.r}" fill="${s.core}"${s.moon ? ' mask="url(#crescent)"' : ''}/>
<g fill="${P.cloud}" opacity="${P.cloudOpacity}">
<path d="M249 43q3-4 13-4 6-7 13-4 10-13 24 1 4-1 10 5 10 0 16 2z"/>
<path d="M370 39q6-4 13-4 5-10 15-7 8-11 20-6 7 1 9 10 10-2 17 4l15 3z"/>
<path d="M463 19q8-1 11-6 6-6 13-3 9-12 21-4 6-3 12-1v14z"/>
<path d="M280 53q8-3 18-3 8-8 17-2 7 0 11 4l16 1zM365 61q8-4 16-4 3-4 9-4t12 4q8-1 16 4z"/>
</g>
<g stroke="${P.cloudLine}" stroke-linecap="round" opacity=".74"><path d="M354 61h19m-41 4h12m-48-18h14m-5-3h26m50-3h25m-2 2h11m66-18h18m-24 3h7"/></g>
${P.birds ? `<g stroke="${dark || time === 'day' ? P.birds : '#9e6956'}" stroke-width="1.45" stroke-linecap="round" stroke-linejoin="round"><path d="M325 28q4-.6 7 3 0-4 5-6M352 19q3 0 4 2.5 1-3 4.5-4M362 35q2.7 0 4 2 2-3 4-3"/></g>` : ''}
<path d="M200 84l35-22 27-4 24 9 18 2 20 7 13 3 11 2 24-7 17 1 24-8 36 7 31-4 40-17v64H200" fill="${P.far}"/>
<path d="M175 89l49-13 12 4 23-8 13-1 4-9 13 3 8 8 14 2 10 5 14 3 12 4 26-9 9 2 24-6 40 6 42-9 32-1v47H175" fill="${P.near}"/>
<path d="M180 92h340v50H180z" fill="url(#sea)"/>
<g transform="translate(${dx} 0)" opacity="${P.beamOpacity}">
<path d="M310 92h65l-17 3 9 2-13 2 9 2-19 2 13 2-2 2 15 2-22 4 16 2-33 10 4-8-7-2 14-4-21-2 20-4-9-3 4-3-17-2 12-2z" fill="url(#beam)"/>
<g stroke="${P.ripple}" stroke-linecap="round" opacity=".88"><path d="M302 99h10m4 0h13m13 3h11m-2 9h7m5 1h6m-50 1h20m-11 7h15m-4 5h10m-3 8h7m-13-37h20m21 0h8m-19 3h7m-21 7h12m-32 2h11m-35-2h10m1 10h8"/></g>
</g>
<g stroke="${P.bridge}" stroke-linejoin="round" fill="none">
 <path d="M266 70q17 7 30-10 34 41 92 1 14 18 35 15" stroke-width="1.4"/>
 <path d="M296 57v39m3-39v39m-3-35h3m-3 4h3m-3 5h3m-3 6h3m-3 8h3m86-26v38m3-38v38m-3-33h3m-3 5h3m-3 5h3m-3 5h3m-3 6h3" stroke-width="1.2"/>
 <path d="M273 85h157" stroke-width="2.4"/><path d="M273 83.3h157" stroke="${P.bridgeLight}" stroke-width="${time === 'night' ? 1.1 : 0.7}"${time === 'night' ? ' stroke-dasharray="1.2 5" stroke-linecap="round"' : ''}/>
 <path d="M304 68v16m6-11v11m6-8v8m6-5v5m6-4v4m6-3v3m6-3v3m6-3v3m6-5v5m6-7v7m6-9v9m6-11v11m6-14v14m6-18v18m12-16v16m5-12v12m6-10v10" stroke-width=".65"/>
</g>
<path d="M165 103l48-15 17 1 19-9 31 1 10 5 6 1 15 5 19 1-28 2-19 8-15 30-80 5M377 92l28-6 22 3 37-14 56-3v32l-44 1-42-9z" fill="${P.land}"/>
<path d="M353 112l2 3 13-1 3-2z" fill="${P.boat}"/><path d="M362 98l-7 13h7zm1 4v9h5z" fill="${P.sail}"/><path d="M359 117h9m-11 2h5" stroke="${P.wake}"/>
<use xlink:href="#tree" transform="translate(257 104) scale(1.7)" color="${P.tree('#584574')}"/><use xlink:href="#tree" transform="translate(270 104) scale(1.17)" color="${P.tree('#604477')}"/>
<use xlink:href="#house" transform="translate(274 112) scale(.8)" color="${P.house('#f4a17d')}"/><use xlink:href="#house" transform="translate(293 118) scale(.82)" color="${P.house('#ffcb8f')}"/>
<use xlink:href="#house" transform="translate(265 128) scale(1.05)" color="${P.house('#c58592')}"/><use xlink:href="#house" transform="translate(312 130) scale(.74)" color="${P.house('#e99876')}"/>
<use xlink:href="#house" transform="translate(288 136) scale(1.05)" color="${P.house('#ebaa80')}"/>
<path d="M344 142H140l30-39 99-2 30 10 15 7 13 2zM353 142l22-20 9 2 20-17 88-8 28-25v68z" fill="${P.fg}"/>
<use xlink:href="#tree" transform="translate(288 140) scale(1.35)" color="${P.tree('#413d61')}"/>
<use xlink:href="#tree" transform="translate(298 141) scale(1.06)" color="${P.tree('#353458')}"/>
<use xlink:href="#tree" transform="translate(370 146) scale(.89)" color="${P.tree('#4c3a65')}"/>
<use xlink:href="#tree" transform="translate(380 146) scale(1.41)" color="${P.tree('#44365b')}"/>
<use xlink:href="#tree" transform="translate(502 125) scale(1.94)" color="${P.tree('#45395d')}"/>
<use xlink:href="#tree" transform="translate(515 128) scale(2.4)" color="${P.tree('#2a2b50')}"/>
<use xlink:href="#house" transform="translate(396 133) scale(1.25)" color="${P.house('#ffbb83')}"/>
<use xlink:href="#house" transform="translate(468 136) scale(1.3)" color="${P.house('#db8770')}"/>
<use xlink:href="#house" transform="translate(313 157) scale(1.24)" color="${P.house('#ae6d76')}"/>
<use xlink:href="#house" transform="translate(253 158) scale(1.85)" color="${P.house('#a56c80')}"/>
<path d="M366 132q10-6 13-1 5-8 17-3l21-2h103v17H352" fill="${P.pier}"/>
<path d="M330 134h190v9H318z" fill="url(#desk)"/>
<ellipse cx="437" cy="133" rx="50" ry="3" fill="${P.deskShadow}" opacity=".65"/>
<path fill="url(#dissolve)" d="M0 0h520v142H0z"/>
<g opacity="${(dark ? 1 : 0.3) * P.stars}">
<use xlink:href="#spark" transform="translate(235 24) scale(.82)"/><use xlink:href="#spark" transform="translate(283 64) scale(.8)"/>
<use xlink:href="#spark" transform="translate(310 13) scale(.62)"/><use xlink:href="#spark" transform="translate(207 112) scale(.68)"/>
<use xlink:href="#spark" transform="translate(484 28) scale(.9)"/><use xlink:href="#spark" transform="translate(392 15) scale(.85)"/>
<path d="M269 13h.1m-15 56h.1m-6 28h.1M201 14h.1m110 13h.1M189 94h.1M292 22h.1m-22 19h.1M125 14h.1M376 23h.1M455 15h.1" stroke="#fff4dd" stroke-width="2" stroke-linecap="round" opacity=".8"/>
${extraStars}
</g>
<g transform="translate(375 7) scale(.615)">${mascot(look ?? UNDECIDED, hold, 'bear')}</g>
</svg>`
  return { bg, color, svg }
}
