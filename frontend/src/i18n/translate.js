// Turns the English text on screen into Modern Standard Arabic.
//
// ar.json maps an exact English string to its Arabic text. A key with {} in it stands for a changing part
// (a name, a number): "Updated {}" matches "Updated 14:05" and the changing part is carried over, translated
// too when it is a known word such as a crop or a county. Text with no entry stays in English, never guessed.
import dictionary from './ar.json'

const exact = dictionary
const escape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
const patterns = Object.keys(dictionary)
  .filter((k) => k.includes('{}'))
  .map((k) => ({ key: k, re: new RegExp('^' + escape(k).replace(/\\\{\\\}/g, '(.+?)') + '$', 's'), value: dictionary[k] }))
  .sort((a, b) => b.key.length - a.key.length)

function fill(template, parts) {
  let i = 0
  return template.replace(/\{(\d*)\}/g, (_, n) => (n ? parts[Number(n) - 1] : parts[i++]) ?? '')
}

function convert(core) {
  if (Object.prototype.hasOwnProperty.call(exact, core)) return exact[core]
  for (const p of patterns) {
    const m = core.match(p.re)
    if (m) return fill(p.value, m.slice(1).map(convert))
  }
  return core
}

/** Translate one piece of text, keeping the spaces around it. */
export function translate(text) {
  const core = text.trim()
  if (!core) return text
  const out = convert(core)
  if (out === core) return text
  const start = text.indexOf(core)
  return text.slice(0, start) + out + text.slice(start + core.length)
}

const ATTRS = ['placeholder', 'title', 'aria-label', 'alt', 'aria-description']
const SKIP = new Set(['SCRIPT', 'STYLE', 'TEXTAREA', 'CODE'])
const skipped = (el) => !!el && (SKIP.has(el.tagName) || el.closest?.('[translate="no"]'))

const PHONE = /\+\d{8,15}/g
const isolate = (v) => (document.documentElement.dir === 'rtl' && v.includes('+') && !v.includes('\u2066') ? v.replace(PHONE, '\u2066$&\u2069') : v)

function text(node) {
  if (skipped(node.parentElement)) return
  const next = isolate(translate(node.nodeValue))
  if (next !== node.nodeValue) node.nodeValue = next
}
function attrs(el) {
  if (skipped(el)) return
  for (const a of ATTRS) {
    const v = el.getAttribute?.(a)
    if (v) { const next = translate(v); if (next !== v) el.setAttribute(a, next) }
  }
}
function walk(root) {
  if (root.nodeType === 3) return text(root)
  if (root.nodeType !== 1) return
  attrs(root)
  const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT)
  for (let n = w.nextNode(); n; n = w.nextNode()) (n.nodeType === 3 ? text(n) : attrs(n))
}

// Only write the title when it changes: writing the same text still counts as a change and would loop.
function title() {
  const next = translate(document.title)
  if (next !== document.title) document.title = next
}

let observer = null
/** Translate everything now, then keep translating what React adds or changes. Runs before the browser paints. */
export function startTranslating() {
  if (observer) return
  title()
  walk(document.body)
  observer = new MutationObserver((records) => {
    for (const r of records) {
      if (r.type === 'characterData') text(r.target)
      else if (r.type === 'attributes') attrs(r.target)
      else r.addedNodes.forEach(walk)
    }
    title()
  })
  observer.observe(document, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ATTRS })
}
export function stopTranslating() { observer?.disconnect(); observer = null }
