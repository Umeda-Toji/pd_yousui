// ゲーム用の地図デザイン（MapLibre のスタイル）。テーマは「未来都市を探検する」SF の世界。
// 地図データは OpenStreetMap（OpenFreeMap が無料・APIキー不要で配っているベクトルタイル）を使い、
// 建物・道・川・用水・公園などの位置や形はそのままに、見た目だけを描き直す。
//   - 地面は夜のような濃い紺色。道はふちが光るライン
//   - 現実の建物は、高さで色が変わる金属の構造物にし、屋上に光るパネル、足元に光る輪郭をつける
//   - 川・用水（このゲームの主役）は、いちばん明るいシアンで光らせる
// 文字（地名など）は出さない。フォントの読み込みも不要になる。
import type { StyleSpecification } from 'maplibre-gl'

const C = {
  ground: '#071425', // 何もない所
  town: '#0b1d33', // 住宅地
  business: '#0f2440', // 商業・工業地
  facility: '#13284a', // 学校・病院・競技場など
  park: '#0c3036', // 公園・芝生（暗い青緑）
  forest: '#0b3a35', // 森
  farm: '#10303a', // 田畑
  sand: '#1a2a44', // 砂地・グラウンド
  water: '#1ad8ff', // 川・池（光るシアン）
  waterEdge: '#9af4ff',
  waterGlow: '#00b7ff',
  road: '#0d2540', // 道の面
  bigRoad: '#123257', // 大きな道の面
  roadEdge: '#22d3ee', // 道のふち（光るライン）
  roadCenter: '#5eead4', // 大きな道の中央線
  path: '#2dd4bf', // 歩道・小道
  rail: '#e879f9', // 線路（マゼンタ）
  buildingLow: '#16264a', // 低い建物
  buildingMid: '#223a6e', // 中くらい
  buildingHigh: '#3b2a7e', // 高い建物（紫）
  roofLow: '#2bb8e0', // 屋上の光るパネル（低い建物）
  roofHigh: '#b07cf0', // 屋上の光るパネル（高い建物）
  outline: '#22d3ee', // 建物の足元の光る輪郭
  sky: '#030812',
  horizon: '#12386b',
  fog: '#0a1a33',
}

// ズームに合わせて線の太さを変える（z14 → z19）。
// 種類ごとに太さを変えるときは、ズームの補間を外側に置き、その中で種類を見分ける（MapLibre の決まり）
type Widths = { cases: [string[], number, number][]; other: [number, number] }
const width = (z14: number, z19: number) =>
  ['interpolate', ['exponential', 1.6], ['zoom'], 14, z14, 19, z19] as unknown as number
const widthByClass = ({ cases, other }: Widths) => {
  const at = (i: 0 | 1) => ['match', ['get', 'class'], ...cases.flatMap(([cls, a, b]) => [cls, i === 0 ? a : b]), other[i]]
  return ['interpolate', ['exponential', 1.6], ['zoom'], 14, at(0), 19, at(1)] as unknown as number
}

/** 道のふちの太さ（面より少し太くして、はみ出た分が光るふちに見える） */
const ROAD_EDGE = widthByClass({
  cases: [
    [['motorway', 'trunk', 'primary'], 4, 30],
    [['secondary', 'tertiary'], 3.5, 24],
  ],
  other: [2.5, 16],
})
const ROAD_FILL = widthByClass({
  cases: [
    [['motorway', 'trunk', 'primary'], 2.8, 26],
    [['secondary', 'tertiary'], 2.2, 20.5],
  ],
  other: [1.4, 13],
})
const ROAD_FILTER = [
  'all',
  ['!=', ['get', 'brunnel'], 'tunnel'],
  ['!', ['in', ['get', 'class'], ['literal', ['path', 'rail', 'transit', 'ferry']]]],
] as unknown as boolean

