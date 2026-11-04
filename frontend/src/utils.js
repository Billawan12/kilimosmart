import { getLang, locale } from './i18n'
export const PHONE = /^\+211\d{9}$/

/** SQLite timestamps are UTC without a zone marker; readings from nodes are ISO with one. */
export function when(ts) {
  if (!ts) return ''
  const d = new Date(/Z|[+-]\d\d:?\d\d$/.test(ts) ? ts : ts.replace(' ', 'T') + 'Z')
  return Number.isNaN(d.getTime()) ? ts : d.toLocaleString(locale(), { dateStyle: 'medium', timeStyle: 'short' })
}
export const kg = (n) => `${Number(n).toLocaleString('en-US', { maximumFractionDigits: 1 })} kg`
export const ssp = (n) => `${Number(n).toLocaleString('en-US', { maximumFractionDigits: 2 })} SSP`

/** Split an ApiError into per-field messages and a form-level message. */
export function apiErrors(err) {
  return { fields: err.fields || {}, message: err.status === 422 ? 'Check the highlighted fields.' : err.message }
}

// Arabic counts: one and two have their own forms, 3 to 10 take the plural, 11 and up take the singular again.
const AR_UNIT = { minute: ['دقيقة', 'دقيقتين', 'دقائق', 'دقيقة'], hour: ['ساعة', 'ساعتين', 'ساعات', 'ساعة'], day: ['يوم', 'يومين', 'أيام', 'يومًا'] }
const arAgo = (n, unit) => (n === 1 ? `منذ ${AR_UNIT[unit][0]}` : n === 2 ? `منذ ${AR_UNIT[unit][1]}` : `منذ ${n} ${AR_UNIT[unit][n <= 10 ? 2 : 3]}`)

/** "12 minutes ago", "3 hours ago", "2 days ago". Falls back to the date for anything older than a week. */
export function ago(ts, now = Date.now()) {
  if (!ts) return 'never'
  const d = new Date(/Z|[+-]\d\d:?\d\d$/.test(ts) ? ts : ts.replace(' ', 'T') + 'Z').getTime()
  if (Number.isNaN(d)) return ts
  const m = Math.max(0, Math.round((now - d) / 60000))
  if (m < 1) return 'just now'
  if (m < 60) return getLang() === 'ar' ? arAgo(m, 'minute') : `${m} ${m === 1 ? 'minute' : 'minutes'} ago`
  const h = Math.round(m / 60)
  if (h < 24) return getLang() === 'ar' ? arAgo(h, 'hour') : `${h} ${h === 1 ? 'hour' : 'hours'} ago`
  const days = Math.round(h / 24)
  return days <= 7 ? (getLang() === 'ar' ? arAgo(days, 'day') : `${days} ${days === 1 ? 'day' : 'days'} ago`) : when(ts)
}
/** SORGHUM becomes Sorghum. */
export const nice = (s) => String(s || '').charAt(0).toUpperCase() + String(s || '').slice(1).toLowerCase()
// Arabic counted nouns: [one, two, 3 to 10, 11 and up]. A noun with no entry stays English and is matched by the sentence patterns.
const AR_COUNT = {
  'text messages': ['رسالة نصية واحدة', 'رسالتان نصيتان', 'رسائل نصية', 'رسالة نصية'],
  farmers: ['مزارع واحد', 'مزارعان', 'مزارعين', 'مزارعًا'],
}
export const plural = (n, one, many) => {
  const f = getLang() === 'ar' && AR_COUNT[many]
  if (f) return n === 1 ? f[0] : n === 2 ? f[1] : `${n} ${f[n <= 10 ? 2 : 3]}`
  return `${n} ${n === 1 ? one : many}`
}
export function greeting(date = new Date()) {
  const h = date.getHours()
  return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening'
}

const GSM7 = new Set('@£$¥èéùìòÇ\nØø\rÅåΔ_ΦΓΛΩΠΨΣΘΞÆæßÉ !"#¤%&\'()*+,-./0123456789:;<=>?¡ABCDEFGHIJKLMNOPQRSTUVWXYZÄÖÑÜ§¿abcdefghijklmnopqrstuvwxyzäöñüà'.split(''))
const GSM7_EXT = new Set('^{}\\[~]|€'.split(''))
/** How many characters and how many billed text messages a body will take. Plain GSM text is 160 per message (153 when joined), anything else is 70 (67). */
export function smsLength(text) {
  const chars = [...text]
  const plain = chars.every((c) => GSM7.has(c) || GSM7_EXT.has(c))
  const units = plain ? chars.reduce((n, c) => n + (GSM7_EXT.has(c) ? 2 : 1), 0) : chars.length
  const [one, many] = plain ? [160, 153] : [70, 67]
  return { chars: chars.length, units, parts: units <= one ? 1 : Math.ceil(units / many), unicode: !plain, one }
}

/** Download rows as a CSV file (Excel-safe: BOM, quoted cells, formula-injection guard). */
export function downloadCsv(filename, columns, rows) {
  const cell = (v) => {
    let s = v === null || v === undefined ? '' : String(v)
    if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`
    return `"${s.replace(/"/g, '""')}"`
  }
  const lines = [columns.map((c) => cell(c.label)).join(',')]
  rows.forEach((r) => lines.push(columns.map((c) => cell(typeof c.value === 'function' ? c.value(r) : r[c.key])).join(',')))
  const blob = new Blob(['﻿' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url; a.download = filename; document.body.appendChild(a); a.click(); a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
