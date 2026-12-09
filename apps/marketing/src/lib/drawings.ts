// The things drawn on a guide's card in /guides, in the site's look: an ink outline, the mascots'
// colours, a hard shadow. A guide names three in its `card.things` (content/WRITING.md). `tag` and
// `calendar` carry a few words after a colon: `tag:EU 42`, `calendar:24`.
// Each is drawn in a 100 × 100 box, outlined by the <svg> it is put in (components/Drawing.astro).

/** The most a tag or a calendar can say and still fit. */
export const MOST_WORDS = 6

const escape = (text: string) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
/** Words in the display face, at a size that fits the box they are in. */
const words = (text: string, x: number, y: number, size: number) =>
  `<text x="${x}" y="${y}" text-anchor="middle" font-family="Bricolage Grotesque Variable, Inter Variable, sans-serif" font-weight="800" font-size="${size}" letter-spacing="-0.5" fill="var(--ink)" stroke="none">${escape(text)}</text>`
const fit = (text: string) => (text.length <= 3 ? 26 : text.length <= 5 ? 18 : 14)

const DRAWINGS: Record<string, (text: string) => string> = {
  laptop: () =>
    '<rect x="18" y="20" width="64" height="46" rx="6" fill="#fff"/><rect x="25" y="27" width="50" height="32" rx="3" fill="var(--sky-soft)" stroke="none"/><path d="M33 38h26M33 46h18" stroke-width="3.5"/><path d="M6 70h88l-7 10H13z" fill="var(--cloud)"/>',
  phone: () =>
    '<rect x="30" y="8" width="40" height="84" rx="10" fill="#fff"/><rect x="35.5" y="17" width="29" height="66" rx="4" fill="var(--peri-soft)" stroke="none"/><rect x="44" y="12" width="12" height="3.5" rx="1.75" fill="var(--ink)" stroke="none"/><path d="M40 30h20M40 38h13" stroke-width="3.5"/>',
  computer: () =>
    '<path d="M42 70h16l3 14H39z" fill="var(--cloud)"/><path d="M30 86h40" stroke-width="5"/><rect x="8" y="14" width="84" height="58" rx="8" fill="#fff"/><rect x="15" y="21" width="70" height="40" rx="3" fill="var(--mint-soft)" stroke="none"/><circle cx="50" cy="66.5" r="2" fill="var(--ink)" stroke="none"/><path d="M24 33h30M24 41h20M24 49h26" stroke-width="3.5"/>',
  gift: () =>
    '<rect x="18" y="42" width="64" height="44" rx="4" fill="var(--berry)"/><rect x="12" y="30" width="76" height="16" rx="4" fill="var(--berry)"/><rect x="44" y="30" width="12" height="56" fill="var(--lemon)"/><path d="M50 30c-6-14-22-18-24-9-1 6 12 9 24 9zM50 30c6-14 22-18 24-9 1 6-12 9-24 9z" fill="var(--lemon)"/>',
  calendar: (text) =>
    `<rect x="14" y="18" width="72" height="70" rx="9" fill="#fff"/><path d="M14 27a9 9 0 0 1 9-9h54a9 9 0 0 1 9 9v13H14z" fill="var(--orange)"/><path d="M32 10v14M68 10v14"/>${words(text, 50, 76, fit(text) + 6)}`,
  car: () =>
    '<path d="M8 66V54l12-5 11-15h36l13 15 12 5v12z" fill="var(--sky)"/><path d="M35 38h28l8 11H28z" fill="#fff"/><circle cx="28" cy="67" r="9" fill="var(--ink)"/><circle cx="72" cy="67" r="9" fill="var(--ink)"/><circle cx="28" cy="67" r="3" fill="#fff" stroke="none"/><circle cx="72" cy="67" r="3" fill="#fff" stroke="none"/>',
  sneaker: () =>
    '<path d="M8 66c0-14 5-26 12-30l15-2c4 10 14 15 25 15l20 4c9 2 13 6 13 13z" fill="var(--tang)"/><path d="M8 66h85v6a5 5 0 0 1-5 5H13a5 5 0 0 1-5-5z" fill="#fff"/><path d="M38 42l7-7M46 45l7-7M54 47l7-7" stroke-width="3.5"/><path d="M70 56h14" stroke-width="3.5"/>',
  cart: () =>
    '<path d="M24 30h66l-9 34H32z" fill="var(--lemon)"/><path d="M6 18h13l13 46h48" fill="none"/><path d="M42 30l3 34M60 30l-1 34" stroke-width="3"/><circle cx="38" cy="80" r="7" fill="#fff"/><circle cx="74" cy="80" r="7" fill="#fff"/>',
  tag: (text) =>
    `<path d="M12 28h60l22 22-22 22H12a6 6 0 0 1-6-6V34a6 6 0 0 1 6-6z" fill="var(--lemon)"/><circle cx="80" cy="50" r="4" fill="#fff"/>${words(text, 39, 50 + fit(text) * 0.36, fit(text))}`,
  envelope: () => '<rect x="8" y="22" width="84" height="58" rx="7" fill="#fff"/><path d="M11 27l39 29 39-29" fill="none"/>',
  video: () => '<rect x="8" y="20" width="84" height="60" rx="16" fill="#ff5a5f"/><path d="M42 36l24 14-24 14z" fill="#fff"/>',
  sun: () => '<circle cx="50" cy="50" r="20" fill="var(--lemon)"/><path d="M50 10v11M50 79v11M10 50h11M79 50h11M22 22l8 8M70 70l8 8M78 22l-8 8M30 70l-8 8"/>',
  house: () =>
    '<path d="M12 48 50 16l38 32v38H12z" fill="var(--mint)"/><rect x="40" y="58" width="20" height="28" rx="2" fill="#fff"/><rect x="20" y="54" width="12" height="12" rx="2" fill="#fff"/><rect x="68" y="54" width="12" height="12" rx="2" fill="#fff"/>',
  chip: () =>
    '<path d="M36 12v14M50 12v14M64 12v14M36 74v14M50 74v14M64 74v14M12 36h14M12 50h14M12 64h14M74 36h14M74 50h14M74 64h14"/><rect x="24" y="24" width="52" height="52" rx="9" fill="var(--peri)"/><rect x="37" y="37" width="26" height="26" rx="5" fill="#fff"/>',
}

