import type { Spot } from '../types'
import { RubyText } from '../components/RubyText'
import { GoldBurst } from '../components/GoldBurst'

type Props = { spot: Spot; onOk: () => void; onLater: () => void }

/**
 * スポットに近づいてマークをタップしたときに出るミッション（地図の上に重ねて表示）。
 * 「ミッション発生！」の判子が押され、金箔が散ってから、巻物が上から開くように中身が出る（1 秒ほどで止まる）
 */
export function MissionScreen({ spot, onOk, onLater }: Props) {
  return (
    <div className="overlay mission-overlay" role="dialog" aria-modal="true" aria-labelledby="mission-title">
      <GoldBurst />
      <div className="card mission">
        <p className="mission-stamp">ミッション発生！</p>
        <h2 id="mission-title">{spot.name}</h2>
        <p className="mission-text">
          <RubyText text={spot.mission} />
        </p>
        <p className="note">まず立ち止まってから進めよう</p>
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
