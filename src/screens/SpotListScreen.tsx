import type { Position, Spot } from '../types'
import { distanceM, formatDistance } from '../lib/distance'

type Props = { spots: Spot[]; clearedIds: string[]; position: Position | null; onBack: () => void }

export function SpotListScreen({ spots, clearedIds, position, onBack }: Props) {
  return (
    <main className="screen list">
      <h2>スポット一覧</h2>
      <ul className="spot-list">
        {spots.map((s, i) => {
          const cleared = clearedIds.includes(s.id)
          return (
            <li key={s.id} className={cleared ? 'done' : ''}>
              <span className="spot-icon" aria-hidden="true">
                {cleared ? s.reward.emoji : '？'}
              </span>
              <span className="spot-name">
                {i + 1}. {s.name}
                <small>
                  {cleared ? '✓ クリア済み' : 'まだ'}
                  {position && ` ・ ${formatDistance(distanceM(position, s))}`}
                </small>
              </span>
            </li>
          )
        })}
      </ul>
      <button type="button" className="btn btn-primary" onClick={onBack}>
        地図にもどる
      </button>
    </main>
  )
}
