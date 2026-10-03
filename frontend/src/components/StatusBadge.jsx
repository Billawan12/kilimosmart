// Status is always written out in words, so it never depends on colour alone.
const STYLES = {
  CRITICAL: 'bg-critical-soft text-critical',
  WARNING: 'bg-warn-soft text-warn',
  INFO: 'bg-river-soft text-river',
  ACTIVE: 'bg-ok-soft text-ok',
  AVAILABLE: 'bg-ok-soft text-ok',
  SENT: 'bg-ok-soft text-ok',
  QUEUED: 'bg-warn-soft text-warn',
  RESERVED: 'bg-warn-soft text-warn',
  FAILED: 'bg-critical-soft text-critical',
  INACTIVE: 'bg-line text-muted',
  SOLD: 'bg-line text-muted',
  WITHDRAWN: 'bg-line text-muted',
}
const LABEL = { AFRICAS_TALKING: "Africa's Talking" }

export default function StatusBadge({ value }) {
  const text = LABEL[value] || value.charAt(0) + value.slice(1).toLowerCase()
  return <span className={`inline-block rounded px-2 py-0.5 text-xs font-semibold ${STYLES[value] || 'bg-line text-muted'}`}>{text}</span>
}
