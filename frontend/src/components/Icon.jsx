// Small line icons drawn on a 24 grid. They always sit beside a text label, so they are decorative.
const PATHS = {
  overview: <><path d="M3 11.5 12 4l9 7.5" /><path d="M5.5 10v9.5h13V10" /><path d="M10 19.5v-5h4v5" /></>,
  farmers: <><circle cx="9" cy="8" r="3.2" /><path d="M3 19c.6-3.4 3-5 6-5s5.4 1.6 6 5" /><path d="M16.5 5.2a3 3 0 0 1 0 5.6" /><path d="M18.5 14.4c1.4.7 2.2 2.1 2.5 4.6" /></>,
  nodes: <><path d="M12 12v8" /><circle cx="12" cy="10" r="2" /><path d="M7.8 5.8a6 6 0 0 0 0 8.4" /><path d="M16.2 5.8a6 6 0 0 1 0 8.4" /><path d="M5 3.5a10 10 0 0 0 0 13" /><path d="M19 3.5a10 10 0 0 1 0 13" /></>,
  rules: <><path d="M4 7h9" /><path d="M17 7h3" /><circle cx="15" cy="7" r="2" /><path d="M4 17h3" /><path d="M11 17h9" /><circle cx="9" cy="17" r="2" /></>,
  listings: <><path d="M3.5 9.5h17l-1.6 9a1.5 1.5 0 0 1-1.5 1.2H6.6a1.5 1.5 0 0 1-1.5-1.2l-1.6-9Z" /><path d="m8 9.5 3-5.5" /><path d="m16 9.5-3-5.5" /><path d="M9.5 13.5v3" /><path d="M14.5 13.5v3" /></>,
  sms: <><path d="M4 5.5h16v10.5H10l-4.5 3.5V16H4Z" /><path d="M8 9.5h8" /><path d="M8 12.5h5" /></>,
  reports: <><path d="M4 20V4" /><path d="M4 20h16" /><path d="M8 16v-4" /><path d="M12.5 16V8" /><path d="M17 16v-6" /></>,
  access: <><circle cx="8.5" cy="12" r="3.5" /><path d="M12 12h8.5" /><path d="M17 12v3" /><path d="M20.5 12v2" /></>,
  rejections: <><path d="M12 3.5 4.5 6.5v5.2c0 4.3 3 7.4 7.5 8.8 4.5-1.4 7.5-4.5 7.5-8.8V6.5L12 3.5Z" /><path d="m9.2 9.2 5.6 5.6" /><path d="m14.8 9.2-5.6 5.6" /></>,
  inventory: <><path d="M12 3.5 20 8v8l-8 4.5L4 16V8l8-4.5Z" /><path d="m4 8 8 4.5L20 8" /><path d="M12 12.5v8" /></>,
  menu: <><path d="M4 7h16" /><path d="M4 12h16" /><path d="M4 17h16" /></>,
  close: <><path d="m6 6 12 12" /><path d="m18 6-12 12" /></>,
  download: <><path d="M12 4v11" /><path d="m7.5 11 4.5 4.5 4.5-4.5" /><path d="M5 19.5h14" /></>,
  signout: <><path d="M10 4.5H5.5v15H10" /><path d="M9.5 12H20" /><path d="m16.5 8.5 3.5 3.5-3.5 3.5" /></>,
}

export default function Icon({ name, className = 'h-5 w-5' }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className={`${className} shrink-0 fill-none stroke-current`} strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
      {PATHS[name]}
    </svg>
  )
}
