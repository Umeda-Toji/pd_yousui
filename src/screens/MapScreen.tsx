import { lazy, Suspense } from 'react'
import type { Course, GeoError, LatLng, Position, Spot } from '../types'
import { ProgressBar } from '../components/ProgressBar'
import { GeoStatus } from '../components/GeoStatus'
import { formatDistance } from '../lib/distance'

// 地図（MapLibre）と 3D キャラクターは大きいので、地図画面を開いたときに読み込む
const GameMap = lazy(() => import('../components/GameMap').then((m) => ({ default: m.GameMap })))

type Props = {
  course: Course
  triggerRadiusM: number
  spots: Spot[]
  clearedIds: string[]
  position: Position | null
  gpsPosition: Position | null
  geoError: GeoError | null
  debug: boolean
  usingDebugPosition: boolean
  nearest: { spot: Spot; distanceM: number } | null
  canStartMission: boolean
  /** 近くにいるスポット（地図にタップできるマークを出す） */
  nearbySpotId: string | null
  onStartMission: () => void
  onSetDebugPosition: (p: LatLng) => void
  onClearDebugPosition: () => void
  onRetryGeo: () => void
  onOpenList: () => void
  onOpenComplete: () => void
  onHome: () => void
}

export function MapScreen(props: Props) {
  const { course, spots, clearedIds, position, nearest, canStartMission } = props
  const allCleared = spots.length > 0 && spots.every((s) => clearedIds.includes(s.id))

  let nearestText = '現在地がわかると、スポットまでの距離が出ます'
  if (allCleared) nearestText = '🎉 すべてのスポットをクリアしたよ！'
  else if (canStartMission) nearestText = '❗ 近くにマークが出たよ！タップしてミッションに挑戦しよう'
  else if (nearest && position) nearestText = `いちばん近いスポットまで ${formatDistance(nearest.distanceM)}`

  return (
    <main className="screen map-screen">
      <header className="map-header">
        <ProgressBar cleared={clearedIds.length} total={spots.length} />
        <GeoStatus
          error={props.geoError}
          gpsPosition={props.gpsPosition}
          usingDebugPosition={props.usingDebugPosition}
          onClearDebugPosition={props.onClearDebugPosition}
          onRetry={props.onRetryGeo}
        />
        {props.debug && !props.usingDebugPosition && (
          <div className="banner banner-debug">🛠 デバッグ：地図をタップ／長押しすると現在地を動かせます</div>
        )}
      </header>

      <Suspense fallback={<div className="map-wrap map-loading">地図を読みこみ中…</div>}>
        <GameMap
          course={course}
          spots={spots}
          clearedIds={clearedIds}
          position={position}
          onMapClick={props.debug ? props.onSetDebugPosition : undefined}
          nearbySpotId={props.nearbySpotId}
          onSpotTap={props.onStartMission}
        />
      </Suspense>

      <footer className="map-footer">
        <p className="nearest" aria-live="polite">
          {nearestText}
        </p>
        {allCleared ? (
          <button type="button" className="btn btn-primary" onClick={props.onOpenComplete}>
            コンプリート！
          </button>
        ) : (
          <button type="button" className="btn btn-primary" disabled={!canStartMission} onClick={props.onStartMission}>
            {canStartMission ? 'ミッション開始' : `スポットに近づこう（${props.triggerRadiusM}m以内）`}
          </button>
        )}
        <div className="btn-row">
          <button type="button" className="btn" onClick={props.onOpenList}>
            スポット一覧
          </button>
          <button type="button" className="btn" onClick={props.onHome}>
            ホーム
          </button>
        </div>
      </footer>
    </main>
  )
}