/** The drawings that carry words after a colon. */
const WITH_WORDS = ['tag', 'calendar']

export const DRAWING_NAMES = Object.keys(DRAWINGS)

/** What is wrong with a thing a guide names, or null when it can be drawn. */
export function thingProblem(thing: string): string | null {
  const [name = '', text] = splitThing(thing)
  if (!Object.hasOwn(DRAWINGS, name)) return `there is no drawing called "${name}". There are: ${DRAWING_NAMES.join(', ')}`
  if (WITH_WORDS.includes(name) && !text) return `"${name}" needs its words after a colon, as in ${name}:${name === 'tag' ? 'EU 42' : '24'}`
  if (!WITH_WORDS.includes(name) && text !== undefined) return `"${name}" carries no words: only ${WITH_WORDS.join(' and ')} do`
  if (text && text.length > MOST_WORDS) return `"${text}" is too long to fit on the ${name}: ${MOST_WORDS} characters at most`
  return null
}

const splitThing = (thing: string): [string, string | undefined] => {
  const at = thing.indexOf(':')
  return at < 0 ? [thing, undefined] : [thing.slice(0, at), thing.slice(at + 1)]
}

/** The inside of the drawing's <svg>. */
export function drawing(thing: string): string {
  const problem = thingProblem(thing)
  if (problem) throw new Error(`Drawing ${thing}: ${problem}.`)
  const [name, text = ''] = splitThing(thing)
  return DRAWINGS[name]!(text)
}
