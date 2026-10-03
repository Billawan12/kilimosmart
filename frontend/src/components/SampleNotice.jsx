/** Shown on every page that still reads sample data, so nobody mistakes it for live records. */
export default function SampleNotice() {
  return (
    <p className="mb-4 rounded-md border border-warn/30 bg-warn-soft px-3 py-2 text-sm text-warn" role="note">
      Sample data. This page shows its layout only. Live records connect in Weeks 3 and 4.
    </p>
  )
}
