/**
 * One icon set, drawn on the same 24-unit grid with the same stroke weight, so
 * nothing in the product looks borrowed. Inline SVG rather than an icon
 * package: a dependency for twenty-odd glyphs is not worth the install.
 */
import type { SVGProps } from "react"

const PATHS = {
  overview: "M4 13h7V4H4v9Zm0 7h7v-5H4v5Zm9 0h7v-9h-7v9Zm0-16v5h7V4h-7Z",
  chat: "M21 12a8 8 0 0 1-8 8H7l-4 3V12a8 8 0 0 1 8-8h2a8 8 0 0 1 8 8Z",
  agent: "M12 3v3m-5 3h10a2 2 0 0 1 2 2v6a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2v-6a2 2 0 0 1 2-2Zm2 5h.01M15 14h.01M3 13v2m18-2v2",
  run: "m8 5 11 7-11 7V5Z",
  runs: "M3 12h3l2.5-6 4 13L15.5 12H21",
  workflow: "M6 3v6m0 0a3 3 0 0 0 3 3h6a3 3 0 0 1 3 3m-12-6a3 3 0 1 1 0-6 3 3 0 0 1 0 6Zm12 6v6m0 0a3 3 0 1 0 0 0Z",
  approval: "M9 12.5 11 14.5 15.5 10M12 3l7.5 3v5.5c0 4.5-3 8.2-7.5 9.5-4.5-1.3-7.5-5-7.5-9.5V6L12 3Z",
  connector: "M9 3v6M15 3v6M7 9h10v4a5 5 0 0 1-10 0V9Zm5 9v3",
  provider: "M7 18a4 4 0 0 1-.6-7.95A6 6 0 0 1 18 9.5a3.75 3.75 0 0 1-.5 8.5H7Z",
  jobs: "M4 7h16M4 12h16M4 17h10M18.5 17.5l1.5 1.5 2.5-3",
  members: "M16 19v-1.5a3.5 3.5 0 0 0-3.5-3.5h-5A3.5 3.5 0 0 0 4 17.5V19M10 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7Zm10 8v-1.5a3.5 3.5 0 0 0-2.6-3.4M15.5 4.3a3.5 3.5 0 0 1 0 6.4",
  key: "m14.5 9.5 5.5-5.5M17 7l2 2M15 4l5 5M9.5 11a4.5 4.5 0 1 0 3.2 7.7A4.5 4.5 0 0 0 9.5 11Z",
  audit: "M8 4H6a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V6a2 2 0 0 0-2-2h-2M9 3h6v3H9V3Zm-1 9h8m-8 4h5",
  settings: "M4 7h10m2 0h4M4 17h4m2 0h10M14 4v6M10 14v6",
  secret: "M7 11V8a5 5 0 0 1 10 0v3M6 11h12a1 1 0 0 1 1 1v7a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1v-7a1 1 0 0 1 1-1Zm6 4v2",
  search: "m20 20-4.2-4.2M17 10.5a6.5 6.5 0 1 1-13 0 6.5 6.5 0 0 1 13 0Z",
  bell: "M18 9a6 6 0 1 0-12 0c0 5-2 6-2 6h16s-2-1-2-6ZM10.3 20a2 2 0 0 0 3.4 0",
  chevronDown: "m6 9 6 6 6-6",
  chevronUp: "m6 15 6-6 6 6",
  chevronRight: "m9 6 6 6-6 6",
  chevronLeft: "m15 6-6 6 6 6",
  plus: "M12 5v14M5 12h14",
  x: "M6 6 18 18M18 6 6 18",
  check: "m5 13 4.5 4.5L19 7",
  checkCircle: "M9 12.5 11 14.5 15 10M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z",
  alert: "M12 8v5m0 3h.01M10.3 3.9 2.6 17a2 2 0 0 0 1.7 3h15.4a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0Z",
  info: "M12 16v-5m0-3h.01M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z",
  trash: "M4 7h16M10 11v6m4-6v6M5 7l1 13a1 1 0 0 0 1 1h10a1 1 0 0 0 1-1l1-13M9 7V4h6v3",
  edit: "M4 20h4L19 9a2.1 2.1 0 0 0-3-3L5 17v3ZM14.5 6.5l3 3",
  copy: "M9 9h10v10a2 2 0 0 1-2 2h-8a2 2 0 0 1-2-2V9Zm6-4H5a2 2 0 0 0-2 2v10",
  external: "M14 4h6v6M20 4l-9 9M18 14v4a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4",
  refresh: "M20 11A8 8 0 0 0 6.3 6.3L4 8.5M4 13a8 8 0 0 0 13.7 4.7L20 15.5M4 4v4.5h4.5M20 20v-4.5h-4.5",
  logout: "M10 20H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h4M16 16l4-4-4-4M20 12H10",
  user: "M19 20v-1.5A4.5 4.5 0 0 0 14.5 14h-5A4.5 4.5 0 0 0 5 18.5V20M12 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7Z",
  panelLeft: "M4 5.5A1.5 1.5 0 0 1 5.5 4h13A1.5 1.5 0 0 1 20 5.5v13a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 18.5v-13ZM10 4v16",
  menu: "M4 7h16M4 12h16M4 17h16",
  sparkle: "M12 3.5 13.6 9 19 10.5 13.6 12 12 17.5 10.4 12 5 10.5 10.4 9 12 3.5ZM18.5 15.5l.7 2 2 .7-2 .7-.7 2-.7-2-2-.7 2-.7.7-2Z",
  pause: "M9 5v14M15 5v14",
  archive: "M4 8h16v11a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V8Zm-.5-4h17a.5.5 0 0 1 .5.5V7a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V4.5a.5.5 0 0 1 .5-.5ZM10 12h4",
  arrowRight: "M5 12h14m-6-6 6 6-6 6",
  arrowLeft: "M19 12H5m6 6-6-6 6-6",
  clock: "M12 7v5l3 2m6-2a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z",
  filter: "M4 5h16l-6 7v6l-4 2v-8L4 5Z",
  more: "M12 6h.01M12 12h.01M12 18h.01",
  eye: "M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12Zm9.5 2.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5Z",
  shield: "M12 3l7.5 3v5.5c0 4.5-3 8.2-7.5 9.5-4.5-1.3-7.5-5-7.5-9.5V6L12 3Z",
  zap: "M13 3 5 13.5h6L11 21l8-10.5h-6L13 3Z",
  database: "M4 6c0-1.7 3.6-3 8-3s8 1.3 8 3-3.6 3-8 3-8-1.3-8-3Zm0 0v12c0 1.7 3.6 3 8 3s8-1.3 8-3V6M4 12c0 1.7 3.6 3 8 3s8-1.3 8-3",
  server: "M4 5h16v5H4V5Zm0 9h16v5H4v-5Zm3.5-6.5h.01M7.5 16.5h.01",
  send: "M4.5 12 20 4.5 15 20l-3.5-6-7-2Zm7 2L20 4.5",
  link: "M10 13.5a4 4 0 0 0 5.7 0l2.8-2.8a4 4 0 0 0-5.7-5.7L11.5 6.3M14 10.5a4 4 0 0 0-5.7 0l-2.8 2.8a4 4 0 0 0 5.7 5.7l1.2-1.2",
  download: "M12 4v10m0 0 4-4m-4 4-4-4M4 18h16",
  grid: "M4 4h7v7H4V4Zm9 0h7v7h-7V4ZM4 13h7v7H4v-7Zm9 0h7v7h-7v-7Z",
  building: "M4 20h16M6 20V5a1 1 0 0 1 1-1h7a1 1 0 0 1 1 1v15M15 9h3a1 1 0 0 1 1 1v10M9 8h3M9 12h3M9 16h3",
  mail: "M3 7a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7Zm0 .5 9 6 9-6",
  cpu: "M8 8h8v8H8V8Zm-2-3h12a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1Zm3-3v3m6-3v3M9 19v3m6-3v3M2 9h3m-3 6h3m14-6h3m-3 6h3",
  history: "M3.5 12a8.5 8.5 0 1 0 2.6-6.1M3 4v4h4M12 7.5V12l3 2",
  file: "M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8l-5-5Zm0 0v5h5",
  logs: "M5 4h14M5 9h14M5 14h9M5 19h5",
  bolt: "M12 3a9 9 0 1 0 9 9M12 7v5l3 2M18 3v5m-2.5-2.5h5",
} as const

export type IconName = keyof typeof PATHS

export function Icon({
  name,
  size = 16,
  ...rest
}: { name: IconName; size?: number } & Omit<SVGProps<SVGSVGElement>, "name">) {
  return (
    <svg
      viewBox="0 0 24 24"
      width={size}
      height={size}
      fill="none"
      stroke="currentColor"
      strokeWidth={1.7}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
      {...rest}
    >
      <path d={PATHS[name]} />
    </svg>
  )
}

/** Icon wrapped in the span the stylesheet expects inside nav items and buttons. */
export function Ico({ name, size = 16 }: { name: IconName; size?: number }) {
  return (
    <span className="icon">
      <Icon name={name} size={size} />
    </span>
  )
}
