// ゲーム用の地図デザイン（MapLibre のスタイル）。
// 地図データは OpenStreetMap（OpenFreeMap が無料・APIキー不要で配っているベクトルタイル）を使い、
// 建物・道・川・用水・公園などの位置や形はそのままに、色と立体感だけをゲームらしく描き直す。
// 文字（地名など）は出さない。フォントの読み込みも不要になる。
import type { StyleSpecification } from 'maplibre-gl'

const C = {
  ground: '#9fe3a0', // 何もない所（草地）
  town: '#b9ebb0', // 住宅地
  business: '#cfe8bd', // 商業・工業地
  park: '#7fd781', // 公園・芝生
  forest: '#5cc66d', // 森
  farm: '#c4ec9a', // 田畑
  sand: '#f1e7b8', // 砂地・グラウンド
  water: '#4cc3f5', // 川・池・海
  waterEdge: '#2b9fd8',
  road: '#f4faf2', // 道
  roadEdge: '#5aa58e', // 道のふち
  bigRoad: '#fdf6d8', // 大きな道
  path: '#fffbe9', // 歩道・小道
  rail: '#8a9aa6',
  building: '#f1ecfb', // 建物（明るいパステルの紫）
  sky: '#74c6ff',
  horizon: '#e4f6ff',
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
  // 建物の影をやわらかく（横の面が暗くなりすぎないように）
  light: { anchor: 'viewport', color: '#ffffff', intensity: 0.22, position: [1.2, 200, 40] },
  // 遠くは空と霞に溶けこませる
  sky: {
    'sky-color': C.sky,
    'horizon-color': C.horizon,
    'fog-color': C.horizon,
    'sky-horizon-blend': 0.6,
    'horizon-fog-blend': 0.7,
    'fog-ground-blend': 0.75,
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
          C.sand,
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
        'fill-color': [
          'match',
          ['get', 'class'],
          'wood',
          C.forest,
          'farmland',
          C.farm,
          'sand',
          C.sand,
          C.park,
        ],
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
    // 川・用水（線のデータ）。このゲームの主役なので太めにはっきり描く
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
        // 暗渠（地下を流れる所）は薄く
        'line-opacity': ['case', ['==', ['get', 'brunnel'], 'tunnel'], 0.35, 1],
      },
    },
    {
      id: 'road-edge',
      type: 'line',
      source: 'osm',
      'source-layer': 'transportation',
      filter: ['all', ['!=', ['get', 'brunnel'], 'tunnel'], ['!', ['in', ['get', 'class'], ['literal', ['path', 'rail', 'transit', 'ferry']]]]],
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: {
        'line-color': C.roadEdge,
        'line-width': widthByClass({
          cases: [
            [['motorway', 'trunk', 'primary'], 4, 30],
            [['secondary', 'tertiary'], 3.5, 24],
          ],
          other: [2.5, 16],
        }),
      },
    },
    {
      id: 'road',
      type: 'line',
      source: 'osm',
      'source-layer': 'transportation',
      filter: ['all', ['!=', ['get', 'brunnel'], 'tunnel'], ['!', ['in', ['get', 'class'], ['literal', ['path', 'rail', 'transit', 'ferry']]]]],
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: {
        'line-color': ['match', ['get', 'class'], ['motorway', 'trunk', 'primary'], C.bigRoad, C.road],
        'line-width': widthByClass({
          cases: [
            [['motorway', 'trunk', 'primary'], 2.5, 24],
            [['secondary', 'tertiary'], 2, 19],
          ],
          other: [1.2, 12],
        }),
      },
    },
    {
      id: 'path',
      type: 'line',
      source: 'osm',
      'source-layer': 'transportation',
      filter: ['==', ['get', 'class'], 'path'],
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: { 'line-color': C.path, 'line-width': width(0.8, 6), 'line-opacity': 0.9 },
    },
    {
      id: 'rail',
      type: 'line',
      source: 'osm',
      'source-layer': 'transportation',
      filter: ['all', ['in', ['get', 'class'], ['literal', ['rail', 'transit']]], ['!=', ['get', 'brunnel'], 'tunnel']],
      paint: { 'line-color': C.rail, 'line-width': width(1, 5), 'line-dasharray': [3, 2] },
    },
    // 建物は高さ付きの立体で。高さのデータがない建物は 6m にする。
    // 景色が見通せるよう、実際の 6 割の高さにする（形と位置はそのまま）
    {
      id: 'building',
      type: 'fill-extrusion',
      source: 'osm',
      'source-layer': 'building',
      minzoom: 14,
      filter: ['!=', ['get', 'hide_3d'], true],
      paint: {
        'fill-extrusion-color': C.building,
        'fill-extrusion-height': ['*', 0.6, ['max', ['coalesce', ['get', 'render_height'], 6], 4]],
        'fill-extrusion-base': ['*', 0.6, ['coalesce', ['get', 'render_min_height'], 0]],
        'fill-extrusion-opacity': 0.82,
        'fill-extrusion-vertical-gradient': true,
      },
    },
  ],
}
