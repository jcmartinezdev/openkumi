// What a comparison's page and its Markdown version both need: its table, with OpenKumi's side
// taken from content/compare/openkumi.yml.
import { getCollection } from 'astro:content'
import type { Comparison } from './articles'

export interface Row {
  label: string
  openkumi: string
  rival: string
}

/** The table of a comparison with one other app, a row per topic it names. */
export async function rows(page: Comparison): Promise<Row[]> {
  const facts = new Map((await getCollection('facts')).map((fact) => [fact.id, fact.data]))
  return page.data.rows.map((row) => ({ label: facts.get(row.topic)!.label, openkumi: facts.get(row.topic)!.text, rival: row.rival }))
}

/** `openclaw.ai`, from a source's address. */
export const host = (url: string) => new URL(url).host.replace(/^www\./, '')
