import type { Spot } from '../types'
import { RubyText } from '../components/RubyText'

type Props = { spot: Spot; onOk: () => void; onLater: () => void }

/** スポットに近づいたときに出るミッション（地図の上に重ねて表示） */
export function MissionScreen({ spot, onOk, onLater }: Props) {
  return (
    <div className="overlay" role="dialog" aria-modal="true" aria-labelledby="mission-title">
      <div className="card mission">
        <p className="eyebrow">ミッション発生！</p>
        <h2 id="mission-title">{spot.name}</h2>
        <p className="mission-text">
          <RubyText text={spot.mission} />
        </p>
        <p className="note">🚶 まず立ち止まってから進めよう</p>
        <button type="button" className="btn btn-primary" onClick={onOk}>
          OK
        </button>
        <button type="button" className="btn" onClick={onLater}>
          あとで
        </button>
      </div>
    </div>
  )
}
