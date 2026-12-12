// How many people visit openkumi.ai and download OpenKumi, counted with PostHog in the EU, in the
// project the apps' usage and error reports go to (apps/server/src/telemetry.ts). Run in the
// browser, by the script at the foot of every page (layouts/Layout.astro).
//
// It counts two things and no more: a page opened (PostHog's $pageview), and a download pressed
// ("download clicked", with the system it is for). Nothing is kept in the browser, no cookie and
// no storage, so one page is not tied to the next or to a later visit; no profile of anyone is
// made; nothing is recorded, no other click is counted, and nothing is loaded from PostHog. What
// the privacy policy says of this website (pages/privacy) is this; change the two together.
import { posthog } from 'posthog-js/dist/module.slim.no-external'

/**
 * The project's key, the apps' own. It can only be used to send to the project, so it is no secret,
 * and PostHog means it to be in the page. `npm run check` says when it is not the apps' any more.
 */
export const ANALYTICS_KEY = 'phc_CGoZDfLwmmpZwbgDTuVWEKnzhrGWyGfyt9XEoKChQBqY'
/**
 * Where the counts are sent: the apps' own address for it (ADDRESS in apps/server/src/telemetry.ts),
 * PostHog's managed reverse proxy in front of PostHog in the EU. Being openkumi.ai's, it is not
 * among the addresses ad blockers stop. UI is PostHog's own site, for any link the library makes to it.
 */
const HOST = 'https://pulse.openkumi.ai'
const UI = 'https://eu.posthog.com'
/** Only the site itself counts: not a preview of it, and not one run on a computer. */
const COUNTED = /^(www\.)?openkumi\.ai$/

export type Platform = 'mac' | 'windows' | 'linux' | 'iphone'
const SYSTEMS: Record<string, Platform> = { mac: 'mac', win: 'windows', linux: 'linux' }

/**
 * The system a link downloads OpenKumi for, or undefined for any other link: an installer of a
 * release on GitHub (named for its system, apps/desktop/scripts/dist.mjs), or the iPhone's beta.
 */
export function platformOf(link: HTMLAnchorElement): Platform | undefined {
  if (link.hostname === 'testflight.apple.com' && link.pathname.startsWith('/join/')) return 'iphone'
  if (link.hostname !== 'github.com') return undefined
  const file = /\/releases\/(?:latest\/download|download\/[^/]+)\/OpenKumi-(mac|win|linux)-[^/]+$/.exec(link.pathname)
  return file ? SYSTEMS[file[1]] : undefined
}

/**
 * A referrer as its site and page only. PostHog takes advertisers' click ids out of the page's own
 * address, but copies the referrer as it is, and from one page of this site to the next that is
 * the whole address of the first (/?gclid=…). Its query and fragment are left out: the campaign
 * tags that matter are read from the page's own address.
 */
function bare<T>(value: T): T | string {
  if (typeof value !== 'string' || !/[?#]/.test(value)) return value
  try {
    const url = new URL(value)
    return url.origin + url.pathname
  } catch {
    return value.replace(/[?#].*$/, '')
  }
}

export function count() {
  if (!COUNTED.test(location.hostname)) return
  posthog.init(ANALYTICS_KEY, {
    api_host: HOST,
    ui_host: UI,
    // Kept in the page's memory only: gone with the page.
    persistence: 'memory',
    person_profiles: 'never',
    // The page opened, once. The site has no pages that change without loading.
    capture_pageview: true,
    capture_pageleave: false,
    autocapture: false,
    rageclick: false,
    capture_dead_clicks: false,
    capture_heatmaps: false,
    capture_exceptions: false,
    capture_performance: false,
    disable_session_recording: true,
    disable_surveys: true,
    disable_product_tours: true,
    disable_conversations: true,
    disable_web_experiments: true,
    disable_external_dependency_loading: true,
    // No feature flags or settings fetched: everything it does is said here.
    advanced_disable_flags: true,
    // Advertisers' click ids (gclid, fbclid…) are left out of the page's address.
    mask_personal_data_properties: true,
    // Not needed to count, and they would help tell one browser from another.
    property_denylist: ['$timezone', '$timezone_offset', '$screen_height', '$screen_width', '$viewport_height', '$viewport_width'],
    // A browser that asks not to be tracked is not counted.
    respect_dnt: true,
    // Every referrer the event carries ($referrer, $session_entry_referrer…), as its site and page
    // only. PostHog also copies the search words out of a referrer it takes for a search engine's
    // (ph_keyword: `q` of a referrer that merely has "google" in it, such as /?utm_source=google&q=…):
    // those are left out altogether.
    before_send: (event) => {
      if (!event) return event
      for (const properties of [event.properties, event.$set, event.$set_once]) {
        if (!properties) continue
        for (const key of Object.keys(properties)) {
          if (key.endsWith('ph_keyword')) delete properties[key]
          else if (key.endsWith('referrer')) properties[key] = bare(properties[key])
        }
      }
      return event
    },
  })
  const pressed = (event: MouseEvent) => {
    // A middle click opens the link too; a right click only shows a menu.
    if (event.type === 'auxclick' && event.button !== 1) return
    const link = event.target instanceof Element ? event.target.closest('a[href]') : null
    const platform = link instanceof HTMLAnchorElement ? platformOf(link) : undefined
    // At once rather than with the next batch: the iPhone's link leaves the page.
    if (platform) posthog.capture('download clicked', { platform }, { send_instantly: true })
  }
  document.addEventListener('click', pressed)
  document.addEventListener('auxclick', pressed)
}
