import { when } from '../utils'

/** The farmer's basic phone, showing the alert exactly as sent. Same look as the phone on the landing page. */
export default function PhoneScreen({ message, caption }) {
  return (
    <figure className="m-0 mx-auto w-full max-w-[17rem]">
      <div className="rounded-[2rem] border-2 border-[#0f1027] bg-[#24243c] px-3 pb-5 pt-4 shadow-lift">
        <div aria-hidden="true" className="mx-auto mb-3 h-1.5 w-14 rounded-full bg-[#0f1027]" />
        <div className="min-h-[15rem] rounded-xl border-4 border-[#111229] bg-lcd p-3 font-mono text-[13px] leading-relaxed text-lcd-ink shadow-[inset_0_2px_8px_rgba(0,0,0,.25)]">
          <div aria-hidden="true" className="mb-2 flex items-end justify-between border-b border-lcd-ink/30 pb-1.5 text-[11px] font-bold">
            <span className="flex items-end gap-[2px]">{[5, 8, 11, 14].map((h) => <i key={h} style={{ height: h }} className="w-[3px] bg-lcd-ink" />)}</span>
            <span>1 new message</span>
          </div>
          {message ? (
            <>
              <p className="font-bold" dir="ltr" translate="no">KILIMOSMART</p>
              <p className="mt-1" dir="auto" translate="no">{message.body.replace(/^KILIMOSMART:\s*/, '')}</p>
              <p className="mt-3 text-[11px]">{when(message.created_at)}</p>
            </>
          ) : (
            <p className="mt-6 text-center">No messages yet.</p>
          )}
        </div>
        <div aria-hidden="true" className="mt-4 grid grid-cols-3 gap-2">{Array.from({ length: 6 }).map((_, i) => <i key={i} className="h-3 rounded-full bg-[#34344f]" />)}</div>
      </div>
      {message && <figcaption className="mt-3 text-center text-sm text-muted">{caption ?? `Sent to ${message.farmer_name} · ${message.status.toLowerCase()}`}</figcaption>}
    </figure>
  )
}
