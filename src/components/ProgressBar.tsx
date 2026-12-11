/**
 * 進捗ゲージ。用水を水門で区切った形で、スポット 1 つが 1 区画。
 * クリアした数だけ、左から区画に水が入る（数字でも「◯ / ◯」と出すので、色だけに頼らない）
 */
export function ProgressBar({ cleared, total }: { cleared: number; total: number }) {
  return (
    <div className="progress" role="status" aria-label={`${total} スポット中 ${cleared} クリア`}>
      <div className="progress-text">
        <strong>{cleared}</strong>
        <span className="progress-total">/ {total}</span>
        <span className="progress-unit">スポット クリア</span>
      </div>
      <div className="progress-track" aria-hidden="true">
        {Array.from({ length: total }, (_, i) => (
          <span key={i} className={`progress-cell${i < cleared ? ' is-full' : ''}`} />
        ))}
      </div>
    </div>
  )
}
