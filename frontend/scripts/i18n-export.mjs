// Writes src/i18n/translation-review.csv: every fixed piece of text in the interface, with a column for Juba Arabic.
// A fluent speaker fills the juba_arabic column. Then run:  node scripts/i18n-import.mjs  (add --reviewed once they have signed it off).
import { readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const root = new URL('../src/', import.meta.url).pathname
const files = []
const walk = (d) => readdirSync(d).forEach((f) => { const p = join(d, f); statSync(p).isDirectory() ? walk(p) : /\.jsx$/.test(f) && files.push(p) })
walk(root)

const found = new Set()
const add = (s) => { s = s.replace(/\s+/g, ' ').trim(); if (s.length >= 2 && s.length <= 140 && /^[A-Z“‘]/.test(s) && /[a-z]{2}/.test(s) && !/[{}=;"`()]|=>|&&|\|\||^https?:|className|\bconst\b|\breturn\b|\b[a-z]+:\s/.test(s)) found.add(s) }
for (const f of files) {
  const src = readFileSync(f, 'utf8')
  for (const m of src.matchAll(/>\s*([^<>{}\n][^<>{}]*?)\s*</g)) add(m[1])                      // text between tags
  for (const m of src.matchAll(/\b(?:label|title|group|subtitle|placeholder|hint|caption|empty)\s*[:=]\s*(['"])(.+?)\1/g)) add(m[2])  // props and nav entries
  for (const m of src.matchAll(/\bt\((['"])(.+?)\1\)/g)) add(m[2])
}
// Texts the system sends to farmers. They stay in English until a fluent speaker has checked the Juba Arabic.
for (const m of [
  'KILIMOSMART: Thank you, we have noted that you got the alert.',
  'KILIMOSMART: Thank you. There is no recent alert waiting for a reply. Text HELP for the words we understand.',
  'KILIMOSMART: OK confirms an alert. PRICE shows market prices. STOP stops our texts. START turns them on. Any other text goes to your cooperative.',
  'KILIMOSMART: You will get no more texts from us. Text START to turn them on again.',
  'KILIMOSMART: Texts are on again. Text HELP to see what you can send us.',
  'KILIMOSMART: No produce is listed for sale in your county right now. Ask your cooperative.',
  'KILIMOSMART: Soil moisture low ({value}%). Irrigate or mulch if water is available. Reply not required.',
  'KILIMOSMART: High temperature ({value}C). Water early or late in the day and shade seedlings if you can. Reply not required.',
  'KILIMOSMART: Nutrient index low ({value}). Ask your cooperative about compost or manure. Reply not required.',
]) found.add(m)
const current = JSON.parse(readFileSync(new URL('../src/i18n/jba.json', import.meta.url), 'utf8')).strings
const esc = (s) => `"${String(s).replace(/"/g, '""')}"`
const rows = [...found].sort((a, b) => a.localeCompare(b))
const lines = ['english,juba_arabic,status,reviewer_note', ...rows.map((e) => [esc(e), esc(current[e] || ''), current[e] ? 'draft' : 'todo', ''].join(','))]
writeFileSync(new URL('../src/i18n/translation-review.csv', import.meta.url), lines.join('\n') + '\n')
console.log(`${rows.length} strings written, ${Object.keys(current).length} already have a draft.`)
