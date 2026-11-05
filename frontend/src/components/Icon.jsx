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
  search: <><circle cx="11" cy="11" r="6.5" /><path d="m16 16 4.5 4.5" /></>,
  phone: <><path d="M7 3.5h3l1.5 4-2 1.3a11 11 0 0 0 5.7 5.7l1.3-2 4 1.5v3a2 2 0 0 1-2 2A15.5 15.5 0 0 1 5 5.5a2 2 0 0 1 2-2Z" /></>,
  print: <><path d="M7 9V4h10v5" /><path d="M7 17H5a1 1 0 0 1-1-1v-5a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v5a1 1 0 0 1-1 1h-2" /><path d="M7 14h10v6H7z" /></>,
  inquiries: <><path d="M4 5.5h16v11H12l-4.5 3.5v-3.5H4Z" /><path d="M12 9v2.5" /><circle cx="12" cy="13.7" r=".6" /></>,
  wanted: <><path d="M4 13.5v-3l11-5v13l-11-5Z" /><path d="M15 9.5c2.5.6 4 1.4 4 2.5s-1.5 1.9-4 2.5" /><path d="M6.5 14.5 8 19.5h2.2L9 15.6" /></>,
  audit: <><path d="M7 3.5h8l3.5 3.5v13.5H7Z" /><path d="M14.5 3.5V7H18" /><path d="M10 12h5.5" /><path d="M10 15.5h5.5" /></>,
  season: <><rect x="4" y="5.5" width="16" height="14.5" rx="2" /><path d="M4 10h16" /><path d="M8.5 3.5v4" /><path d="M15.5 3.5v4" /><path d="M8.5 14h2" /><path d="M13.5 14h2" /></>,
  questions: <><circle cx="12" cy="12" r="8.5" /><path d="M9.6 9.6a2.5 2.5 0 1 1 3.6 2.2c-.8.4-1.2 1-1.2 1.8" /><circle cx="12" cy="16.6" r=".6" /></>,
  soil: <><path d="M3.5 18.5h17" /><path d="M12 18.5V11" /><path d="M12 13c0-3-2-4.5-5-4.5 0 3 2 4.5 5 4.5Z" /><path d="M12 11c0-3 2-4.5 5-4.5 0 3-2 4.5-5 4.5Z" /></>,
  pulse: <><path d="M3 12h4l2.5-6 4 12 2.5-6H21" /></>,
  assistant: <><path d="M12 3.5 13.9 9l5.6 1.9-5.6 1.9L12 18.5l-1.9-5.7L4.5 10.9 10.1 9 12 3.5Z" /><path d="M18.5 16.5v3" /><path d="M17 18h3" /></>,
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
