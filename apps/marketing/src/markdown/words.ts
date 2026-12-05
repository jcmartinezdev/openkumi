// Words the article's boxes and its plain versions both say.

const WHERE: Record<string, string> = { computer: 'the computer', iphone: 'the iPhone', car: 'the car', server: 'the server', bots: 'every bot' }

/** "the computer and the iPhone", from `['computer', 'iphone']`. */
export function whereList(on: string[]): string {
  const names = on.map((key) => WHERE[key] ?? key)
  return names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`
}
