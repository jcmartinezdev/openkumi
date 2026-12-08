// Telling what was said on a call apart, by its words: whether two things said are the same, and
// whether what the caller said, or the voice, is a goodbye (calls.ts, "hello and goodbye").

/** What is said, by its letters and digits alone, in whatever language. Marks are kept: in many scripts they are what tells one word from another. */
export const letters = (text: string) => text.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ').trim()

/** Whether two things said are the same, by their letters and digits alone. */
export const same = (a: string, b: string) => letters(a) === letters(b)

/** Goodbyes, and asking for the call to end, in the languages OpenKumi is in and a few more, as `letters` writes them. */
const GOODBYES = [
  'bye', 'bye bye', 'goodbye', 'good bye', 'bye now', 'bye for now', 'see you', 'see you later', 'see ya', 'talk to you later', 'talk later', 'talk soon',
  'talk to you soon', 'see you soon', 'see you tomorrow', 'catch you later', 'take care', 'have a good one', 'have a good day', 'have a nice day', 'good night', 'goodnight',
  'hang up', 'hang up the call', 'hang up the phone', 'you can hang up', 'can you hang up', 'end the call', 'end this call', 'end call', 'you can end the call',
  'adiós', 'adios', 'chao', 'chau', 'hasta luego', 'hasta pronto', 'hasta mañana', 'nos vemos', 'nos hablamos', 'buenas noches', 'cuídate', 'cuelga', 'cuelga la llamada',
  'puedes colgar', 'ya puedes colgar', 'termina la llamada',
  'tschüss', 'tschüs', 'auf wiedersehen', 'bis später', 'bis dann', 'leg auf', 'au revoir', 'bonne nuit', 'ciao', 'arrivederci', 'tchau', 'até logo', 'até mais',
]
/** Saying that is all, which ends a call when it is all that is said. */
const WRAP_UPS = [
  'that s all', 'that is all', 'that s all for now', 'that s it', 'that s it for now', 'nothing else', 'that will be all', 'i m done', 'we re done', 'i have to go', 'i gotta go', 'gotta go',
  'eso es todo', 'eso es todo por ahora', 'nada más', 'nada mas', 'me tengo que ir', 'das war s', 'das wär s',
]
/** What goes with a goodbye and asks for nothing. */
const COURTESIES = [
  'ok', 'okay', 'alright', 'all right', 'right', 'great', 'perfect', 'cool', 'good', 'very good', 'sounds good', 'thanks', 'thank you', 'thanks a lot', 'thank you very much',
  'thanks so much', 'many thanks', 'cheers', 'no', 'nope', 'yes', 'yeah', 'sure', 'well', 'so', 'then', 'now', 'for now', 'please', 'and',
  'can you', 'could you', 'would you', 'will you', 'you can', 'por favor', 'puedes', 'podrías', 'podrias',
  'vale', 'bueno', 'perfecto', 'genial', 'gracias', 'muchas gracias', 'listo', 'bien', 'muy bien', 'sí', 'si', 'entonces', 'pues', 'y', 'danke', 'gut', 'merci', 'grazie', 'obrigado', 'obrigada',
]
type Kind = 'bye' | 'done' | ''
const PHRASES = [
  ...GOODBYES.map((words) => ({ words, kind: 'bye' as Kind })),
  ...WRAP_UPS.map((words) => ({ words, kind: 'done' as Kind })),
  ...COURTESIES.map((words) => ({ words, kind: '' as Kind })),
]
  // The longest first: "bye for now" before "bye".
  .sort((a, b) => b.words.length - a.words.length)

/** What a part of what was said is, when it is nothing but goodbyes and courtesies: 'bye' with a goodbye in it, 'done' with only a wrap-up, '' with neither; null when there is more to it. */
function politely(part: string): Kind | null {
  let left = part
  let kind: Kind = ''
  while (left) {
    const phrase = PHRASES.find(({ words }) => left === words || left.startsWith(`${words} `))
    if (!phrase) return null
    if (phrase.kind === 'bye' || !kind) kind = phrase.kind
    left = left.slice(phrase.words.length).trim()
  }
  return kind
}

/** Where what was said is split into parts: at stops, at words that put one thing after another, and at an "and" before asking to hang up. */
const SPLIT =
  /[.,;:!?¡¿…\n]+|\s(?:and then|then|y luego|y después)\s|\s(?:and|y)\s(?=(?:(?:please|por favor)\s+)?(?:hang up|end (?:the |this )?call|cuelga|colgar|termina la llamada)(?:\s+(?:the call|this call|la llamada|now|ya|ahora|please|por favor))*[^\p{L}]*$)/iu

/**
 * Whether what the caller said (and the voice handed over) is a goodbye: `ends` when it ends with
 * one, set apart from what comes before it by a stop or an "and then" (the call is to end), `only` when
 * that is all there is to it (nothing is asked of the bot). The bot's name, said with it, is part
 * of the goodbye.
 */
export function goodbye(said: string, name: string): { ends: boolean; only: boolean } {
  // The name first, word by word whatever is between them ("Night-Owl"), and before what was said is split: it may have a "then" in it.
  const words = letters(name).split(' ').filter(Boolean)
  const named = words.length ? new RegExp(`(?<![\\p{L}\\p{M}\\p{N}])${words.join('[^\\p{L}\\p{M}\\p{N}]+')}(?![\\p{L}\\p{M}\\p{N}])`, 'giu') : null
  const parts = (named ? said.normalize('NFKC').replace(named, ' ') : said)
    // "…and then hang up" sets a goodbye apart as a stop does. A bare "and" only before asking to hang up, at the end: not in "the words hello and goodbye".
    .split(SPLIT)
    .map(letters)
    .filter(Boolean)
  let ends = false
  let wrapped = false
  let left = parts.length
  for (; left > 0; left--) {
    const kind = politely(parts[left - 1])
    if (kind === null) break
    ends ||= kind === 'bye'
    wrapped ||= kind === 'done'
  }
  // "That's all" ends a call alone; after a request it only says that the request is all.
  return { ends: ends || (wrapped && left === 0), only: left === 0 && (ends || wrapped) }
}

/** How the voice says it is hanging up, besides a goodbye. */
const HANGING_UP = ['hanging up', 'i ll hang up', 'i will hang up', 'cuelgo', 'colgando', 'voy a colgar']

/** Whether there is a goodbye anywhere in what was said ("Bye, thanks for calling!"), as the voice answers one. */
export function saysGoodbye(said: string): boolean {
  const words = ` ${letters(said)} `
  return [...GOODBYES, ...HANGING_UP].some((phrase) => words.includes(` ${phrase} `))
}
