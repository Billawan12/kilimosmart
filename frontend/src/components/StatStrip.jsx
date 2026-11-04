/** One row of figures, divided by hairlines, instead of a grid of identical cards. items: [{ label, value, note }] */
import { useLang } from '../i18n'

export default function StatStrip({ items, label = 'Key figures' }) {
  const { t } = useLang()
  return (
    <dl aria-label={label} className="panel grid grid-cols-2 gap-px overflow-hidden bg-line lg:flex">
      {items.map((s, i) => (
        <div key={s.label} className={`min-w-0 flex-1 bg-surface px-5 py-4 ${i === items.length - 1 && items.length % 2 === 1 ? 'col-span-2 lg:col-span-1' : ''}`}>
          <dt className="text-sm text-muted">{t(s.label)}</dt>
          <dd className="figure-num mt-1 text-[1.6rem] leading-none sm:text-[1.9rem]">{s.value}</dd>
          {s.note && <dd className="mt-1.5 text-sm text-muted">{s.note}</dd>}
        </div>
      ))}
    </dl>
  )
}
