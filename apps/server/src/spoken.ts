// Telling what was said on a call apart, by its words: whether two things said are the same, and
// whether what the caller said, or the voice, is a goodbye (calls.ts, "hello and goodbye").

/** What is said, by its letters and digits alone, in whatever language. Marks are kept: in many scripts they are what tells one word from another. */
export const letters = (text: string) => text.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ').trim()

/** Whether two things said are the same, by their letters and digits alone. */
export const same = (a: string, b: string) => letters(a) === letters(b)

/** Asking for the call to end, as `letters` writes it. */
const HANG_UPS = [
  'hang up', 'hang up the call', 'hang up the phone', 'you can hang up', 'can you hang up', 'end the call', 'end this call', 'end call', 'you can end the call',
  'cuelga', 'cuelga la llamada', 'colgar', 'puedes colgar', 'ya puedes colgar', 'termina la llamada',
  'leg auf', 'leg jetzt auf', 'leg bitte auf', 'auflegen', 'beende den anruf', 'beende bitte den anruf', 'beende das gespräch', 'anruf beenden', 'gespräch beenden', 'den anruf beenden', 'das gespräch beenden',
  'raccroche', 'raccrochez', 'raccrocher', 'termine l appel', 'terminez l appel', 'terminer l appel', 'mets fin à l appel', 'mettez fin à l appel', 'mettre fin à l appel',
  'coupe l appel', 'coupez l appel', 'couper l appel',
  // Not "desliga" alone: it is as much "turn it off" (the lights, the TV) as "hang up".
  'encerra a chamada', 'encerre a chamada', 'encerrar a chamada', 'encerra a ligação', 'encerre a ligação', 'encerrar a ligação', 'termina a chamada', 'termine a chamada',
  'terminar a chamada', 'termina a ligação', 'termine a ligação', 'terminar a ligação',
  'desliga a chamada', 'desligue a chamada', 'desligar a chamada', 'desliga a ligação', 'desligue a ligação', 'desligar a ligação', 'desliga o telefone', 'desligue o telefone',
]
/**
 * Goodbyes, and asking for the call to end, in the languages OpenKumi is in and a few more. Not
 * "bis morgen", "à demain" or "até amanhã": alone, each is as often the answer to "until when?" or
 * "to when?" as a goodbye; with one, it is a courtesy (below). Nor "salut", "boa noite" or
 * "bonsoir", which are as often a hello.
 */
