// Status is always written out in words, so it never depends on colour alone. The dot is extra.
const STYLES = {
  CRITICAL: ['bg-critical-soft text-critical', 'bg-critical'],
  WARNING: ['bg-warn-soft text-warn', 'bg-gold'],
  INFO: ['bg-river-soft text-river', 'bg-river'],
  ACTIVE: ['bg-ok-soft text-ok', 'bg-ok'],
  AVAILABLE: ['bg-ok-soft text-ok', 'bg-ok'],
  SENT: ['bg-ok-soft text-ok', 'bg-ok'],
  QUEUED: ['bg-warn-soft text-warn', 'bg-gold'],
  RESERVED: ['bg-warn-soft text-warn', 'bg-gold'],
  FAILED: ['bg-critical-soft text-critical', 'bg-critical'],
  INACTIVE: ['bg-line/70 text-muted', 'bg-muted'],
  SOLD: ['bg-line/70 text-muted', 'bg-muted'],
  WITHDRAWN: ['bg-line/70 text-muted', 'bg-muted'],
}
const LABEL = { AFRICAS_TALKING: "Africa's Talking" }

export default function StatusBadge({ value }) {
  const text = LABEL[value] || value.charAt(0) + value.slice(1).toLowerCase()
  const [tone, dot] = STYLES[value] || ['bg-line/70 text-muted', 'bg-muted']
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-semibold ${tone}`}>
      <span aria-hidden="true" className={`h-1.5 w-1.5 rounded-full ${dot}`} />{text}
    </span>
  )
}
