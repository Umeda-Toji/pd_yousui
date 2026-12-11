import { useCallback, useEffect, useMemo, useState } from 'react'
import type { LatLng, Position, Screen, Spot, SpotsData } from './types'
import { useGeolocation } from './hooks/useGeolocation'
import { useProgress } from './hooks/useProgress'
import { distanceM } from './lib/distance'
import { clearLog, logClear, logStart } from './lib/log'
import { HomeScreen } from './screens/HomeScreen'
import { MapScreen } from './screens/MapScreen'
import { MissionScreen } from './screens/MissionScreen'
import { QuizScreen } from './screens/QuizScreen'
import { ClearScreen } from './screens/ClearScreen'
import { CompleteScreen } from './screens/CompleteScreen'
import { SpotListScreen } from './screens/SpotListScreen'
import { DebugScreen } from './screens/DebugScreen'
import { WaterWipe } from './components/WaterWipe'
import { useWaterWipe } from './hooks/useWaterWipe'

const params = new URLSearchParams(window.location.search)
/** ?debug=1 のときだけ、地図クリックで疑似現在地を設定できる */
const DEBUG = params.get('debug') === '1'
/** ?radius=50 のように判定距離（m）を一時的に上書きできる（検証用） */
const RADIUS_OVERRIDE = Number(params.get('radius')) > 0 ? Number(params.get('radius')) : null

/** 画面の切り替えは、用水の水が画面を流れる演出（WaterWipe）をはさんで行う */
export default function App() {
  const [screen, setScreenNow] = useState<Screen>('home')
  const { phase, go } = useWaterWipe(setScreenNow)
  return (
    <>
      <Screens screen={screen} setScreen={go} />
      <WaterWipe phase={phase} />
    </>
  )
}

