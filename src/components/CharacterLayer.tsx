import { useEffect, useRef } from 'react'
import type L from 'leaflet'
import type { LatLng } from '../types'
import { distanceM } from '../lib/distance'
import type { CharacterRenderer } from '../lib/character3d'

/** いちばんゆっくり歩く速さ（m/s） */
const MIN_MPS = 1.0
/** いちばん速く走る速さ（m/s）。約 54km/h（デバッグで遠くをタップしたとき用） */
const MAX_MPS = 15
/** 前回の更新からの時間をこの範囲（秒）に収めて速さを計算する。
 *  GPS は数秒おきに更新されるので、その間に移動した距離 ÷ 時間 ≒ 実際の速さになる */
const MIN_INTERVAL_S = 1
const MAX_INTERVAL_S = 6
/** これより遠くへ飛んだら歩かずにワープ（m） */
const TELEPORT_M = 300
/** GPS のぶれで足踏みしないよう、これより小さい移動は無視（m） */
const MIN_MOVE_M = 3
/** 着いたとみなす距離（m） */
const ARRIVE_M = 0.2

type Props = {
  map: L.Map | null
  /** 現在地（GPS かデバッグの疑似位置） */
  position: LatLng | null
  /** モデルの読み込みに成功したら true、失敗したら false */
  onReady: (ok: boolean) => void
}

/** 地図の上に重ねたキャンバスで、主人公を現在地まで歩かせる（速いときは走らせる） */
export function CharacterLayer({ map, position, onReady }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const targetRef = useRef<LatLng | null>(position)
  const shownRef = useRef<LatLng | null>(null) // 画面に描いている位置
  const speedRef = useRef(MIN_MPS) // 今の目的地へ向かう速さ（m/s）
  const lastUpdateRef = useRef<number | null>(null) // 前回目的地が変わった時刻（ms）
  const readyRef = useRef(onReady)

  useEffect(() => {
    readyRef.current = onReady
  }, [onReady])

  // 新しい現在地は「目的地」として覚え、そこへ向かう速さを決める。実際の移動はアニメーションの中で行う
  useEffect(() => {
    if (!position) return
    const t = targetRef.current
    if (t && distanceM(t, position) < MIN_MOVE_M) return
    const now = performance.now()
    const last = lastUpdateRef.current
    const intervalS = last === null ? MAX_INTERVAL_S : (now - last) / 1000
    lastUpdateRef.current = now
    // 今いる所から新しい位置までを、前回の更新からかかった時間で割った速さで進む
    const from = shownRef.current ?? position
    const speed = distanceM(from, position) / Math.min(MAX_INTERVAL_S, Math.max(MIN_INTERVAL_S, intervalS))
    speedRef.current = Math.min(MAX_MPS, Math.max(MIN_MPS, speed))
    targetRef.current = position
  }, [position])

  useEffect(() => {
    const canvas = canvasRef.current
    if (!map || !canvas) return
    let renderer: CharacterRenderer | null = null
    let raf = 0
    let cancelled = false
    let zooming = false
    let heading = 0
    let last = performance.now()

    const onZoomStart = () => (zooming = true)
    const onZoomEnd = () => (zooming = false)
    map.on('zoomstart', onZoomStart)
    map.on('zoomend', onZoomEnd)

    const resize = () => {
      const r = canvas.getBoundingClientRect()
      renderer?.setSize(r.width, r.height)
    }
    const observer = new ResizeObserver(resize)
    observer.observe(canvas)

    const tick = (now: number) => {
      raf = requestAnimationFrame(tick)
      if (!renderer) return
      const dt = Math.min((now - last) / 1000, 0.1)
      last = now
      const target = targetRef.current
      if (!target) {
        renderer.render({ x: 0, y: 0, moving: false, heading, speedMps: 0, visible: false })
        return
      }
      let shown = shownRef.current ?? target

      // 目的地に向かって進む
      let moving = false
      let speed = 0
      const d = distanceM(shown, target)
      if (d > TELEPORT_M) {
        shown = target
      } else if (d > ARRIVE_M) {
        speed = speedRef.current
        const k = Math.min(1, (speed * dt) / d)
        const from = map.latLngToContainerPoint([shown.lat, shown.lng])
        const to = map.latLngToContainerPoint([target.lat, target.lng])
        // 画面上の進む向き（0 = 下、右回りに正）
        if (Math.hypot(to.x - from.x, to.y - from.y) > 0.01) heading = Math.atan2(to.x - from.x, to.y - from.y)
        shown = { lat: shown.lat + (target.lat - shown.lat) * k, lng: shown.lng + (target.lng - shown.lng) * k }
        moving = true
      }
      shownRef.current = shown
      const p = map.latLngToContainerPoint([shown.lat, shown.lng])
      renderer.render({ x: p.x, y: p.y, moving, heading, speedMps: speed, visible: !zooming })
    }

    // three.js は大きいので、地図を開いたときに読み込む
    import('../lib/character3d')
      .then(async ({ CharacterRenderer }) => {
        if (cancelled) return
        const r = new CharacterRenderer(canvas)
        try {
          await r.load(`${import.meta.env.BASE_URL}models/explorer.glb`)
        } catch (e) {
          r.dispose()
          throw e
        }
        if (cancelled) {
          r.dispose()
          return
        }
        renderer = r
        resize()
        readyRef.current(true)
      })
      .catch((e) => {
        console.error('キャラクターの読み込みに失敗しました', e)
        if (!cancelled) readyRef.current(false)
      })
    raf = requestAnimationFrame(tick)

    return () => {
      cancelled = true
      cancelAnimationFrame(raf)
      observer.disconnect()
      map.off('zoomstart', onZoomStart)
      map.off('zoomend', onZoomEnd)
      renderer?.dispose()
    }
  }, [map])

  return <canvas ref={canvasRef} className="character-layer" aria-hidden="true" />
}
