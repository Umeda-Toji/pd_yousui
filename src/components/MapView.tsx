import { useEffect, useRef, useState } from 'react'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import type { Course, LatLng, Position, Spot } from '../types'
import { CharacterLayer } from './CharacterLayer'

type Props = {
  course: Course
  spots: Spot[]
  clearedIds: string[]
  position: Position | null
  /** デバッグモードのときだけ渡す。地図クリック／長押しで疑似現在地を設定 */
  onMapClick?: (p: LatLng) => void
}

function pinIcon(cleared: boolean, spot: Spot) {
  // 色だけで区別しないよう、未クリアは「?」、クリア済みは「✓」とバッジ絵文字を表示
  const html = cleared
    ? `<div class="pin pin-done" aria-label="クリア済み"><span>${spot.reward.emoji}</span><b>✓</b></div>`
    : `<div class="pin pin-todo" aria-label="未クリア"><span>?</span></div>`
  return L.divIcon({ html, className: 'pin-wrap', iconSize: [44, 44], iconAnchor: [22, 44], popupAnchor: [0, -40] })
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

export function MapView({ course, spots, clearedIds, position, onMapClick }: Props) {
  const containerRef = useRef<HTMLDivElement>(null)
  const mapRef = useRef<L.Map | null>(null)
  const spotLayerRef = useRef<L.LayerGroup | null>(null)
  const meLayerRef = useRef<L.LayerGroup | null>(null)
  const clickRef = useRef(onMapClick)
  // CharacterLayer に渡すため、地図は state にも持つ
  const [map, setMap] = useState<L.Map | null>(null)
  // 3D キャラクターを表示できたら青い点は出さない（読み込み前・失敗時は青い点）
  const [characterReady, setCharacterReady] = useState(false)

  useEffect(() => {
    clickRef.current = onMapClick
  }, [onMapClick])

  // 地図の初期化（コースの範囲に合わせる）
  useEffect(() => {
    if (!containerRef.current) return
    const map = L.map(containerRef.current).setView([course.center.lat, course.center.lng], course.zoom)
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
    }).addTo(map)
    if (spots.length > 0) {
      map.fitBounds(L.latLngBounds(spots.map((s) => [s.lat, s.lng])), { padding: [48, 48], maxZoom: course.zoom })
    }
    spotLayerRef.current = L.layerGroup().addTo(map)
    // 現在地はピン（markerPane: z-index 600）より上に描く
    map.createPane('me').style.zIndex = '650'
    meLayerRef.current = L.layerGroup().addTo(map)
    // contextmenu はスマホの長押しでも発生する
    const handleClick = (e: L.LeafletMouseEvent) => {
      clickRef.current?.({ lat: e.latlng.lat, lng: e.latlng.lng })
    }
    map.on('click', handleClick)
    map.on('contextmenu', handleClick)
    mapRef.current = map
    setMap(map)
    return () => {
      setMap(null)
      map.remove()
      mapRef.current = null
    }
  }, [course, spots])

  // スポットのピン
  useEffect(() => {
    const layer = spotLayerRef.current
    if (!layer) return
    layer.clearLayers()
    for (const s of spots) {
      const cleared = clearedIds.includes(s.id)
      L.marker([s.lat, s.lng], { icon: pinIcon(cleared, s), title: s.name })
        .bindPopup(popupContent(s, cleared))
        .addTo(layer)
    }
  }, [spots, clearedIds])

  // 現在地（青い点＋精度の円）
  useEffect(() => {
    const layer = meLayerRef.current
    if (!layer) return
    layer.clearLayers()
    if (!position) return
    if (position.accuracyM) {
      L.circle([position.lat, position.lng], {
        radius: position.accuracyM,
        color: '#1e88e5',
        weight: 1,
        fillOpacity: 0.1,
        interactive: false,
        pane: 'me',
      }).addTo(layer)
    }
    if (characterReady) return
    L.circleMarker([position.lat, position.lng], {
      radius: 9,
      color: '#fff',
      weight: 3,
      fillColor: '#1e88e5',
      fillOpacity: 1,
      interactive: false,
      pane: 'me',
    }).addTo(layer)
  }, [position, characterReady])

  const recenter = () => {
    if (position) mapRef.current?.setView([position.lat, position.lng], Math.max(mapRef.current.getZoom(), 17))
  }

  return (
    <div className="map-wrap">
      <div ref={containerRef} className="map" />
      <CharacterLayer map={map} position={position} onReady={setCharacterReady} />
      <button type="button" className="map-locate" onClick={recenter} disabled={!position} aria-label="現在地にもどる">
        <span aria-hidden="true">◎</span>
        現在地
      </button>
    </div>
  )
}