/** 建物の見た目の高さ（m）。高さのデータがない建物は 6m。景色が見通せるよう実際の 6 割にする */
const BUILDING_H = ['*', 0.6, ['max', ['coalesce', ['get', 'render_height'], 6], 4]] as unknown as number
const BUILDING_BASE = ['*', 0.6, ['coalesce', ['get', 'render_min_height'], 0]] as unknown as number
/** 建物の高さ（実際の値）で色を変える */
const byHeight = (low: string, mid: string, high: string) =>
  ['interpolate', ['linear'], ['coalesce', ['get', 'render_height'], 6], 4, low, 15, mid, 40, high] as unknown as string

export const GAME_MAP_ATTRIBUTION =
  '<a href="https://openfreemap.org" target="_blank" rel="noreferrer">OpenFreeMap</a> ' +
  '<a href="https://www.openmaptiles.org/" target="_blank" rel="noreferrer">© OpenMapTiles</a> ' +
  '<a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">© OpenStreetMap contributors</a>'

export const gameMapStyle: StyleSpecification = {
  version: 8,
  sources: {
    osm: {
      type: 'vector',
      url: 'https://tiles.openfreemap.org/planet',
      attribution: GAME_MAP_ATTRIBUTION,
    },
  },
  // 建物を青白い光で照らす（横の面が少し暗くなり、立体に見える）
  light: { anchor: 'viewport', color: '#a9d4ff', intensity: 0.35, position: [1.2, 200, 40] },
  // 遠くは夜空と青い霞に溶けこませる
  sky: {
    'sky-color': C.sky,
    'horizon-color': C.horizon,
    'fog-color': C.fog,
    'sky-horizon-blend': 0.7,
    'horizon-fog-blend': 0.6,
    'fog-ground-blend': 0.6,
  },
  layers: [
    { id: 'ground', type: 'background', paint: { 'background-color': C.ground } },
    {
      id: 'landuse',
      type: 'fill',
      source: 'osm',
      'source-layer': 'landuse',
      paint: {
        'fill-color': [
          'match',
          ['get', 'class'],
          ['residential', 'suburb', 'neighbourhood'],
          C.town,
          ['commercial', 'retail', 'industrial', 'railway'],
          C.business,
          ['school', 'university', 'college', 'hospital', 'stadium', 'pitch'],
          C.facility,
          ['cemetery'],
          C.park,
          C.town,
        ],
      },
    },
    {
      id: 'landcover',
      type: 'fill',
      source: 'osm',
      'source-layer': 'landcover',
      paint: {
        'fill-color': ['match', ['get', 'class'], 'wood', C.forest, 'farmland', C.farm, 'sand', C.sand, C.park],
      },
    },
    {
      id: 'park',
      type: 'fill',
      source: 'osm',
      'source-layer': 'park',
      paint: { 'fill-color': C.park, 'fill-outline-color': '#14b8a6' },
    },
    {
      id: 'water',
      type: 'fill',
      source: 'osm',
      'source-layer': 'water',
      filter: ['!=', ['get', 'brunnel'], 'tunnel'],
      paint: { 'fill-color': C.water, 'fill-opacity': 0.85, 'fill-outline-color': C.waterEdge },
    },
    // 川・用水（線のデータ）。このゲームの主役なので、ぼかした太い線を下に敷いて光らせる
    {
      id: 'waterway-glow',
      type: 'line',
      source: 'osm',
      'source-layer': 'waterway',
      filter: ['!=', ['get', 'brunnel'], 'tunnel'],
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: {
        'line-color': C.waterGlow,
        'line-width': widthByClass({ cases: [[['river'], 14, 60], [['canal'], 12, 52]], other: [10, 40] }),
        'line-blur': widthByClass({ cases: [[['river'], 10, 40], [['canal'], 9, 34]], other: [8, 26] }),
        'line-opacity': 0.55,
      },
    },
    {
      id: 'waterway',
      type: 'line',
      source: 'osm',
      'source-layer': 'waterway',
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: {
        'line-color': C.water,
        // stream / ditch / drain などは細め
        'line-width': widthByClass({ cases: [[['river'], 4, 26], [['canal'], 3.5, 22]], other: [2.5, 14] }),
        // 暗渠（地下を流れる所）は点線で薄く
        'line-opacity': ['case', ['==', ['get', 'brunnel'], 'tunnel'], 0.35, 1],
      },
    },
    // 道: ぼかした光るふち → 暗い面 → 大きな道は中央に点線
    {
      id: 'road-edge',
      type: 'line',
      source: 'osm',
      'source-layer': 'transportation',
      filter: ROAD_FILTER,
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: { 'line-color': C.roadEdge, 'line-width': ROAD_EDGE, 'line-blur': 1.5, 'line-opacity': 0.7 },
    },
    {
      id: 'road',
      type: 'line',
      source: 'osm',
      'source-layer': 'transportation',
      filter: ROAD_FILTER,
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: {
        'line-color': ['match', ['get', 'class'], ['motorway', 'trunk', 'primary', 'secondary'], C.bigRoad, C.road],
        'line-width': ROAD_FILL,
      },
    },
    {
      id: 'road-center',
      type: 'line',
      source: 'osm',
      'source-layer': 'transportation',
      minzoom: 15,
      filter: ['all', ['!=', ['get', 'brunnel'], 'tunnel'], ['in', ['get', 'class'], ['literal', ['motorway', 'trunk', 'primary', 'secondary', 'tertiary']]]],
      paint: { 'line-color': C.roadCenter, 'line-width': width(0.6, 2), 'line-dasharray': [4, 3], 'line-opacity': 0.6 },
    },
    {
      id: 'path',
      type: 'line',
      source: 'osm',
      'source-layer': 'transportation',
      filter: ['==', ['get', 'class'], 'path'],
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: { 'line-color': C.path, 'line-width': width(0.8, 4), 'line-dasharray': [2, 1.5], 'line-opacity': 0.75 },
    },
    {
      id: 'rail',
      type: 'line',
      source: 'osm',
      'source-layer': 'transportation',
      filter: ['all', ['in', ['get', 'class'], ['literal', ['rail', 'transit']]], ['!=', ['get', 'brunnel'], 'tunnel']],
      paint: { 'line-color': C.rail, 'line-width': width(1, 5), 'line-dasharray': [3, 2], 'line-opacity': 0.8 },
    },
    // 建物の足元の光る輪郭（SF の構造物が地面から浮かび上がって見える）
    {
      id: 'building-outline',
      type: 'line',
      source: 'osm',
      'source-layer': 'building',
      minzoom: 15,
      paint: { 'line-color': C.outline, 'line-width': width(0.6, 2.5), 'line-blur': 0.8, 'line-opacity': 0.55 },
    },
    // 現実の建物を、高さで色が変わる金属の構造物として立てる（形と位置はそのまま）
    {
      id: 'building',
      type: 'fill-extrusion',
      source: 'osm',
      'source-layer': 'building',
      minzoom: 14,
      filter: ['!=', ['get', 'hide_3d'], true],
      paint: {
        'fill-extrusion-color': byHeight(C.buildingLow, C.buildingMid, C.buildingHigh),
        'fill-extrusion-height': BUILDING_H,
        'fill-extrusion-base': BUILDING_BASE,
        'fill-extrusion-opacity': 0.92,
        'fill-extrusion-vertical-gradient': true,
      },
    },
    // 屋上の光るパネル（建物の上に薄い板を重ねる）
    {
      id: 'building-roof',
      type: 'fill-extrusion',
      source: 'osm',
      'source-layer': 'building',
      minzoom: 15,
      filter: ['!=', ['get', 'hide_3d'], true],
      paint: {
        'fill-extrusion-color': byHeight(C.roofLow, C.roofLow, C.roofHigh),
        'fill-extrusion-base': BUILDING_H,
        'fill-extrusion-height': ['+', BUILDING_H, 0.4] as unknown as number,
        // 強すぎると建物が青い箱に見え、主役の用水が目立たなくなるので、うっすら光る程度にする
        'fill-extrusion-opacity': 0.35,
        'fill-extrusion-vertical-gradient': false,
      },
    },
  ],
}
