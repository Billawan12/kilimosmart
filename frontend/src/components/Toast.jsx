import { createContext, useCallback, useContext, useRef, useState } from 'react'
import Icon from './Icon'

const Ctx = createContext(() => {})
/** const toast = useToast(); toast('Farmer saved.')  or  toast('Could not save.', 'error') */
export const useToast = () => useContext(Ctx)

export function ToastProvider({ children }) {
  const [items, setItems] = useState([])
  const id = useRef(0)
  const dismiss = useCallback((n) => setItems((l) => l.filter((i) => i.id !== n)), [])
  const push = useCallback((message, kind = 'ok') => {
    const n = ++id.current
    setItems((l) => [...l.slice(-2), { id: n, message, kind }])
    setTimeout(() => dismiss(n), kind === 'ok' ? 4500 : 8000)
  }, [dismiss])
  return (
    <Ctx.Provider value={push}>
      {children}
      <div className="pointer-events-none fixed inset-x-0 bottom-5 z-[60] flex flex-col items-center gap-2 px-4" role="status" aria-live="polite">
        {items.map((t) => (
          <div key={t.id} className="toast-in pointer-events-auto flex max-w-md items-center gap-3 rounded-xl bg-night px-4 py-3 text-sm font-semibold text-white shadow-lift">
            <span aria-hidden="true" className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[13px] ${t.kind === 'ok' ? 'bg-ok text-white' : 'bg-critical text-white'}`}>{t.kind === 'ok' ? '✓' : '!'}</span>
            <span>{t.message}</span>
            <button type="button" onClick={() => dismiss(t.id)} className="-mr-1 rounded p-1 text-white/70 hover:text-white" aria-label="Dismiss message"><Icon name="close" className="h-3.5 w-3.5" /></button>
          </div>
        ))}
      </div>
    </Ctx.Provider>
  )
}
