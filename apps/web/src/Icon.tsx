import type { ReactNode } from 'react'

// Stroke icons on a 24px grid, drawn to match each other in weight.
const PATHS: Record<string, ReactNode> = {
  area: <path d="M9 4H5a1 1 0 0 0-1 1v4M15 4h4a1 1 0 0 1 1 1v4M4 15v4a1 1 0 0 0 1 1h4M20 15v4a1 1 0 0 1-1 1h-4M9 12h6M12 9v6" />,
  menu: <path d="M4 7h16M4 12h16M4 17h16" />,
  hash: <path d="M5 9h14M5 15h14M10 4 8 20M16 4l-2 16" />,
  at: <><circle cx="12" cy="12" r="4" /><path d="M16 8v5a3 3 0 0 0 6 0v-1a10 10 0 1 0-4 8" /></>,
  archive: <><rect x="3" y="4" width="18" height="5" rx="1" /><path d="M5 9v10a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V9M10 13h4" /></>,
  leave: <path d="M15 4h3a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-3M10 16l-4-4 4-4M6 12h10" />,
  login: <path d="M15 4h3a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-3M10 16l4-4-4-4M4 12h10" />,
  hand: <path d="M18 11V6a2 2 0 0 0-4 0v5M14 10V4a2 2 0 0 0-4 0v6M10 10.5V6a2 2 0 0 0-4 0v8M18 8a2 2 0 1 1 4 0v6a8 8 0 0 1-8 8h-2c-2.8 0-4.5-.86-6-2.34l-3.6-3.6a2 2 0 0 1 2.83-2.83L7 15" />,
  plus: <path d="M12 5v14M5 12h14" />,
  x: <path d="M18 6 6 18M6 6l12 12" />,
  back: <path d="M19 12H5M12 19l-7-7 7-7" />,
  up: <path d="M12 19V5M5 12l7-7 7 7" />,
  reload: <path d="M21 12a9 9 0 1 1-9-9c2.5 0 4.9 1 6.7 2.7L21 8M21 3v5h-5" />,
  lock: (
    <>
      <rect x="5" y="11" width="14" height="9" rx="2" />
      <path d="M8 11V8a4 4 0 0 1 8 0v3" />
    </>
  ),
  link: <path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1" />,
  globe: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M3 12h18M12 3c2.5 2.5 3.8 5.6 3.8 9s-1.3 6.5-3.8 9c-2.5-2.5-3.8-5.6-3.8-9S9.500 5.500 12 3z" />
    </>
  ),
  sliders: (
    <>
      <path d="M4 7h9M19 7h1M4 17h3M13 17h7" />
      <circle cx="16" cy="7" r="2.500" />
      <circle cx="10" cy="17" r="2.500" />
    </>
  ),
  trash: <path d="M4 7h16M9 7V4h6v3M18 7l-1 13H7L6 7" />,
  chevron: <path d="m9 6 6 6-6 6" />,
  stop: <rect x="7" y="7" width="10" height="10" rx="2" fill="currentColor" stroke="none" />,
  search: (
    <>
      <circle cx="11" cy="11" r="7" />
      <path d="m20 20-4-4" />
    </>
  ),
  bolt: <path d="M13 3 4 14h7l-1 7 9-11h-7l1-7z" />,
  clock: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7v5l3.500 2" />
    </>
  ),
  play: <path d="M8 5.500v13l10-6.500z" />,
  pause: <path d="M8 5v14M16 5v14" />,
  minus: <path d="M5 12h14" />,
  agents: (
    <>
      <circle cx="6" cy="6" r="2.500" />
      <circle cx="18" cy="6" r="2.500" />
      <circle cx="12" cy="18" r="2.500" />
      <path d="M6 8.500V10a3 3 0 0 0 3 3h6a3 3 0 0 0 3-3V8.500M12 13v2.500" />
    </>
  ),
  compass: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="m15.500 8.500-2 5-5 2 2-5z" />
    </>
  ),
  compose: <path d="M12 5H6a2 2 0 0 0-2 2v11a2 2 0 0 0 2 2h11a2 2 0 0 0 2-2v-6M17.500 3.500a2.100 2.100 0 0 1 3 3L12 15l-4 1 1-4z" />,
  check: <path d="m5 12 5 5 9-10" />,
  mic: <path d="M12 3a3 3 0 0 0-3 3v6a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3zM19 11a7 7 0 0 1-14 0M12 18v3" />,
  micOff: <path d="M9 9v3a3 3 0 0 0 5.100 2.100M15 10.500V6a3 3 0 0 0-5.700-1.300M19 11a7 7 0 0 1-.800 3.200M5 11a7 7 0 0 0 11.500 5.400M12 18v3M4 4l16 16" />,
  phone: <path d="M6.600 3.500h3l1.500 4-2 1.500a11 11 0 0 0 5.900 5.900l1.500-2 4 1.500v3a2 2 0 0 1-2.200 2A16.500 16.500 0 0 1 4.600 5.700a2 2 0 0 1 2-2.200z" />,
  hangUp: <path d="M3.300 14.400c-.500-1.300-.400-2.700.600-3.500a13 13 0 0 1 16.200 0c1 .800 1.100 2.200.600 3.500l-.700 1.500-4.200-1.300-.300-2.600a9 9 0 0 0-7 0l-.300 2.600L4 15.900z" />,
  star: <path d="m12 3.6 2.6 5.3 5.8.8-4.2 4.1 1 5.8-5.2-2.8-5.2 2.8 1-5.8-4.2-4.1 5.8-.8z" />,
  sparkles: <path d="M10 3.5 11.6 8.4 16.5 10 11.6 11.6 10 16.5 8.4 11.6 3.5 10 8.4 8.4zM18 14.5l.9 2.6 2.6.9-2.6.9-.9 2.6-.9-2.6-2.6-.9 2.6-.9z" />,
  dice: (
    <>
      <rect x="4" y="4" width="16" height="16" rx="3.5" />
      <path d="M9 9h.01M15 9h.01M12 12h.01M9 15h.01M15 15h.01" strokeWidth="2.6" />
    </>
  ),
  power: <path d="M12 3v9M18.400 6.600a9 9 0 1 1-12.800 0" />,
  more: (
    <>
      <circle cx="5" cy="12" r="1.300" fill="currentColor" />
      <circle cx="12" cy="12" r="1.300" fill="currentColor" />
      <circle cx="19" cy="12" r="1.300" fill="currentColor" />
    </>
  ),
  thought: <path d="M12 3v2M12 19v2M3 12h2M19 12h2M6 6l1.500 1.500M16.500 16.500 18 18M6 18l1.500-1.500M16.500 7.500 18 6" />,
  backspace: <path d="M21 5H9l-6 7 6 7h12zM17 9l-5 6M12 9l5 6" />,
  enter: <path d="M20 5v8H6M10 9l-4 4 4 4" />,
  file: <path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8zM14 3v5h5" />,
  pdf: <path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8zM14 3v5h5M8.500 13h7M8.500 16.500h4.500" />,
  sound: <path d="M4 10v4M8 7v10M12 4v16M16 8v8M20 11v2" />,
  video: (
    <>
      <rect x="3" y="5" width="18" height="14" rx="2.500" />
      <path d="m10 9.200 5 2.800-5 2.800z" />
    </>
  ),
  folder: <path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />,
  image: (
    <>
      <rect x="3" y="4" width="18" height="16" rx="2" />
      <circle cx="9" cy="10" r="2" />
      <path d="m21 16-5-5-9 9" />
    </>
  ),
  layers: <path d="m12 3 10 5-10 5L2 8l10-5ZM2 12l10 5 10-5M2 16l10 5 10-5" />,
  table: (
    <>
      <rect x="3" y="4" width="18" height="16" rx="2" />
      <path d="M3 10h18M3 15h18M9 4v16" />
    </>
  ),
  plug: <path d="M9 3v5M15 3v5M6 8h12v3a6 6 0 0 1-12 0zM12 17v4" />,
  book: <path d="M5 4h11a3 3 0 0 1 3 3v13H8a3 3 0 0 1-3-3zM5 17a3 3 0 0 1 3-3h11" />,
  history: <path d="M3 12a9 9 0 1 0 3-6.700L3 8M3 3v5h5M12 7v5l3 2" />,
  download: <path d="M12 4v11M7 11l5 5 5-5M5 20h14" />,
  upload: <path d="M12 16V5M7 9l5-5 5 5M5 20h14" />,
  undo: <path d="M9 14 4 9l5-5M4 9h10a6 6 0 0 1 0 12h-3" />,
  sun: (
    <>
      <circle cx="12" cy="12" r="4" />
      <path d="M12 2v2M12 20v2M4.900 4.900l1.400 1.400M17.700 17.700l1.400 1.400M2 12h2M20 12h2M4.900 19.100l1.400-1.400M17.700 6.300l1.400-1.400" />
    </>
  ),
  message: <path d="M21 12a8 8 0 0 1-8 8H4l2.300-2.900A8 8 0 1 1 21 12z" />,
  cpu: (
    <>
      <rect x="5" y="5" width="14" height="14" rx="2" />
      <rect x="9" y="9" width="6" height="6" rx="1" />
      <path d="M9 2v3M15 2v3M9 19v3M15 19v3M2 9h3M2 15h3M19 9h3M19 15h3" />
    </>
  ),
  bot: (
    <>
      <rect x="4" y="8" width="16" height="11" rx="3" />
      <path d="M12 8V4.500M9 13v1.500M15 13v1.500" />
      <circle cx="12" cy="3.500" r="1" />
    </>
  ),
  person: (
    <>
      <circle cx="12" cy="8" r="4" />
      <path d="M4.500 20.500a7.500 7.500 0 0 1 15 0" />
    </>
  ),
  monitor: (
    <>
      <rect x="3" y="4" width="18" height="12" rx="2" />
      <path d="M8 20h8M12 16v4" />
    </>
  ),
  wifi: <path d="M2 9a15 15 0 0 1 20 0M5.500 12.500a10 10 0 0 1 13 0M9 16a5 5 0 0 1 6 0M12 19.500h.010" />,
  wrench: <path d="M14.700 6.300a4 4 0 0 0-5.400 5.200L3 17.800V21h3.200l6.300-6.300a4 4 0 0 0 5.200-5.400l-2.600 2.600-2.200-.600-.600-2.200z" />,
  info: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 11v5M12 8h.010" />
    </>
  ),
  smile: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M8.500 14.500a4.500 4.500 0 0 0 7 0M9 9.500h.010M15 9.500h.010" />
    </>
  ),
  copy: (
    <>
      <rect x="9" y="9" width="11" height="11" rx="2" />
      <path d="M5 15V6a2 2 0 0 1 2-2h9" />
    </>
  ),
  eye: (
    <>
      <path d="M2 12s3.600-7 10-7 10 7 10 7-3.600 7-10 7-10-7-10-7z" />
      <circle cx="12" cy="12" r="3" />
    </>
  ),
  eyeOff: <path d="M3 3l18 18M10.600 5.100A10.300 10.300 0 0 1 12 5c6.400 0 10 7 10 7a17.500 17.500 0 0 1-3.200 4.100M6.600 6.600C3.900 8.300 2 12 2 12s3.600 7 10 7c1.600 0 3-.400 4.300-1M9.900 9.900a3 3 0 0 0 4.200 4.200" />,
  expand: <path d="M15 4h5v5M9 20H4v-5M20 4l-6 6M4 20l6-6" />,
  shrink: <path d="M14 4v6h6M10 20v-6H4M14 10l6-6M10 14l-6 6" />,
  sidebar: (
    <>
      <rect x="3" y="4" width="18" height="16" rx="2.500" />
      <path d="M9 4v16" />
    </>
  ),
  external: <path d="M14 4h6v6M20 4l-9 9M18 14v4a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4" />,
  pip: (
    <>
      <rect x="3" y="5" width="18" height="14" rx="2" />
      <rect x="12" y="11.500" width="6.500" height="5" rx="1" fill="currentColor" stroke="none" />
    </>
  ),
  dock: (
    <>
      <rect x="3" y="5" width="18" height="14" rx="2" />
      <path d="M14 5v14" />
    </>
  ),
  code: <path d="m8 7-5 5 5 5M16 7l5 5-5 5" />,
  steps: <path d="M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01" />,
  chart: <path d="M4 20h16M7 16v-5M12 16V5M17 16v-8" />,
  key: (
    <>
      <circle cx="15.500" cy="8.500" r="4.500" />
      <path d="M12.300 11.700 4 20M6.500 17.500l2 2M9 15l2 2" />
    </>
  ),
  sort: <path d="M7 5v14M3.500 8.500 7 5l3.500 3.500M17 19V5M13.500 15.500 17 19l3.500-3.500" />,
  pin: <path d="M12 21s-6.500-5.600-6.500-10.500a6.500 6.500 0 0 1 13 0C18.500 15.400 12 21 12 21zM9.700 10.500a2.300 2.300 0 1 0 4.600 0 2.300 2.300 0 1 0-4.600 0" />,
  bell: <path d="M6 16v-5a6 6 0 0 1 12 0v5l1.500 2h-15zM10 20.500a2 2 0 0 0 4 0" />,
  people: <path d="M5.800 8a3.200 3.200 0 1 0 6.400 0 3.200 3.200 0 1 0-6.400 0M3 19c.600-3.200 3-5 6-5s5.400 1.800 6 5M16 4.800a3.200 3.200 0 0 1 0 6.400M17.500 14c2 .600 3.200 2.300 3.500 5" />,
  calendar: <path d="M6.500 5h11A2.500 2.500 0 0 1 20 7.500v10a2.500 2.500 0 0 1-2.500 2.500h-11A2.500 2.500 0 0 1 4 17.500v-10A2.500 2.500 0 0 1 6.500 5zM4 10h16M9 3v4M15 3v4" />,
  arrow: <path d="M5 12h14M13 6l6 6-6 6" />,
}

export function Icon({ name, size = 16 }: { name: keyof typeof PATHS; size?: number }) {
  return (
    <svg
      className="ic"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.800"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      {PATHS[name]}
    </svg>
  )
}
