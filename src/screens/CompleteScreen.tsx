import { useState } from 'react'
import type { Spot } from '../types'
import { loadLog } from '../lib/log'

type Props = { spots: Spot[]; onBackToMap: () => void; onHome: () => void }

/** 開始から最後のクリアまでの時間 */
function elapsedText(): string | null {
  const log = loadLog()
  const clears = log.events.filter((e) => e.type === 'clear')
  if (!log.startedAt || clears.length === 0) return null
  const ms = new Date(clears[clears.length - 1].at).getTime() - new Date(log.startedAt).getTime()
  const min = Math.max(0, Math.round(ms / 60000))
  return min >= 60 ? `${Math.floor(min / 60)}時間${min % 60}分` : `${min}分`
}

// TODO: コンプリート画面の内容は別途決定（要件 4.5）。今は仮の表示。
export function CompleteScreen({ spots, onBackToMap, onHome }: Props) {
  const [elapsed] = useState(elapsedText)
  return (
    <main className="screen clear">
      <p className="clear-title">🎉 コンプリート！</p>
      <p>すべてのスポットをクリアしたよ。おつかれさま！</p>
      <div className="badges">
        {spots.map((s) => (
          <div key={s.id} className="badge">
            <span className="badge-emoji" aria-hidden="true">
              {s.reward.emoji}
            </span>
            <span className="badge-label">{s.reward.label}</span>
          </div>
        ))}
      </div>
      {elapsed && <p>かかった時間：{elapsed}</p>}
      <button type="button" className="btn btn-primary" onClick={onBackToMap}>
        地図にもどる
      </button>
      <button type="button" className="btn" onClick={onHome}>
        ホームへ
      </button>
    </main>
  )
}