function Screens({ screen, setScreen }: { screen: Screen; setScreen: (next: Screen) => void }) {
  const [data, setData] = useState<SpotsData | null>(null)
  const [loadError, setLoadError] = useState(false)
  const [started, setStarted] = useState(false)
  const [activeSpotId, setActiveSpotId] = useState<string | null>(null)
  const [debugPosition, setDebugPosition] = useState<Position | null>(null)
  // ミッション画面を開いているスポット。近くのスポットのマークをタップすると開く
  const [missionOpenId, setMissionOpenId] = useState<string | null>(null)

  const { clearedIds, markCleared, reset } = useProgress()
  const geo = useGeolocation(started)

  useEffect(() => {
    fetch(`${import.meta.env.BASE_URL}data/spots.json`, { cache: 'no-cache' })
      .then((r) => {
        if (!r.ok) throw new Error(String(r.status))
        return r.json() as Promise<SpotsData>
      })
      .then(setData)
      .catch(() => setLoadError(true))
  }, [])

  const spots = data?.spots
  const triggerRadiusM = RADIUS_OVERRIDE ?? data?.course.triggerRadiusM ?? 30
  const position = debugPosition ?? geo.position

  // 最も近い未クリアスポット
  const nearest = useMemo(() => {
    if (!spots || !position) return null
    let best: { spot: Spot; distanceM: number } | null = null
    for (const s of spots) {
      if (clearedIds.includes(s.id)) continue
      const d = distanceM(position, s)
      if (!best || d < best.distanceM) best = { spot: s, distanceM: d }
    }
    return best
  }, [spots, position, clearedIds])

  // 判定距離に入ったスポット。地図のこのスポットに、タップできるマークが出る
  const nearbyId = nearest && nearest.distanceM <= triggerRadiusM ? nearest.spot.id : null
  // ミッション画面は、マーク（または下の「ミッション開始」ボタン）を押したときだけ出す。範囲から出たら閉じる
  const missionSpot = screen === 'map' && nearbyId && missionOpenId === nearbyId ? nearest!.spot : null

  // マークが出たら振動で知らせる（画面を見続けなくてよいように）
  useEffect(() => {
    if (nearbyId) navigator.vibrate?.(200)
  }, [nearbyId])

  const activeSpot = spots?.find((s) => s.id === activeSpotId) ?? null
  const allCleared = !!spots && spots.length > 0 && spots.every((s) => clearedIds.includes(s.id))

  const handleStart = () => {
    setStarted(true)
    logStart(geo.position?.accuracyM ?? null)
    setScreen('map')
  }

  const handleReset = () => {
    if (!window.confirm('クリアの記録と検証ログを消します。よろしいですか？')) return
    reset()
    clearLog()
    setDebugPosition(null)
  }

  const handleSetDebugPosition = useCallback((p: LatLng) => {
    setDebugPosition({ ...p, accuracyM: null })
  }, [])

  if (screen === 'home') {
    return (
      <HomeScreen
        courseName={data?.course.name ?? null}
        onStart={handleStart}
        onReset={handleReset}
        onOpenDebug={() => setScreen('debug')}
      />
    )
  }

  if (screen === 'debug') {
    return (
      <DebugScreen
        debug={DEBUG}
        triggerRadiusM={data ? triggerRadiusM : null}
        gpsPosition={geo.position}
        debugPosition={debugPosition}
        onBack={() => setScreen(started ? 'map' : 'home')}
      />
    )
  }

  if (!data || !spots) {
    return (
      <main className="screen">
        {loadError ? (
          <p className="banner banner-error">スポットのデータを読みこめませんでした。ページを再読み込みしてください。</p>
        ) : (
          <p>読みこみ中…</p>
        )}
        <button type="button" className="btn" onClick={() => setScreen('home')}>
          ホーム
        </button>
      </main>
    )
  }

  if (screen === 'quiz' && activeSpot) {
    return (
      <QuizScreen
        key={activeSpot.id}
        spot={activeSpot}
        onCorrect={() => {
          markCleared(activeSpot.id)
          // 疑似現在地でクリアしたときは精度を記録しない
          logClear(activeSpot.id, debugPosition ? null : (geo.position?.accuracyM ?? null))
        }}
        onNext={() => setScreen('clear')}
        onBack={() => setScreen('map')}
      />
    )
  }

  if (screen === 'clear' && activeSpot) {
    return (
      <ClearScreen
        spot={activeSpot}
        allCleared={allCleared}
        onBackToMap={() => setScreen('map')}
        onComplete={() => setScreen('complete')}
      />
    )
  }

  if (screen === 'complete') {
    return <CompleteScreen spots={spots} onBackToMap={() => setScreen('map')} onHome={() => setScreen('home')} />
  }

  if (screen === 'list') {
    return (
      <SpotListScreen spots={spots} clearedIds={clearedIds} position={position} onBack={() => setScreen('map')} />
    )
  }

  return (
    <>
      <MapScreen
        course={data.course}
        triggerRadiusM={triggerRadiusM}
        spots={spots}
        clearedIds={clearedIds}
        position={position}
        gpsPosition={geo.position}
        geoError={geo.error}
        debug={DEBUG}
        usingDebugPosition={debugPosition !== null}
        nearest={nearest}
        canStartMission={nearbyId !== null}
        nearbySpotId={nearbyId}
        onStartMission={() => setMissionOpenId(nearbyId)}
        onSetDebugPosition={handleSetDebugPosition}
        onClearDebugPosition={() => setDebugPosition(null)}
        onRetryGeo={geo.retry}
        onOpenList={() => setScreen('list')}
        onOpenComplete={() => setScreen('complete')}
        onHome={() => setScreen('home')}
      />
      {missionSpot && (
        <MissionScreen
          spot={missionSpot}
          onOk={() => {
            setActiveSpotId(missionSpot.id)
            setMissionOpenId(null)
            setScreen('quiz')
          }}
          onLater={() => setMissionOpenId(null)}
        />
      )}
    </>
  )
}
