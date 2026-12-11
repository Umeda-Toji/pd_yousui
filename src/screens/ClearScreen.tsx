import type { Spot } from '../types'
import { GoldBurst } from '../components/GoldBurst'

type Props = { spot: Spot; allCleared: boolean; onBackToMap: () => void; onComplete: () => void }

/** クリア画面。金の台にバッジがのり、「クリア」の判子が押され、金箔が散る */
export function ClearScreen({ spot, allCleared, onBackToMap, onComplete }: Props) {
  return (
    <main className="screen clear">
      <p className="clear-title">クリアしたよ！</p>
      <div className="reward-wrap">
        <GoldBurst />
        <div className="reward" aria-hidden="true">
          {spot.reward.emoji}
        </div>
        <span className="hanko" aria-hidden="true">
          クリア
        </span>
      </div>
      <p className="reward-label">「{spot.reward.label}」をゲット！</p>
      {allCleared ? (
        <button type="button" className="btn btn-primary" onClick={onComplete}>
          コンプリート！
        </button>
      ) : (
        <button type="button" className="btn btn-primary" onClick={onBackToMap}>
          地図にもどる
        </button>
      )}
    </main>
  )
}
