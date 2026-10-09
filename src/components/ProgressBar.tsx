export function ProgressBar({ cleared, total }: { cleared: number; total: number }) {
  const pct = total === 0 ? 0 : Math.round((cleared / total) * 100)
  return (
    <div className="progress" role="status" aria-label={`${cleared} / ${total} スポット クリア`}>
      <div className="progress-text">
        <strong>{cleared}</strong> / {total} スポット クリア
      </div>
      <div className="progress-track">
        <div className="progress-fill" style={{ width: `${pct}%` }} />
      </div>
    </div>
  )
}
