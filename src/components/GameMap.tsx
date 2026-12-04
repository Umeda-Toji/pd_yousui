import { useEffect, useRef, useState } from 'react'
import { AttributionControl, LngLatBounds, Map as MapLibreMap, Marker, Popup, setWorkerUrl, type GeoJSONSource, type MapMouseEvent } from 'maplibre-gl'
import 'maplibre-gl/dist/maplibre-gl.css'
// 地図データを読む裏方（Web Worker）のファイル。Vite でまとめると場所が変わるので、場所を教える
import maplibreWorkerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url'
import type { Course, LatLng, Position, Spot } from '../types'
import { gameMapStyle } from '../lib/gameMapStyle'
import { CharacterMotion } from '../lib/characterMotion'
import type { CharacterLayer } from '../lib/character3d'

type Props = {
  course: Course
  spots: Spot[]
  clearedIds: string[]
  position: Position | null
  /** デバッグモードのときだけ渡す。地図クリック／長押しで疑似現在地を設定 */
  onMapClick?: (p: LatLng) => void
}

/** 主人公を追いかけるときのカメラ */
const FOLLOW_ZOOM = 17.6
const FOLLOW_PITCH = 60
/** 主人公を画面の少し下に置き、進む先（奥）を広く見せる。上側の余白の割合 */
const TOP_PADDING_RATIO = 0.28

function pinElement(cleared: boolean, spot: Spot) {
  // 色だけで区別しないよう、未クリアは「?」、クリア済みは「✓」とバッジ絵文字を表示
  const el = document.createElement('div')
  el.className = 'pin-wrap'
  el.innerHTML = cleared
    ? `<div class="pin pin-done" aria-label="クリア済み"><span>${spot.reward.emoji}</span><b>✓</b></div>`
    : `<div class="pin pin-todo" aria-label="未クリア"><span>?</span></div>`
  el.title = spot.name
  return el
}

function popupContent(spot: Spot, cleared: boolean) {
  const el = document.createElement('div')
  const name = document.createElement('strong')
  name.textContent = spot.name
  const status = document.createElement('div')
  status.textContent = cleared ? `✓ クリア済み ${spot.reward.emoji}` : '？ まだクリアしていない'
  el.append(name, status)
  return el
}

// GeoJSON の最小限の型（@types/geojson を入れないため）
type Feature =
  | { type: 'Feature'; properties: object; geometry: { type: 'Polygon'; coordinates: [number, number][][] } }
  | { type: 'Feature'; properties: object; geometry: { type: 'Point'; coordinates: [number, number] } }
type FeatureCollection = { type: 'FeatureCollection'; features: Feature[] }

/** 中心 p、半径 r（m）の円を多角形で表す（位置の精度の円用） */
function circlePolygon(p: LatLng, r: number): Feature {
  const pts: [number, number][] = []
  const dLat = r / 111320
  const dLng = r / (111320 * Math.cos((p.lat * Math.PI) / 180))
  for (let i = 0; i <= 48; i++) {
    const a = (i / 48) * 2 * Math.PI
    pts.push([p.lng + dLng * Math.cos(a), p.lat + dLat * Math.sin(a)])
  }
  return { type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [pts] } }
}

setWorkerUrl(maplibreWorkerUrl)

const EMPTY: FeatureCollection = { type: 'FeatureCollection', features: [] }

