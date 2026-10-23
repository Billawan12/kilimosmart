import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { api } from '../api/client'
import { useAuth } from '../context/AuthContext'
import Icon from './Icon'

const HELLO = { from: 'bot', text: 'Hello. I answer from this system’s own records. I do not give farming advice.' }

/** A floating helper. It asks the server, which runs fixed read-only lookups. It is not a language model. */
export default function Assistant() {
  const { user } = useAuth()
  const [open, setOpen] = useState(false)
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const [log, setLog] = useState([HELLO])
  const [tips, setTips] = useState(user.role === 'BUYER'
    ? ['How much sorghum is available?', 'What is the groundnut price?']
    : ['What needs attention today?', 'Which fields are driest?', 'What reminders are due?', 'How much is available to sell?'])
  const end = useRef(null)
  const input = useRef(null)

  useEffect(() => { end.current?.scrollIntoView({ block: 'end' }) }, [log, open])
  useEffect(() => {
    if (!open) return
    input.current?.focus()
    const onKey = (e) => { if (e.key === 'Escape') setOpen(false) }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open])

  async function send(message) {
    const m = message.trim()
    if (!m || busy) return
    setText(''); setBusy(true)
    setLog((l) => [...l, { from: 'me', text: m }])
    try {
      const r = await api.assistant(m)
      setLog((l) => [...l, { from: 'bot', text: r.reply, links: r.links }])
      if (r.suggestions?.length) setTips(r.suggestions)
    } catch (e) {
      setLog((l) => [...l, { from: 'bot', text: e.message, error: true }])
    }
    setBusy(false)
  }

  return (
    <>
      <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} aria-controls="assistant-panel"
        className="fixed bottom-5 right-5 z-40 flex items-center gap-2 rounded-full bg-night px-4 py-3 text-sm font-semibold text-white shadow-lg ring-1 ring-white/20 hover:bg-river print:hidden">
        <Icon name="assistant" className="h-5 w-5" />
        <span className="hidden sm:inline">{open ? 'Close assistant' : 'Ask the assistant'}</span>
        <span className="sr-only sm:hidden">{open ? 'Close assistant' : 'Ask the assistant'}</span>
      </button>
      {open && (
        <section id="assistant-panel" role="dialog" aria-label="Assistant"
          className="fixed bottom-20 right-3 z-40 flex max-h-[min(34rem,calc(100vh-7rem))] w-[calc(100vw-1.5rem)] flex-col overflow-hidden rounded-2xl border border-line bg-surface shadow-2xl sm:right-5 sm:w-[24rem] print:hidden">
          <header className="flex items-center gap-2 bg-night px-4 py-3 text-white">
            <Icon name="assistant" className="h-5 w-5" />
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold">Assistant</p>
              <p className="text-xs text-white/70">Answers from your records. Not farming advice.</p>
            </div>
            <button type="button" onClick={() => setOpen(false)} className="rounded-md p-1 hover:bg-white/10" aria-label="Close assistant"><Icon name="close" className="h-4 w-4" /></button>
          </header>
          <div className="flex-1 space-y-3 overflow-y-auto px-4 py-4" role="log" aria-live="polite">
            {log.map((m, i) => (
              <div key={i} className={m.from === 'me' ? 'flex justify-end' : ''}>
                <div className={`max-w-[88%] rounded-2xl px-3.5 py-2 text-sm leading-relaxed ${m.from === 'me' ? 'bg-river text-white' : m.error ? 'bg-critical-soft text-critical' : 'bg-ground text-ink'}`}>
                  <p>{m.text}</p>
                  {m.links?.map((l) => <Link key={l.href} to={l.href} onClick={() => setOpen(false)} className="mt-1.5 block font-semibold text-river underline underline-offset-4">{l.label}</Link>)}
                </div>
              </div>
            ))}
            {busy && <p className="text-xs text-muted">Looking that up…</p>}
            <div ref={end} />
          </div>
          <div className="border-t border-line px-3 py-2">
            <div className="mb-2 flex flex-wrap gap-1.5">
              {tips.map((t) => <button key={t} type="button" onClick={() => send(t)} className="rounded-full border border-line bg-surface px-2.5 py-1 text-xs font-medium hover:border-river/60 hover:bg-river-soft">{t}</button>)}
            </div>
            <form onSubmit={(e) => { e.preventDefault(); send(text) }} className="flex gap-2">
              <input ref={input} value={text} onChange={(e) => setText(e.target.value)} maxLength={300} aria-label="Your question" placeholder="Ask about your records" className="input min-w-0 flex-1" />
              <button type="submit" className="btn-primary px-3" disabled={busy || !text.trim()}>Ask</button>
            </form>
          </div>
        </section>
      )}
    </>
  )
}
