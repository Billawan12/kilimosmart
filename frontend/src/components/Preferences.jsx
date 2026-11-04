import { useEffect, useState } from 'react'
import { LANGS, useLang } from '../i18n'
import { THEMES, applyTheme, getTheme, saveTheme } from '../theme'

const THEME_LABEL = { system: 'Match device', light: 'Light', dark: 'Dark' }

/** Theme and language, kept together at the foot of the sidebar. */
export default function Preferences() {
  const { lang, setLang, draft } = useLang()
  const [theme, setTheme] = useState(getTheme)
  useEffect(() => {
    applyTheme(theme)
    const mq = window.matchMedia?.('(prefers-color-scheme: dark)')
    const on = () => theme === 'system' && applyTheme('system')
    mq?.addEventListener?.('change', on)
    return () => mq?.removeEventListener?.('change', on)
  }, [theme])
  const choose = (v) => { setTheme(v); saveTheme(v) }
  return (
    <details className="group border-t border-white/15 px-5 py-3 text-sm">
      <summary className="cursor-pointer select-none rounded font-semibold text-white/90 marker:text-white/60">Appearance and language</summary>
      <fieldset className="mt-3">
        <legend className="mb-1.5 text-[13px] font-medium text-white/70">Appearance</legend>
        <div className="flex gap-1.5">
          {THEMES.map((v) => (
            <label key={v} className={`flex-1 cursor-pointer rounded-lg border px-2 py-1.5 text-center text-xs font-semibold has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-white ${theme === v ? 'border-white bg-white text-night' : 'border-white/30 text-white/90 hover:bg-white/10'}`}>
              <input type="radio" name="theme" value={v} checked={theme === v} onChange={() => choose(v)} className="sr-only" />
              {THEME_LABEL[v]}
            </label>
          ))}
        </div>
      </fieldset>
      <div className="mt-3">
        <label htmlFor="lang" className="mb-1.5 block text-[13px] font-medium text-white/70">Language</label>
        <select id="lang" value={lang} onChange={(e) => setLang(e.target.value)} className="w-full rounded-lg border border-white/30 bg-night px-2 py-1.5 text-sm text-white">
          {Object.entries(LANGS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
        {draft && <p className="mt-2 text-xs leading-snug text-white/75">Draft, not reviewed by a fluent speaker. Only a few words are translated so far; everything else stays in English. SMS to farmers is not affected.</p>}
      </div>
    </details>
  )
}
