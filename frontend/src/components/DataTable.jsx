/**
 * columns: [{ key, label, align?: 'right', nowrap?: boolean, render?: (row) => node }]
 * Below the md breakpoint each row becomes a stacked card (label / value pairs) so nothing
 * has to scroll sideways on a phone; from md up it is a normal table.
 * `summary` is shown under the cards on small screens in place of the table footer.
 * The caption is read by screen readers and hidden on screen (the page heading already says it).
 */
const NOWRAP_KEYS = /(_at|volume|price|phone|count|kg|alerts|readings)$/

function keyOf(row, rowKey, i) {
  return rowKey ? rowKey(row) : row.id ?? row.uid ?? i
}

export default function DataTable({ caption, columns, rows, empty = 'Nothing here yet.', footer, summary, rowKey }) {
  const [first, ...rest] = columns
  const actions = rest.find((c) => c.key === 'actions')
  const fields = rest.filter((c) => c !== actions)
  const cell = (c, row) => (c.render ? c.render(row) : row[c.key])
  const nowrap = (c) => (c.nowrap ?? (c.align === 'right' || NOWRAP_KEYS.test(c.key))) ? 'whitespace-nowrap' : ''

  return (
    <>
      {/* Phones and narrow tablets: stacked cards */}
      <div className="md:hidden" role="list" aria-label={caption}>
        {rows.length === 0 && <div className="panel px-4 py-10 text-center text-sm text-muted">{empty}</div>}
        <div className="space-y-3">
          {rows.map((row, i) => (
            <div key={keyOf(row, rowKey, i)} role="listitem" className="panel p-4">
              <div className="text-[15px] font-semibold text-ink">{cell(first, row)}</div>
              <dl className="mt-2 grid grid-cols-[minmax(0,auto)_minmax(0,1fr)] gap-x-4 gap-y-1.5 text-sm">
                {fields.map((c) => (
                  <div key={c.key} className="contents">
                    <dt className="text-muted">{c.label}</dt>
                    <dd className="min-w-0 break-words text-right text-ink">{cell(c, row) ?? '–'}</dd>
                  </div>
                ))}
              </dl>
              {actions && <div className="mt-3 flex flex-wrap gap-2 border-t border-line pt-3">{cell(actions, row)}</div>}
            </div>
          ))}
        </div>
        {summary && rows.length > 0 && <p className="mt-3 px-1 text-sm font-semibold text-ink">{summary}</p>}
      </div>

      {/* md and up: table */}
      <div className="panel relative hidden overflow-x-auto md:block">
        <table className="w-full text-left text-sm">
          <caption className="sr-only">{caption}</caption>
          <thead>
            <tr className="border-b-2 border-ink/80">
              {columns.map((c) => (
                <th key={c.key} scope="col" className={`px-4 py-3 text-[13px] font-semibold text-muted ${nowrap(c)} ${c.align === 'right' ? 'text-right' : ''}`}>
                  {c.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {rows.length === 0 && (
              <tr><td colSpan={columns.length} className="px-4 py-10 text-center text-muted">{empty}</td></tr>
            )}
            {rows.map((row, i) => (
              <tr key={keyOf(row, rowKey, i)} className="align-top transition-colors hover:bg-ground/70">
                {columns.map((c) => (
                  <td key={c.key} className={`px-4 py-3.5 ${nowrap(c)} ${c.align === 'right' ? 'text-right' : ''}`}>
                    {cell(c, row)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
          {footer && <tfoot className="border-t border-line bg-ground font-semibold">{footer}</tfoot>}
        </table>
      </div>
    </>
  )
}