const GOODBYES = [
  'bye', 'bye bye', 'goodbye', 'good bye', 'bye now', 'bye for now', 'see you', 'see you later', 'see ya', 'talk to you later', 'talk later', 'talk soon',
  'talk to you soon', 'see you soon', 'see you tomorrow', 'catch you later', 'take care', 'have a good one', 'have a good day', 'have a nice day', 'good night', 'goodnight',
  'adiós', 'adios', 'chao', 'chau', 'hasta luego', 'hasta pronto', 'hasta mañana', 'nos vemos', 'nos hablamos', 'buenas noches', 'cuídate',
  'tschüss', 'tschüs', 'tschau', 'auf wiedersehen', 'auf wiederhören', 'bis später', 'bis dann', 'bis bald', 'bis gleich', 'gute nacht', 'mach s gut', 'machs gut',
  'schönen tag noch', 'schönen abend noch', 'einen schönen tag', 'einen schönen abend',
  'au revoir', 'bonne nuit', 'à bientôt', 'à plus', 'à plus tard', 'à la prochaine', 'à tout à l heure', 'bonne journée', 'bonne soirée', 'bonne fin de journée', 'adieu', 'tchao',
  'tchau', 'tchau tchau', 'tchauzinho', 'até logo', 'até mais', 'até mais tarde', 'até breve', 'até a próxima', 'até depois', 'a gente se fala', 'a gente se vê', 'falamos depois',
  'fica com deus', 'fique com deus', 'se cuida', 'cuide se', 'tenha um bom dia', 'tenha uma boa tarde', 'tenha uma boa noite', 'bom descanso',
  'ciao', 'arrivederci',
  ...HANG_UPS,
]
/** Saying that is all, which ends a call when it is all that is said. */
const WRAP_UPS = [
  'that s all', 'that is all', 'that s all for now', 'that s it', 'that s it for now', 'nothing else', 'that will be all', 'i m done', 'we re done', 'i have to go', 'i gotta go', 'gotta go',
  'eso es todo', 'eso es todo por ahora', 'nada más', 'nada mas', 'me tengo que ir',
  'das war s', 'das wars', 'das wär s', 'das wärs', 'das war s fürs erste', 'das ist alles', 'das wäre alles', 'sonst nichts', 'nichts weiter', 'ich muss los', 'ich muss jetzt los',
  'c est tout', 'c est tout pour l instant', 'c est tout pour moi', 'ce sera tout', 'rien d autre', 'rien de plus', 'je dois y aller', 'il faut que j y aille', 'je dois filer', 'j ai fini',
  'é só isso', 'só isso', 'era só isso', 'por enquanto é só', 'por hoje é só', 'mais nada', 'nada mais', 'tenho que ir', 'preciso ir',
]
/** What goes with a goodbye and asks for nothing. */
const COURTESIES = [
  'ok', 'okay', 'alright', 'all right', 'right', 'great', 'perfect', 'cool', 'good', 'very good', 'sounds good', 'thanks', 'thank you', 'thanks a lot', 'thank you very much',
  'thanks so much', 'many thanks', 'cheers', 'no', 'nope', 'yes', 'yeah', 'sure', 'well', 'so', 'then', 'now', 'for now', 'please', 'and',
  'can you', 'could you', 'would you', 'will you', 'you can', 'por favor', 'puedes', 'podrías', 'podrias',
  'vale', 'bueno', 'perfecto', 'genial', 'gracias', 'muchas gracias', 'listo', 'bien', 'muy bien', 'sí', 'si', 'entonces', 'pues', 'y', 'ya', 'ahora',
  'danke', 'danke schön', 'dankeschön', 'danke sehr', 'vielen dank', 'gut', 'sehr gut', 'alles klar', 'super', 'prima', 'perfekt', 'toll', 'genau', 'ja', 'nein', 'bitte',
  'und', 'dann', 'also', 'jetzt', 'na gut', 'kannst du', 'könntest du', 'du kannst', 'bis morgen',
  'merci', 'merci beaucoup', 'merci bien', 'merci encore', 'd accord', 'parfait', 'génial', 'très bien', 'bon', 'oui', 'non', 'ouais', 'alors', 'donc', 'et', 'maintenant',
  'bon ben', 's il te plaît', 's il vous plaît', 'tu peux', 'vous pouvez', 'peux tu', 'pouvez vous', 'tu pourrais', 'vous pourriez', 'pourrais tu', 'pourriez vous',
  'c est bon', 'ça marche', 'entendu', 'voilà', 'impeccable', 'nickel', 'bisous', 'bises', 'bonsoir', 'à demain',
  'obrigado', 'obrigada', 'muito obrigado', 'muito obrigada', 'valeu', 'beleza', 'tá', 'tá bom', 'tá bem', 'certo', 'perfeito', 'ótimo', 'legal', 'show', 'sim', 'não',
  'então', 'agora', 'e', 'já', 'pode', 'você pode', 'já pode', 'poderia', 'você poderia', 'consegue', 'você consegue', 'bom', 'bem', 'muito bem', 'tudo bem', 'tudo certo',
  'combinado', 'fechado', 'beijo', 'beijos', 'um beijo', 'abraço', 'abraços', 'um abraço', 'bom dia', 'boa tarde', 'boa noite', 'até amanhã',
  'grazie',
]
type Kind = 'bye' | 'done' | ''
const PHRASES = [
  ...GOODBYES.map((words) => ({ words, kind: 'bye' as Kind, hangUp: HANG_UPS.includes(words) })),
  ...WRAP_UPS.map((words) => ({ words, kind: 'done' as Kind, hangUp: false })),
  ...COURTESIES.map((words) => ({ words, kind: '' as Kind, hangUp: false })),
]
  // The longest first: "bye for now" before "bye".
  .sort((a, b) => b.words.length - a.words.length)

/** Portuguese says "no" before the verb: "não desligue", "não pode desligar" ask the call to go on. */
const NOT = ['não', 'nao']

