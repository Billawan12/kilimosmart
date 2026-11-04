import { createContext, useCallback, useContext, useMemo, useState } from 'react'
import jba from './jba.json'

// English is the source language. Juba Arabic is an unreviewed draft: a string with no entry stays in English, never guessed.
const KEY = 'kilimosmart.lang'
export const LANGS = { en: 'English', jba: 'Juba Arabic (draft)' }
const Ctx = createContext({ lang: 'en', setLang: () => {}, t: (s) => s })

function stored() {
  try { const v = localStorage.getItem(KEY); return v in LANGS ? v : 'en' } catch { return 'en' }
}

export function LangProvider({ children }) {
  const [lang, setLangState] = useState(stored)
  const setLang = useCallback((v) => {
    setLangState(v)
    try { localStorage.setItem(KEY, v) } catch { /* lasts until the page is closed */ }
  }, [])
  const value = useMemo(() => ({
    lang, setLang,
    t: (s) => (lang === 'jba' && jba.strings[s]) || s,
    draft: lang === 'jba' && !jba.reviewed,
    translated: Object.keys(jba.strings).length,
  }), [lang, setLang])
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}

export const useLang = () => useContext(Ctx)
