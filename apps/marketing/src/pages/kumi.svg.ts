// OpenKumi's mascot as a picture of its own, for the places that cannot draw it themselves:
// the boxes in an article's Markdown (src/markdown/boxes.ts).
import type { APIRoute } from 'astro'
import { drawKumi } from '../lib/brand'

/** The whole creature in a box around its body and feet, as components/Mascot.astro's `fit`. */
const FIT = '21 46 158 160'

export const GET: APIRoute = () =>
  new Response(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="${FIT}">${drawKumi('kumi', 'full').body}</svg>`, { headers: { 'Content-Type': 'image/svg+xml' } })
