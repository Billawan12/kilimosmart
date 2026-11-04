import { createContext, Fragment, useCallback, useContext, useLayoutEffect, useMemo, useState } from 'react'
import { startTranslating, stopTranslating, translate } from './translate'

// English is the source language. Arabic is Modern Standard Arabic, written right to left.
const KEY = 'kilimosmart.lang'
export const LANGS = { en: 'English', ar: 'العربية' }

function stored() {
  try { const v = localStorage.getItem(KEY); return v in LANGS ? v : 'en' } catch { return 'en' }
}
let current = stored()

export const getLang = () => current
/** The locale for dates and numbers. Arabic month names, but Western digits, which are the ones people here read on prices. */
export const locale = () => (current === 'ar' ? 'ar-SS-u-nu-latn' : 'en-GB')
/** Translate one string now (for text built in code, such as a confirm box). */
export const t = (s) => (current === 'ar' ? translate(s) : s)

function applyDocument() {
  document.documentElement.lang = current
  document.documentElement.dir = current === 'ar' ? 'rtl' : 'ltr'
}
applyDocument()

const Ctx = createContext({ lang: 'en', setLang: () => {}, t })

export function LangProvider({ children }) {
  const [lang, setLangState] = useState(current)
  const setLang = useCallback((v) => {
    current = v
    applyDocument()
    try { localStorage.setItem(KEY, v) } catch { /* lasts until the page is closed */ }
    setLangState(v)
  }, [])
  useLayoutEffect(() => {
    if (lang === 'ar') startTranslating()
    return stopTranslating
  }, [lang])
  const value = useMemo(() => ({ lang, setLang, t }), [lang, setLang])
  // A new key starts the page again from the English source, so switching back and forth never mixes the two.
  return <Ctx.Provider value={value}><Fragment key={lang}>{children}</Fragment></Ctx.Provider>
}

export const useLang = () => useContext(Ctx)
