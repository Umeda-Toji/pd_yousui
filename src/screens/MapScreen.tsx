import { lazy, Suspense, useEffect, useRef } from 'react'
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

/**
 * 地図画面。画面いっぱいに地図を出し、進捗・目標・ボタンはゲームの HUD（地図に重ねた表示）にする。
 * 上: 進捗ゲージと位置情報の案内、下: 目標までの距離とボタン
 */
export function MapScreen(props: Props) {
  const { course, spots, clearedIds, position, nearest, canStartMission } = props
  const allCleared = spots.length > 0 && spots.every((s) => clearedIds.includes(s.id))
  const screenRef = useRef<HTMLElement>(null)
  const topRef = useRef<HTMLDivElement>(null)
  const bottomRef = useRef<HTMLDivElement>(null)

  // スポットに近づいてマークが出たら、上に「はっけん！」のお知らせを少しだけ出す（CSS の動きで 3 秒後に消える）
  const toastSpot = props.nearbySpotId ? spots.find((s) => s.id === props.nearbySpotId) : null

  // HUD の高さを CSS に渡す（地図のクレジット表示や「現在地」ボタンを HUD と重ならない位置に置くため）
  useEffect(() => {
    const screen = screenRef.current
    const top = topRef.current
    const bottom = bottomRef.current
    if (!screen || !top || !bottom) return
    const update = () => {
      screen.style.setProperty('--hud-top-h', `${top.offsetHeight}px`)
      screen.style.setProperty('--hud-bottom-h', `${bottom.offsetHeight}px`)
    }
    update()
    const ro = new ResizeObserver(update)
    ro.observe(top)
    ro.observe(bottom)
    return () => ro.disconnect()
  }, [])

  // 下のパネルに出す「次に行くスポット」と、その下の一言
  let targetName: string | null = null
  let targetDistance: string | null = null
  let targetText = '現在地がわかると、いちばん近いスポットまでの距離が出ます'
  if (allCleared) {
    targetText = 'すべてのスポットをクリアしました'
  } else if (canStartMission && nearest) {
    targetName = nearest.spot.name
    targetText = '地図のマークをタップするとミッションが始まります'
  } else if (nearest && position) {
    targetName = nearest.spot.name
    targetDistance = formatDistance(nearest.distanceM)
    targetText = 'いちばん近い、まだクリアしていないスポット'
  }

  return (
    <main ref={screenRef} className="map-screen hud-screen">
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

      <div ref={topRef} className="hud hud-top">
        <div className="hud-panel">
          <ProgressBar cleared={clearedIds.length} total={spots.length} />
        </div>
        <GeoStatus
          error={props.geoError}
          gpsPosition={props.gpsPosition}
          usingDebugPosition={props.usingDebugPosition}
          onClearDebugPosition={props.onClearDebugPosition}
          onRetry={props.onRetryGeo}
        />
        {toastSpot && (
          <div key={toastSpot.id} className="discover-toast" role="status">
            <strong>スポットはっけん！</strong>
            <span>{toastSpot.name}のマークをタップしよう</span>
          </div>
        )}
        {props.debug && !props.usingDebugPosition && (
          <div className="banner banner-debug">デバッグ：地図をタップ／長押しすると現在地を動かせます</div>
        )}
      </div>

      <div ref={bottomRef} className="hud hud-bottom">
        <div className={`hud-panel hud-target${canStartMission ? ' is-alert' : ''}`} aria-live="polite">
          <div className="hud-target-body">
            {targetName && <strong className="hud-target-name">{targetName}</strong>}
            <span className="hud-target-text">{targetText}</span>
          </div>
          {targetDistance && <span className="hud-target-distance">{targetDistance}</span>}
        </div>
        <div className="hud-actions">
          <button type="button" className="btn hud-icon-btn" onClick={props.onOpenList} aria-label="スポット一覧">
            一覧
          </button>
          {allCleared ? (
            <button type="button" className="btn btn-primary hud-main-btn" onClick={props.onOpenComplete}>
              コンプリート！
            </button>
          ) : (
            <button
              type="button"
              className={`btn btn-primary hud-main-btn${canStartMission ? ' is-ready' : ''}`}
              disabled={!canStartMission}
              onClick={props.onStartMission}
            >
              {canStartMission ? 'ミッション開始' : `スポットに近づこう（${props.triggerRadiusM}m以内）`}
            </button>
          )}
          <button type="button" className="btn hud-icon-btn" onClick={props.onHome} aria-label="ホーム">
            ホーム
          </button>
        </div>
      </div>
    </main>
  )
}