/** ゲーム用の地図。主人公を 3D で立たせ、カメラが後ろから追いかける */
export function GameMap({ course, spots, clearedIds, position, onMapClick }: Props) {
  const containerRef = useRef<HTMLDivElement>(null)
  const mapRef = useRef<MapLibreMap | null>(null)
  const markersRef = useRef<Marker[]>([])
  const motionRef = useRef(new CharacterMotion())
  const followRef = useRef(true)
  const clickRef = useRef(onMapClick)
  const [loaded, setLoaded] = useState(false)
  // 3D キャラクターを表示できたら青い点は出さない（読み込み前・失敗時は青い点）
  const [characterReady, setCharacterReady] = useState(false)
  const [following, setFollowing] = useState(true)

  useEffect(() => {
    clickRef.current = onMapClick
  }, [onMapClick])

  // 地図の初期化
  useEffect(() => {
    if (!containerRef.current) return
    const map = new MapLibreMap({
      container: containerRef.current,
      style: gameMapStyle,
      center: [course.center.lng, course.center.lat],
      zoom: course.zoom,
      pitch: 45,
      maxPitch: 70,
      minZoom: 12,
      maxZoom: 19.5,
      attributionControl: false,
    })
    // 地図のクレジット（© OpenStreetMap contributors など）は必ず出す。「現在地」ボタンと重ならないよう左下に置く
    map.addControl(new AttributionControl({ compact: true }), 'bottom-left')
    if (spots.length > 0) {
      const b = new LngLatBounds()
      for (const s of spots) b.extend([s.lng, s.lat])
      map.fitBounds(b, { padding: 48, maxZoom: course.zoom, pitch: 45, duration: 0 })
    }
    const updatePadding = () => {
      map.setPadding({ top: map.getContainer().clientHeight * TOP_PADDING_RATIO, bottom: 0, left: 0, right: 0 })
    }
    updatePadding()
    map.on('resize', updatePadding)
    const handleClick = (e: MapMouseEvent) => {
      clickRef.current?.({ lat: e.lngLat.lat, lng: e.lngLat.lng })
    }
    map.on('click', handleClick)
    map.on('contextmenu', handleClick) // スマホの長押しでも発生する
    // 自分で地図を動かしたら、主人公を追いかけるのをやめる（「現在地」ボタンで戻す）
    map.on('dragstart', () => {
      followRef.current = false
      setFollowing(false)
    })
    map.on('load', () => {
      // 位置の精度の円と、キャラクターが出せないときの青い点
      map.addSource('me', { type: 'geojson', data: EMPTY })
      map.addLayer({
        id: 'me-accuracy',
        type: 'fill',
        source: 'me',
        filter: ['==', ['geometry-type'], 'Polygon'],
        paint: { 'fill-color': '#1e88e5', 'fill-opacity': 0.12, 'fill-outline-color': '#1e88e5' },
      })
      map.addLayer({
        id: 'me-dot',
        type: 'circle',
        source: 'me',
        filter: ['==', ['geometry-type'], 'Point'],
        paint: { 'circle-radius': 9, 'circle-color': '#1e88e5', 'circle-stroke-color': '#fff', 'circle-stroke-width': 3 },
      })
      // クレジットは最初は「i」マークだけにたたむ（押すと開く）
      map.getContainer().querySelector('.maplibregl-ctrl-attrib')?.classList.remove('maplibregl-compact-show')
      setLoaded(true)
    })
    mapRef.current = map
    // 開発中だけ、ブラウザの開発者ツールから地図を操作できるようにする（本番のビルドには入らない）
    if (import.meta.env.DEV) (window as unknown as { __gameMap?: MapLibreMap }).__gameMap = map

    // 主人公（three.js は大きいので後から読み込む）
    let layer: CharacterLayer | null = null
    let cancelled = false
    import('../lib/character3d')
      .then(async ({ CharacterLayer, loadCharacterModel }) => {
        const model = await loadCharacterModel(`${import.meta.env.BASE_URL}models/explorer.glb`)
        if (cancelled) return
        layer = new CharacterLayer(model)
        const add = () => {
          if (cancelled || !layer) return
          map.addLayer(layer)
          setCharacterReady(true)
        }
        if (map.isStyleLoaded()) add()
        else map.once('load', add)
      })
      .catch((e) => console.error('キャラクターの読み込みに失敗しました', e))

    // 毎フレーム: 主人公を進め、追いかけモードならカメラを主人公に合わせる
    let raf = 0
    let last = performance.now()
    let lastCenter: LatLng | null = null
    const tick = (now: number) => {
      raf = requestAnimationFrame(tick)
      const dt = Math.min((now - last) / 1000, 0.1)
      last = now
      const state = motionRef.current.update(dt)
      layer?.setState(state)
      if (!state) return
      const moved = !lastCenter || lastCenter.lat !== state.pos.lat || lastCenter.lng !== state.pos.lng
      if (followRef.current && moved && !map.isZooming() && !map.isRotating()) {
        map.jumpTo({ center: [state.pos.lng, state.pos.lat] })
        lastCenter = state.pos
      } else if (moved) {
        map.triggerRepaint()
        lastCenter = state.pos
      }
    }
    raf = requestAnimationFrame(tick)

    return () => {
      cancelled = true
      cancelAnimationFrame(raf)
      markersRef.current = []
      map.remove()
      mapRef.current = null
    }
  }, [course, spots])

  // 新しい現在地を主人公の目的地にする
  useEffect(() => {
    if (position) motionRef.current.setTarget(position, performance.now())
  }, [position])

  // はじめて現在地がわかったら、主人公の所へカメラを寄せる
  const hasPosition = position !== null
  useEffect(() => {
    const map = mapRef.current
    if (!map || !hasPosition || !followRef.current) return
    const p = motionRef.current.update(0)?.pos
    if (p) map.easeTo({ center: [p.lng, p.lat], zoom: FOLLOW_ZOOM, pitch: FOLLOW_PITCH, duration: 1200 })
  }, [hasPosition])

  // 位置の精度の円と青い点
  useEffect(() => {
    const src = mapRef.current?.getSource('me') as GeoJSONSource | undefined
    if (!loaded || !src) return
    if (!position) {
      src.setData(EMPTY)
      return
    }
    const features: Feature[] = []
    if (position.accuracyM) features.push(circlePolygon(position, position.accuracyM))
    if (!characterReady) {
      features.push({ type: 'Feature', properties: {}, geometry: { type: 'Point', coordinates: [position.lng, position.lat] } })
    }
    src.setData({ type: 'FeatureCollection', features })
  }, [position, loaded, characterReady])

  // スポットのピン
  useEffect(() => {
    const map = mapRef.current
    if (!map) return
    for (const m of markersRef.current) m.remove()
    markersRef.current = spots.map((s) => {
      const cleared = clearedIds.includes(s.id)
      return new Marker({ element: pinElement(cleared, s), anchor: 'bottom' })
        .setLngLat([s.lng, s.lat])
        .setPopup(new Popup({ offset: 40, closeButton: true }).setDOMContent(popupContent(s, cleared)))
        .addTo(map)
    })
  }, [spots, clearedIds])

  const recenter = () => {
    const map = mapRef.current
    const p = motionRef.current.update(0)?.pos
    if (!map || !p) return
    followRef.current = true
    setFollowing(true)
    map.easeTo({ center: [p.lng, p.lat], zoom: Math.max(map.getZoom(), FOLLOW_ZOOM), pitch: FOLLOW_PITCH, duration: 800 })
  }

  return (
    <div className="map-wrap">
      <div ref={containerRef} className="map" />
      <button
        type="button"
        className={`map-locate${following && position ? ' is-following' : ''}`}
        onClick={recenter}
        disabled={!position}
        aria-label="現在地にもどる"
      >
        <span aria-hidden="true">◎</span>
        現在地
      </button>
    </div>
  )
}