/** What a part of what was said is, when it is nothing but goodbyes and courtesies: 'bye' with a goodbye in it, 'done' with only a wrap-up, '' with neither; null when there is more to it. */
function politely(part: string): Kind | null {
  let left = part
  let kind: Kind = ''
  let negated = false
  while (left) {
    const phrase = PHRASES.find(({ words }) => left === words || left.startsWith(`${words} `))
    if (!phrase || (phrase.hangUp && negated)) return null
    negated ||= NOT.includes(phrase.words)
    if (phrase.kind === 'bye' || !kind) kind = phrase.kind
    left = left.slice(phrase.words.length).trim()
  }
  return kind
}

/** Whether a part of what was said asks for the call to end, with nothing but courtesies besides: "hang up the phone", "cuelga ya". */
function asksToHangUp(part: string): boolean {
  let left = part
  let asked = false
  let negated = false
  while (left) {
    const phrase = PHRASES.find(({ words, kind, hangUp }) => (hangUp || kind === '') && (left === words || left.startsWith(`${words} `)))
    if (!phrase || (phrase.hangUp && negated)) return false
    negated ||= NOT.includes(phrase.words)
    asked ||= phrase.hangUp
    left = left.slice(phrase.words.length).trim()
  }
  return asked
}

/** Words that join asking to hang up to the end of a request: "check my calendar and hang up". A goodbye they join is not one: "the words hello and goodbye". */
const JOINS = ['and', 'y', 'luego', 'und', 'et', 'puis', 'e', 'depois']

/** Whether a request ends with asking for the call to end, joined to it. */
function joinedHangUp(part: string): boolean {
  const words = part.split(' ')
  // A "não" before the join says no to what follows it too: "não precisa parar tudo e desligar a ligação".
  return words.some((word, i) => i > 0 && JOINS.includes(word) && !words.slice(0, i).some((w) => NOT.includes(w)) && asksToHangUp(words.slice(i + 1).join(' ')))
}

/**
 * Where what was said is split into parts: at stops, and at words that put one thing after another
 * ("and then hang up"). Not Portuguese "e depois": a "não" before it says no to what follows too
 * ("não precisa parar tudo e depois desligar"), which the joins (JOINS) keep in sight.
 */
const SPLIT = /[.,;:!?¡¿…\n]+|\s(?:and then|then|y luego|y después|und dann|und danach|et puis|et ensuite)\s/i

/**
 * Whether what the caller said (and the voice handed over) is a goodbye: `ends` when it ends with
 * one, set apart from what comes before it by a stop or an "and then", or asking to hang up joined to a request with "and" (the call is to end), `only` when
 * that is all there is to it (nothing is asked of the bot). The bot's name, said with it, is part
 * of the goodbye.
 */
export function goodbye(said: string, name: string): { ends: boolean; only: boolean } {
  // The name first, word by word whatever is between them ("Night-Owl"), and before what was said is split: it may have a "then" in it.
  const words = letters(name).split(' ').filter(Boolean)
  const named = words.length ? new RegExp(`(?<![\\p{L}\\p{M}\\p{N}])${words.join('[^\\p{L}\\p{M}\\p{N}]+')}(?![\\p{L}\\p{M}\\p{N}])`, 'giu') : null
  const parts = (named ? said.normalize('NFKC').replace(named, ' ') : said)
    .split(SPLIT)
    .map(letters)
    .filter(Boolean)
  let ends = false
  let wrapped = false
  let left = parts.length
  for (; left > 0; left--) {
    const kind = politely(parts[left - 1])
    if (kind === null) {
      ends ||= joinedHangUp(parts[left - 1])
      break
    }
    ends ||= kind === 'bye'
    wrapped ||= kind === 'done'
  }
  // "That's all" ends a call alone; after a request it only says that the request is all.
  return { ends: ends || (wrapped && left === 0), only: left === 0 && (ends || wrapped) }
}

/** How the voice says it is hanging up, besides a goodbye. */
const HANGING_UP = [
  'hanging up', 'i ll hang up', 'i will hang up', 'cuelgo', 'colgando', 'voy a colgar', 'ich lege auf', 'ich leg auf', 'ich lege jetzt auf',
  'je raccroche', 'je vais raccrocher', 'vou desligar', 'desligando', 'vou encerrar a chamada', 'encerrando a chamada',
]

/** Whether there is a goodbye anywhere in what was said ("Bye, thanks for calling!"), as the voice answers one. */
export function saysGoodbye(said: string): boolean {
  const words = ` ${letters(said)} `
  return [...GOODBYES, ...HANGING_UP].some((phrase) => words.includes(` ${phrase} `))
}
