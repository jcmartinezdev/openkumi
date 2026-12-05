// OpenKumi's mascot as a picture of its own, for the places that cannot draw it themselves:
// the boxes in an article's Markdown (src/markdown/boxes.ts).
import type { APIRoute } from 'astro'
import { drawKumi } from '../lib/brand'

/**
 * The whole creature: ears, headphones and the shadow under its feet too. Mascot.astro's `fit` is
 * tighter and lets the ears stand out of its box, which a picture cannot do: it would cut them off.
 */
const FIT = '21 36 158 176'

export const GET: APIRoute = () =>
  new Response(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="${FIT}">${drawKumi('kumi', 'full').body}</svg>`, { headers: { 'Content-Type': 'image/svg+xml' } })
