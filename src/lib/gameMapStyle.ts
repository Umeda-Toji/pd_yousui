// ゲーム用の地図デザイン（MapLibre のスタイル）。テーマは「金箔と漆喰の未来都市・金沢」。
// 地図データは OpenStreetMap（OpenFreeMap が無料・APIキー不要で配っているベクトルタイル）を使い、
// 建物・道・川・用水・公園などの位置や形はそのままに、見た目だけを描き直す。
//   - 外で日なたでも読めるよう、明るい石の色の地面にする（暗い地図は日光の下で見えにくい）
//   - 現実の建物は、漆喰のような白い構造物にし、屋上に金箔のような金の板をのせる
//   - 川・用水（このゲームの主役）は、地図でいちばん濃い翡翠色にして目立たせる
// 文字（地名など）は出さない。フォントの読み込みも不要になる。
import type { StyleSpecification } from 'maplibre-gl'

const C = {
  ground: '#dfe2db', // 何もない所（戸室石のような明るい灰緑）
  town: '#d9ddd5', // 住宅地
  business: '#d4d6d3', // 商業・工業地
  facility: '#dcd8cc', // 学校・病院・競技場など
  park: '#bcd3a9', // 公園・芝生（苔の色）
  forest: '#a7c593', // 森
  farm: '#cdd8b4', // 田畑
  sand: '#e2dccb', // 砂地・グラウンド
  water: '#2fae9f', // 川・池（翡翠色）
  waterEdge: '#0b6b61',
  canal: '#0e9e8e', // 用水の線（いちばん濃く）
  canalEdge: '#075a51',
  road: '#fbfbf7', // 道の面（白）
  bigRoad: '#ffffff',
  roadEdge: '#b4b8b0', // 道のふち
  path: '#9aa196', // 歩道・小道
  rail: '#8a8f99', // 線路
  buildingLow: '#f4f5f1', // 低い建物（漆喰の白）
  buildingHigh: '#e4e8ea', // 高い建物（少し青みのある白）
  roof: '#c99a2e', // 屋上の金の板
  outline: '#a3a89f', // 建物の足元の線
  sky: '#cfe0e0',
  horizon: '#eef0ea',
  fog: '#e6e9e3',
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
  // 建物を斜めから照らす（横の面が少し暗くなり、白い建物でも立体に見える）
  light: { anchor: 'viewport', color: '#ffffff', intensity: 0.45, position: [1.3, 210, 35] },
  // 遠くは明るい空と霞に溶けこませる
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
      paint: { 'fill-color': C.park },
    },
    {
      id: 'water',
      type: 'fill',
      source: 'osm',
      'source-layer': 'water',
      filter: ['!=', ['get', 'brunnel'], 'tunnel'],
      paint: { 'fill-color': C.water, 'fill-outline-color': C.waterEdge },
    },
    // 川・用水（線のデータ）。このゲームの主役なので、濃い縁取りをつけた翡翠色の太い線にする
    {
      id: 'waterway-edge',
      type: 'line',
      source: 'osm',
      'source-layer': 'waterway',
      filter: ['!=', ['get', 'brunnel'], 'tunnel'],
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: {
        'line-color': C.canalEdge,
        'line-width': widthByClass({ cases: [[['river'], 6, 32], [['canal'], 5.5, 28]], other: [4.5, 20] }),
      },
    },
    {
      id: 'waterway',
      type: 'line',
      source: 'osm',
      'source-layer': 'waterway',
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: {
        'line-color': C.canal,
        // stream / ditch / drain などは細め
        'line-width': widthByClass({ cases: [[['river'], 4, 26], [['canal'], 3.5, 22]], other: [2.5, 14] }),
        // 暗渠（地下を流れる所）は薄く
        'line-opacity': ['case', ['==', ['get', 'brunnel'], 'tunnel'], 0.35, 1],
      },
    },
    // 道: 灰色のふち → 白い面
    {
      id: 'road-edge',
      type: 'line',
      source: 'osm',
      'source-layer': 'transportation',
      filter: ROAD_FILTER,
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: { 'line-color': C.roadEdge, 'line-width': ROAD_EDGE },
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
      id: 'path',
      type: 'line',
      source: 'osm',
      'source-layer': 'transportation',
      filter: ['==', ['get', 'class'], 'path'],
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: { 'line-color': C.path, 'line-width': width(0.8, 3.5), 'line-dasharray': [2, 1.5] },
    },
    {
      id: 'rail',
      type: 'line',
      source: 'osm',
      'source-layer': 'transportation',
      filter: ['all', ['in', ['get', 'class'], ['literal', ['rail', 'transit']]], ['!=', ['get', 'brunnel'], 'tunnel']],
      paint: { 'line-color': C.rail, 'line-width': width(1, 5), 'line-dasharray': [3, 2] },
    },
    // 建物の足元の線（白い建物が明るい地面に溶けないように）
    {
      id: 'building-outline',
      type: 'line',
      source: 'osm',
      'source-layer': 'building',
      minzoom: 15,
      paint: { 'line-color': C.outline, 'line-width': width(0.5, 2) },
    },
    // 現実の建物を、漆喰のような白い構造物として立てる（形と位置はそのまま）
    {
      id: 'building',
      type: 'fill-extrusion',
      source: 'osm',
      'source-layer': 'building',
      minzoom: 14,
      filter: ['!=', ['get', 'hide_3d'], true],
      paint: {
        'fill-extrusion-color': byHeight(C.buildingLow, C.buildingLow, C.buildingHigh),
        'fill-extrusion-height': BUILDING_H,
        'fill-extrusion-base': BUILDING_BASE,
        'fill-extrusion-opacity': 0.95,
        'fill-extrusion-vertical-gradient': true,
      },
    },
    // 高い建物（10m 以上）だけ、屋上に金箔のような金の板をのせる。全部にのせると用水より目立つため
    {
      id: 'building-roof',
      type: 'fill-extrusion',
      source: 'osm',
      'source-layer': 'building',
      minzoom: 15,
      filter: ['all', ['!=', ['get', 'hide_3d'], true], ['>=', ['coalesce', ['get', 'render_height'], 0], 10]],
      paint: {
        'fill-extrusion-color': C.roof,
        'fill-extrusion-base': BUILDING_H,
        'fill-extrusion-height': ['+', BUILDING_H, 0.6] as unknown as number,
        'fill-extrusion-opacity': 0.95,
        'fill-extrusion-vertical-gradient': false,
      },
    },
  ],
}
