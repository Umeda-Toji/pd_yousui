import type { Spot } from '../types'

type Props = { spot: Spot; allCleared: boolean; onBackToMap: () => void; onComplete: () => void }

export function ClearScreen({ spot, allCleared, onBackToMap, onComplete }: Props) {
  return (
    <main className="screen clear">
      <p className="clear-title">クリアしたよ！</p>
      <div className="reward" aria-hidden="true">
        {spot.reward.emoji}
      </div>
      <p className="reward-label">「{spot.reward.label}」をゲット！</p>
      {allCleared ? (
        <button type="button" className="btn btn-primary" onClick={onComplete}>
          🎉 コンプリート！
        </button>
      ) : (
        <button type="button" className="btn btn-primary" onClick={onBackToMap}>
          地図にもどる
        </button>
      )}
    </main>
  )
}
