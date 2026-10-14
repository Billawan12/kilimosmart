/**
 * columns: [{ key, label, align?: 'right', render?: (row) => node }]
 * The caption is read by screen readers and hidden on screen (the page heading already says it).
 */
export default function DataTable({ caption, columns, rows, empty = 'Nothing here yet.', footer, rowKey }) {
  return (
    <div className="panel overflow-x-auto">
      <table className="w-full min-w-[34rem] text-left text-sm">
        <caption className="sr-only">{caption}</caption>
        <thead>
          <tr className="border-b-2 border-ink/80">
            {columns.map((c) => (
              <th key={c.key} scope="col" className={`px-4 py-3 text-[13px] font-semibold text-muted ${c.align === 'right' ? 'text-right' : ''}`}>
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
            <tr key={rowKey ? rowKey(row) : row.id ?? row.uid ?? i} className="align-top transition-colors hover:bg-ground/70">
              {columns.map((c) => (
                <td key={c.key} className={`px-4 py-3.5 ${c.align === 'right' ? 'text-right' : ''}`}>
                  {c.render ? c.render(row) : row[c.key]}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
        {footer && <tfoot className="border-t border-line bg-ground font-semibold">{footer}</tfoot>}
      </table>
    </div>
  )
}
