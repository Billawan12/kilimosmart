// Reads src/i18n/translation-review.csv and writes every filled juba_arabic cell into src/i18n/jba.json.
// Pass --reviewed only when a fluent speaker has checked the whole sheet: that removes the "draft" notice in the app.
import { readFileSync, writeFileSync } from 'node:fs'

const csv = readFileSync(new URL('../src/i18n/translation-review.csv', import.meta.url), 'utf8')
const rows = []
let row = [], cell = '', q = false
for (let i = 0; i < csv.length; i++) {
  const c = csv[i]
  if (q) { if (c === '"' && csv[i + 1] === '"') { cell += '"'; i++ } else if (c === '"') q = false; else cell += c }
  else if (c === '"') q = true
  else if (c === ',') { row.push(cell); cell = '' }
  else if (c === '\n') { row.push(cell); rows.push(row); row = []; cell = '' }
  else cell += c
}
const strings = {}
for (const [english, juba] of rows.slice(1)) if (english && juba && juba.trim()) strings[english] = juba.trim()
const path = new URL('../src/i18n/jba.json', import.meta.url)
const old = JSON.parse(readFileSync(path, 'utf8'))
const reviewed = process.argv.includes('--reviewed')
writeFileSync(path, JSON.stringify({ reviewed, note: reviewed ? 'Reviewed by a fluent speaker.' : old.note, strings }, null, 2) + '\n')
console.log(`${Object.keys(strings).length} translated strings saved. reviewed=${reviewed}`)
