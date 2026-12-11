import { useEffect, useRef, useState } from 'react'
import { AttributionControl, LngLatBounds, Map as MapLibreMap, Marker, Popup, setWorkerUrl, type GeoJSONSource, type MapMouseEvent } from 'maplibre-gl'
import 'maplibre-gl/dist/maplibre-gl.css'
// 地図データを読む裏方（Web Worker）のファイル。Vite でまとめると場所が変わるので、場所を教える
import maplibreWorkerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url'
import type { Course, LatLng, Position, Spot } from '../types'
import { gameMapStyle } from '../lib/gameMapStyle'
import { CharacterMotion } from '../lib/characterMotion'
import type { CharacterLayer } from '../lib/character3d'
import type { LandmarkLayer, LandmarkPlace } from '../lib/landmarks3d'
import type { CanalLayer, CanalLine, RoadLine } from '../lib/canals3d'

type Props = {
  course: Course
  spots: Spot[]
  clearedIds: string[]
  position: Position | null
  /** デバッグモードのときだけ渡す。地図クリック／長押しで疑似現在地を設定 */
  onMapClick?: (p: LatLng) => void
  /** 近くにいて、ミッションを始められるスポット（このスポットにタップできるマークを出す） */
  nearbySpotId?: string | null
  /** マークをタップしたとき */
  onSpotTap?: (spotId: string) => void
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

/** 近くに来たスポットに出す、タップできる大きなマーク */
function tapMarkElement(spot: Spot, onTap: () => void) {
  const el = document.createElement('button')
  el.type = 'button'
  el.className = 'tap-mark'
  el.setAttribute('aria-label', `${spot.name}のミッションを始める`)
  // 地図がこの要素の transform で位置を決めるので、はねる動きは内側の要素につける
  el.innerHTML =
    '<span class="tap-mark-body"><span class="tap-mark-ring" aria-hidden="true"></span>' +
    '<span class="tap-mark-icon" aria-hidden="true">!</span><span class="tap-mark-label">タップ！</span></span>'
  // 地図のクリック（デバッグモードの現在地の移動など）にならないよう、イベントを地図に伝えない
  for (const type of ['mousedown', 'touchstart', 'pointerdown', 'dblclick']) {
    el.addEventListener(type, (e) => e.stopPropagation())
  }
  el.addEventListener('click', (e) => {
    e.stopPropagation()
    onTap()
  })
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

/** 地図データの線（1 本または複数本）を、緯度経度の列の一覧にする */
function lineCoords(g: { type: string; coordinates?: unknown }): [number, number][][] {
  if (g.type === 'LineString') return [g.coordinates as [number, number][]]
  if (g.type === 'MultiLineString') return g.coordinates as [number, number][][]
  return []
}

setWorkerUrl(maplibreWorkerUrl)

const EMPTY: FeatureCollection = { type: 'FeatureCollection', features: [] }

/** ゲーム用の地図。主人公を 3D で立たせ、カメラが後ろから追いかける */
export function GameMap({ course, spots, clearedIds, position, onMapClick, nearbySpotId, onSpotTap }: Props) {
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

  const spotTapRef = useRef(onSpotTap)
  useEffect(() => {
    clickRef.current = onMapClick
    spotTapRef.current = onSpotTap
  }, [onMapClick, onSpotTap])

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
        paint: { 'fill-color': '#22d3ee', 'fill-opacity': 0.14, 'fill-outline-color': '#67e8f9' },
      })
      map.addLayer({
        id: 'me-dot',
        type: 'circle',
        source: 'me',
        filter: ['==', ['geometry-type'], 'Point'],
        // 現在地の点（要件どおり青。SF の画面でも目立つよう明るい青に白いふち）
        paint: { 'circle-radius': 9, 'circle-color': '#3b9dff', 'circle-stroke-color': '#e0f7ff', 'circle-stroke-width': 3 },
      })
      // クレジットは最初は「i」マークだけにたたむ（押すと開く）
      map.getContainer().querySelector('.maplibregl-ctrl-attrib')?.classList.remove('maplibregl-compact-show')
      setLoaded(true)
    })
    mapRef.current = map
    // 開発中だけ、ブラウザの開発者ツールから地図を操作できるようにする（本番のビルドには入らない）
    if (import.meta.env.DEV) (window as unknown as { __gameMap?: MapLibreMap }).__gameMap = map

    // 主人公と、神社・学校などの建物モデル（three.js は大きいので後から読み込む）
    let layer: CharacterLayer | null = null
    let landmarks: LandmarkLayer | null = null
    let cancelled = false
    const whenLoaded = (fn: () => void) => {
      if (map.isStyleLoaded()) fn()
      else map.once('load', fn)
    }
    import('../lib/character3d')
      .then(async ({ CharacterLayer, loadCharacterModel }) => {
        const model = await loadCharacterModel(`${import.meta.env.BASE_URL}models/explorer.glb`)
        if (cancelled) return
        layer = new CharacterLayer(model)
        whenLoaded(() => {
          if (cancelled || !layer) return
          map.addLayer(layer)
          setCharacterReady(true)
        })
      })
      .catch((e) => console.error('キャラクターの読み込みに失敗しました', e))

    // 用水（このゲームの主役）を石垣の水路として立体で描く。道が用水をまたぐ所には石の橋
    let canals: CanalLayer | null = null
    let canalLib: typeof import('../lib/canals3d') | null = null
    let canalSignature = ''
    const updateCanals = () => {
      if (!canals || !canalLib) return
      const { isCanalClass, isBridgeRoadClass } = canalLib
      const lines: CanalLine[] = []
      for (const f of map.querySourceFeatures('osm', { sourceLayer: 'waterway' })) {
        if (!isCanalClass(f.properties.class, f.properties.brunnel)) continue
        for (const coords of lineCoords(f.geometry)) lines.push({ cls: f.properties.class, coords })
      }
      const roads: RoadLine[] = []
      for (const f of map.querySourceFeatures('osm', { sourceLayer: 'transportation' })) {
        if (!isBridgeRoadClass(f.properties.class, f.properties.brunnel)) continue
        for (const coords of lineCoords(f.geometry)) roads.push({ cls: f.properties.class, coords })
      }
      // データもズームの段階も変わっていなければ作り直さない（作り直しは少し重い）
      const zoomStep = Math.round(map.getZoom() * 2) / 2
      const c = map.getCenter()
      const sig = `${lines.length}:${roads.length}:${zoomStep}:${c.lng.toFixed(2)},${c.lat.toFixed(2)}`
      if (sig === canalSignature) return
      canalSignature = sig
      canals.setData(lines, roads, c, zoomStep)
    }
    import('../lib/canals3d')
      .then(async (lib) => {
        const models = await lib.loadCanalModels(import.meta.env.BASE_URL)
        if (cancelled) return
        canalLib = lib
        canals = new lib.CanalLayer(models)
        whenLoaded(() => {
          if (cancelled || !canals) return
          // 地図の建物より先に描き、建物とは前後を正しく重ねる
          map.addLayer(canals, 'building')
          updateCanals()
          map.on('idle', updateCanals)
        })
        if (import.meta.env.DEV) (window as unknown as { __canals?: CanalLayer }).__canals = canals
      })
      .catch((e) => console.error('用水のモデルの読み込みに失敗しました', e))

    // 地図データの施設（POI）を集めて、建物モデルを立てる場所にする
    let landmarkLib: typeof import('../lib/landmarks3d') | null = null
    const updateLandmarks = () => {
      if (!landmarks || !landmarkLib) return
      const { landmarkKind, dedupePlaces } = landmarkLib
      const seen = new Set<string>()
      const places: LandmarkPlace[] = []
      for (const f of map.querySourceFeatures('osm', { sourceLayer: 'poi' })) {
        if (f.geometry.type !== 'Point') continue
        const kind = landmarkKind(f.properties.class, f.properties.subclass)
        if (!kind) continue
        const [lng, lat] = f.geometry.coordinates
        const key = `${kind}:${lng.toFixed(5)},${lat.toFixed(5)}`
        if (seen.has(key)) continue // 隣りあうタイルに同じ施設が入っていることがある
        seen.add(key)
        const name = String(f.properties['name:ja'] ?? f.properties.name ?? '')
        places.push({ key, kind, name, lng, lat })
      }
      landmarks.setPlaces(dedupePlaces(places))
    }
    import('../lib/landmarks3d')
      .then(async (lib) => {
        const models = await lib.loadLandmarkModels(import.meta.env.BASE_URL)
        if (cancelled || models.size === 0) return
        landmarkLib = lib
        landmarks = new lib.LandmarkLayer(models)
        whenLoaded(() => {
          if (cancelled || !landmarks) return
          // 主人公より先（下）に描く
          map.addLayer(landmarks, map.getLayer('character') ? 'character' : undefined)
          updateLandmarks()
          // 地図を動かして新しい場所のデータが読めたら集め直す
          map.on('idle', updateLandmarks)
        })
        if (import.meta.env.DEV) (window as unknown as { __landmarks?: LandmarkLayer }).__landmarks = landmarks
      })
      .catch((e) => console.error('建物モデルの読み込みに失敗しました', e))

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
      // 近くに来た未クリアのスポットは、ピンの代わりにタップできるマークを出す
      if (!cleared && s.id === nearbySpotId) {
        return new Marker({ element: tapMarkElement(s, () => spotTapRef.current?.(s.id)), anchor: 'bottom' })
          .setLngLat([s.lng, s.lat])
          .addTo(map)
      }
      return new Marker({ element: pinElement(cleared, s), anchor: 'bottom' })
        .setLngLat([s.lng, s.lat])
        .setPopup(new Popup({ offset: 40, closeButton: true }).setDOMContent(popupContent(s, cleared)))
        .addTo(map)
    })
  }, [spots, clearedIds, nearbySpotId])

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
