// Today’s skyline, shared between Chromium and Skia. The mascot wears the main
// assistant’s own look. The left edge fades into the solid colour behind the greeting.
import type { Look } from '@openkumi/shared'
import { drawMascot, UNDECIDED } from './mascot'

export function morning(look: Look | undefined, dark: boolean) {
  const bg = dark ? '#21233f' : '#fff1d9'
  const color = dark ? '#ffffff' : '#412d25'
  const { body } = drawMascot(look ?? UNDECIDED, '', { mug: true, id: 'morning-bear' })
  const svg = `<svg xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 520 142" aria-hidden="true" fill="none" xmlns="http://www.w3.org/2000/svg">
<defs>
 <linearGradient id="sky" x2="0" y2="1"><stop stop-color="${dark ? '#50598e' : '#8ecaf5'}"/><stop offset=".265" stop-color="${dark ? '#c88a9a' : '#ffd5af'}"/><stop offset=".55" stop-color="#ffbf86"/><stop offset=".72" stop-color="#ffe4ac"/></linearGradient>
 <radialGradient id="light"><stop stop-color="#ffe796"/><stop offset=".34" stop-color="#ffb05b" stop-opacity=".85"/><stop offset="1" stop-color="#ff9c6a" stop-opacity="0"/></radialGradient>
 <linearGradient id="dissolve"><stop stop-color="${bg}"/><stop offset=".27" stop-color="${bg}"/><stop offset=".435" stop-color="${bg}" stop-opacity=".97"/><stop offset=".535" stop-color="${bg}" stop-opacity=".79"/><stop offset=".61" stop-color="${bg}" stop-opacity=".15"/><stop offset=".67" stop-color="${bg}" stop-opacity="0"/></linearGradient>
 <linearGradient id="sea" x2="0" y2="1"><stop stop-color="#f8a88a"/><stop offset=".6" stop-color="#987ab0"/><stop offset="1" stop-color="#4c5791"/></linearGradient>
 <linearGradient id="desk" x2="0" y2="1"><stop stop-color="#f8ac81"/><stop offset=".22" stop-color="#cb7a62"/><stop offset=".25" stop-color="#925060"/><stop offset="1" stop-color="#492e54"/></linearGradient>
 <linearGradient id="beam" x2="0" y2="1"><stop stop-color="#ffffc2"/><stop offset="1" stop-color="#ffd896" stop-opacity="0"/></linearGradient>
 <path id="spark" d="M0-3.8Q.2-.3 3.5 0Q.2.3 0 3.8Q-.2.3-3.5 0Q-.2-.3 0-3.8" fill="#fff6dc"/>
 <g id="tree"><path d="M-1 0v-14h2V0" fill="#463559"/><path d="M0-29Q-3-24-4-10C-4-4 4-4 4-10Q3-24 0-29" fill="currentColor"/><path d="M0-28Q-4-12-2-9Q-3-16 0-28" fill="#df9a85"/></g>
 <g id="house"><path d="M0 0v-21h27V0" fill="currentColor"/><path d="M19 0v-21h8V0" fill="#613e65" opacity=".56"/><path d="M-3-21l6-6h20l7 6" fill="#9a4851"/><path d="M-3-21l6-6h20l-5 6" fill="#e47754"/><path d="M0-21h27" stroke="#923e4e"/><path d="M4-16h2v5H4zm6 0h2v5h-2zm5 0h2v5h-2zm-11 9h2v5H4zm11 0h2v5h-2z" fill="#553651"/><path d="M4-16h2v5H4zm11 9h2v5h-2" fill="#ffeea2"/><path d="M9 0v-7q1.5-2 3 0v7" fill="#553651"/></g>
</defs>
<path fill="url(#sky)" d="M0 0h520v142H0z"/>
<circle cx="345" cy="72" r="95" fill="url(#light)"/>
<circle cx="345" cy="72" r="28" fill="#ffda91" opacity=".32"/>
<circle cx="345" cy="72" r="22.5" fill="#fff7bf"/>
<g fill="#ffddb8" opacity=".75">
<path d="M249 43q3-4 13-4 6-7 13-4 10-13 24 1 4-1 10 5 10 0 16 2z"/>
<path d="M370 39q6-4 13-4 5-10 15-7 8-11 20-6 7 1 9 10 10-2 17 4l15 3z"/>
<path d="M463 19q8-1 11-6 6-6 13-3 9-12 21-4 6-3 12-1v14z"/>
<path d="M280 53q8-3 18-3 8-8 17-2 7 0 11 4l16 1zM365 61q8-4 16-4 3-4 9-4t12 4q8-1 16 4z"/>
</g>
<g stroke="#ffedd0" stroke-linecap="round" opacity=".74"><path d="M354 61h19m-41 4h12m-48-18h14m-5-3h26m50-3h25m-2 2h11m66-18h18m-24 3h7"/></g>
<g stroke="${dark ? '#5d425d' : '#9e6956'}" stroke-width="1.45" stroke-linecap="round" stroke-linejoin="round"><path d="M325 28q4-.6 7 3 0-4 5-6M352 19q3 0 4 2.5 1-3 4.5-4M362 35q2.7 0 4 2 2-3 4-3"/></g>
<path d="M200 84l35-22 27-4 24 9 18 2 20 7 13 3 11 2 24-7 17 1 24-8 36 7 31-4 40-17v64H200" fill="#e18a7f"/>
<path d="M175 89l49-13 12 4 23-8 13-1 4-9 13 3 8 8 14 2 10 5 14 3 12 4 26-9 9 2 24-6 40 6 42-9 32-1v47H175" fill="#ae6982"/>
<path d="M180 92h340v50H180z" fill="url(#sea)"/>
<path d="M310 92h65l-17 3 9 2-13 2 9 2-19 2 13 2-2 2 15 2-22 4 16 2-33 10 4-8-7-2 14-4-21-2 20-4-9-3 4-3-17-2 12-2z" fill="url(#beam)"/>
<g stroke="#ffe0a9" stroke-linecap="round" opacity=".88"><path d="M302 99h10m4 0h13m13 3h11m-2 9h7m5 1h6m-50 1h20m-11 7h15m-4 5h10m-3 8h7m-13-37h20m21 0h8m-19 3h7m-21 7h12m-32 2h11m-35-2h10m1 10h8"/></g>
<g stroke="#965264" stroke-linejoin="round" fill="none">
 <path d="M266 70q17 7 30-10 34 41 92 1 14 18 35 15" stroke-width="1.4"/>
 <path d="M296 57v39m3-39v39m-3-35h3m-3 4h3m-3 5h3m-3 6h3m-3 8h3m86-26v38m3-38v38m-3-33h3m-3 5h3m-3 5h3m-3 5h3m-3 6h3" stroke-width="1.2"/>
 <path d="M273 85h157" stroke-width="2.4"/><path d="M273 83.3h157" stroke="#ffe3a5" stroke-width=".7"/>
 <path d="M304 68v16m6-11v11m6-8v8m6-5v5m6-4v4m6-3v3m6-3v3m6-3v3m6-5v5m6-7v7m6-9v9m6-11v11m6-14v14m6-18v18m12-16v16m5-12v12m6-10v10" stroke-width=".65"/>
</g>
<path d="M165 103l48-15 17 1 19-9 31 1 10 5 6 1 15 5 19 1-28 2-19 8-15 30-80 5M377 92l28-6 22 3 37-14 56-3v32l-44 1-42-9z" fill="#7f5981"/>
<path d="M353 112l2 3 13-1 3-2z" fill="#735572"/><path d="M362 98l-7 13h7zm1 4v9h5z" fill="#fff3cd"/><path d="M359 117h9m-11 2h5" stroke="#fdd1af"/>
<use xlink:href="#tree" transform="translate(257 104) scale(1.7)" color="#584574"/><use xlink:href="#tree" transform="translate(270 104) scale(1.17)" color="#604477"/>
<use xlink:href="#house" transform="translate(274 112) scale(.8)" color="#f4a17d"/><use xlink:href="#house" transform="translate(293 118) scale(.82)" color="#ffcb8f"/>
<use xlink:href="#house" transform="translate(265 128) scale(1.05)" color="#c58592"/><use xlink:href="#house" transform="translate(312 130) scale(.74)" color="#e99876"/>
<use xlink:href="#house" transform="translate(288 136) scale(1.05)" color="#ebaa80"/>
<path d="M344 142H140l30-39 99-2 30 10 15 7 13 2zM353 142l22-20 9 2 20-17 88-8 28-25v68z" fill="#51426b"/>
<use xlink:href="#tree" transform="translate(288 140) scale(1.35)" color="#413d61"/>
<use xlink:href="#tree" transform="translate(298 141) scale(1.06)" color="#353458"/>
<use xlink:href="#tree" transform="translate(370 146) scale(.89)" color="#4c3a65"/>
<use xlink:href="#tree" transform="translate(380 146) scale(1.41)" color="#44365b"/>
<use xlink:href="#tree" transform="translate(502 125) scale(1.94)" color="#45395d"/>
<use xlink:href="#tree" transform="translate(515 128) scale(2.4)" color="#2a2b50"/>
<use xlink:href="#house" transform="translate(396 133) scale(1.25)" color="#ffbb83"/>
<use xlink:href="#house" transform="translate(468 136) scale(1.3)" color="#db8770"/>
<use xlink:href="#house" transform="translate(313 157) scale(1.24)" color="#ae6d76"/>
<use xlink:href="#house" transform="translate(253 158) scale(1.85)" color="#a56c80"/>
<path d="M366 132q10-6 13-1 5-8 17-3l21-2h103v17H352" fill="#2b2744"/>
<path d="M330 134h190v9H318z" fill="url(#desk)"/>
<ellipse cx="437" cy="133" rx="50" ry="3" fill="#3a233a" opacity=".65"/>
<path fill="url(#dissolve)" d="M0 0h520v142H0z"/>
<g opacity="${dark ? 1 : 0.3}">
<use xlink:href="#spark" transform="translate(235 24) scale(.82)"/><use xlink:href="#spark" transform="translate(283 64) scale(.8)"/>
<use xlink:href="#spark" transform="translate(310 13) scale(.62)"/><use xlink:href="#spark" transform="translate(207 112) scale(.68)"/>
<use xlink:href="#spark" transform="translate(484 28) scale(.9)"/><use xlink:href="#spark" transform="translate(392 15) scale(.85)"/>
<path d="M269 13h.1m-15 56h.1m-6 28h.1M201 14h.1m110 13h.1M189 94h.1M292 22h.1m-22 19h.1M125 14h.1M376 23h.1M455 15h.1" stroke="#fff4dd" stroke-width="2" stroke-linecap="round" opacity=".8"/>
</g>
<g transform="translate(375 7) scale(.615)">${body}</g>
</svg>`
  return { bg, color, svg }
}
