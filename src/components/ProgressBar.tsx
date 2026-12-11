/** 進捗ゲージ。区切りの入った光るゲージで、クリアしたスポットの数を表す */
export function ProgressBar({ cleared, total }: { cleared: number; total: number }) {
  const pct = total === 0 ? 0 : Math.round((cleared / total) * 100)
  return (
    <div className="progress" role="status" aria-label={`${cleared} / ${total} スポット クリア`}>
      <div className="progress-text">
        <span className="hud-label">SPOT</span>
        <span>
          <strong>{cleared}</strong> / {total} スポット クリア
        </span>
        <span className="progress-pct">{pct}%</span>
      </div>
      <div className="progress-track" style={{ ['--segments' as string]: Math.max(total, 1) }}>
        <div className="progress-fill" style={{ width: `${pct}%` }} />
      </div>
    </div>
  )
}
