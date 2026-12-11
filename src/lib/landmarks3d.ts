// 神社・お寺・学校などの 3D モデル（public/models/landmarks/*.glb）を、
// 地図データ（OpenStreetMap の POI）でその施設がある場所に立てる「カスタムレイヤー」。
// 主人公と同じく three.js で描き、地図と同じカメラを使うので、地図を傾けても地面に立って見える。
// モデルは assets-src/landmarks/build_landmarks.py（Blender）で、色だけの材質で組み立てている。
import {
  Camera,
  DirectionalLight,
  Group,
  HemisphereLight,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshLambertMaterial,
  MeshStandardMaterial,
  Scene,
  Texture,
  Vector3,
  WebGLRenderer,
  type Object3D,
} from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { MercatorCoordinate, type CustomLayerInterface, type CustomRenderMethodInput, type Map as MapLibreMap } from 'maplibre-gl'

export type LandmarkKind = 'shrine' | 'temple' | 'school' | 'kindergarten' | 'hospital' | 'police' | 'post_office'

/**
 * 種類ごとのモデルの横幅（m）。このゲームの主役は用水なので、用水（見た目の幅 6.5〜10m）より
 * 目立ちすぎない大きさにする（本物の建物より小さめ）
 */
const WIDTH_M: Record<LandmarkKind, number> = {
  shrine: 18,
  temple: 20,
  school: 32,
  kindergarten: 18,
  hospital: 24,
  police: 11,
  post_office: 15,
}

/** 同時に立てる数の上限（画面の中心に近い順）。スマホで重くならないように */
const MAX_VISIBLE = 50
/** これより引いた（遠い）ズームでは立てない */
const MIN_ZOOM = 14.5

export type LandmarkPlace = { key: string; kind: LandmarkKind; name: string; lng: number; lat: number }

/**
 * 地図データの POI（OpenMapTiles の poi レイヤー）の class・subclass から、立てるモデルの種類を決める。
 * どれにも当てはまらなければ null（モデルを立てない）
 */
export function landmarkKind(cls: unknown, subclass: unknown): LandmarkKind | null {
  if (cls === 'place_of_worship') {
    if (subclass === 'shinto') return 'shrine'
    if (subclass === 'buddhist') return 'temple'
    return null
  }
  if (cls === 'school' || cls === 'college') {
    if (subclass === 'kindergarten') return 'kindergarten'
    if (subclass === 'school') return 'school'
    return null
  }
  if (cls === 'hospital' && subclass === 'hospital') return 'hospital'
  if (cls === 'police') return 'police'
  if (cls === 'post' && subclass === 'post_office') return 'post_office'
  return null
}

/** 同じ種類の施設がすぐ近くに重なって登録されているとき（学校の門と校舎など）は 1 つにまとめる */
export function dedupePlaces(places: LandmarkPlace[]): LandmarkPlace[] {
  const out: LandmarkPlace[] = []
  for (const p of places) {
    const r = WIDTH_M[p.kind] * 0.9
    const near = out.some((q) => q.kind === p.kind && distanceM(p, q) < r)
    if (!near) out.push(p)
  }
  return out
}

/** 全種類のモデルを読み込む。読めなかった種類は飛ばす */
export async function loadLandmarkModels(baseUrl: string): Promise<Map<LandmarkKind, Object3D>> {
  const loader = new GLTFLoader()
  const kinds = Object.keys(WIDTH_M) as LandmarkKind[]
  const models = new Map<LandmarkKind, Object3D>()
  await Promise.all(
    kinds.map(async (kind) => {
      try {
        const gltf = await loader.loadAsync(`${baseUrl}models/landmarks/${kind}.glb`)
        gltf.scene.traverse((o) => {
          if (!(o instanceof Mesh)) return
          const mats = Array.isArray(o.material) ? o.material : [o.material]
          const next = mats.map((old) => {
            if (!(old instanceof MeshStandardMaterial)) return old
            // 「Light」で始まる材質（灯り）は光の計算をせず、そのままの明るい色で描く（自分で光って見える）。
            // ほかは光の当たり方だけ計算する軽い材質にし、面ごとに陰影をつけて角ばった構造物に見せる
            const m = old.name.startsWith('Light')
              ? new MeshBasicMaterial({ color: old.color })
              : new MeshLambertMaterial({ color: old.color, flatShading: true })
            old.dispose()
            return m
          })
          o.material = Array.isArray(o.material) ? next : next[0]
        })
        models.set(kind, gltf.scene)
      } catch (e) {
        console.warn(`建物モデル ${kind} を読み込めませんでした`, e)
      }
    }),
  )
  return models
}

export class LandmarkLayer implements CustomLayerInterface {
  readonly id = 'landmarks'
  readonly type = 'custom' as const
  readonly renderingMode = '3d' as const

  private map: MapLibreMap | null = null
  private renderer: WebGLRenderer | null = null
  private scene = new Scene()
  private camera = new Camera()
  private places: LandmarkPlace[] = []
  /** 立てたモデル（場所ごとに 1 つ。形とテクスチャは種類ごとに共有） */
  private objects = new Map<string, Group>()
  private models: Map<LandmarkKind, Object3D>

  constructor(models: Map<LandmarkKind, Object3D>) {
    this.models = models
    // 用水と同じ向きの光（上と斜め上から）。白い壁の面ごとに明るさが変わり、立体に見える
    this.scene.add(new HemisphereLight(0xffffff, 0xa7b3a5, 2.0))
    const sun = new DirectionalLight(0xffffff, 1.8)
    sun.position.set(-0.6, 1, 0.4)
    this.scene.add(sun)
  }

  /** 立てる場所の一覧を差し替える */
  setPlaces(places: LandmarkPlace[]) {
    this.places = places.filter((p) => this.models.has(p.kind))
    const keys = new Set(this.places.map((p) => p.key))
    for (const [key, obj] of this.objects) {
      if (!keys.has(key)) {
        this.scene.remove(obj)
        this.objects.delete(key)
      }
    }
    this.map?.triggerRepaint()
  }

  /** 今立てている建物の数（動作確認用） */
  get visibleCount(): number {
    let n = 0
    for (const o of this.objects.values()) if (o.visible) n++
    return n
  }

  onAdd(map: MapLibreMap, gl: WebGLRenderingContext | WebGL2RenderingContext) {
    this.map = map
    this.renderer = new WebGLRenderer({ canvas: map.getCanvas(), context: gl, antialias: true })
    this.renderer.autoClear = false
  }

  onRemove() {
    this.scene.clear()
    this.objects.clear()
    // 形・テクスチャは種類ごとのモデルが持っているので、ここで片付ける
    for (const model of this.models.values()) {
      model.traverse((o) => {
        if (!(o instanceof Mesh)) return
        o.geometry.dispose()
        const mats = Array.isArray(o.material) ? o.material : [o.material]
        for (const m of mats) {
          for (const v of Object.values(m) as unknown[]) if (v instanceof Texture) v.dispose()
          m.dispose()
        }
      })
    }
    this.renderer?.dispose()
    this.renderer = null
    this.map = null
  }

  render(_gl: WebGL2RenderingContext | WebGLRenderingContext, options: CustomRenderMethodInput) {
    const map = this.map
    const renderer = this.renderer
    if (!map || !renderer || this.places.length === 0) return
    const zoom = map.getZoom()
    if (zoom < MIN_ZOOM) return

    // 画面の中心を原点にして、そこからの距離（m）で建物を並べる。
    // メルカトル座標のまま並べると数値が細かすぎて、GPU の計算でガタガタになるため
    const center = map.getCenter()
    const origin = MercatorCoordinate.fromLngLat(center, 0)
    const unit = origin.meterInMercatorCoordinateUnits() // 1m がメルカトル座標でいくつか
    // 引いたときは少し大きくして見つけやすくする（寄ったときは 1 倍）
    const boost = Math.min(1.6, Math.max(1, 2 ** ((17 - zoom) * 0.5)))

    // 中心に近い順に MAX_VISIBLE 個だけ立てる
    const nearest = this.places
      .map((p) => ({ p, d: distanceM(p, { lng: center.lng, lat: center.lat }) }))
      .sort((a, b) => a.d - b.d)
      .slice(0, MAX_VISIBLE)
    const show = new Set(nearest.map((n) => n.p.key))
    for (const [key, obj] of this.objects) obj.visible = show.has(key)

    for (const { p } of nearest) {
      let obj = this.objects.get(p.key)
      if (!obj) {
        const model = this.models.get(p.kind)
        if (!model) continue
        obj = new Group()
        obj.add(model.clone())
        obj.name = p.name
        this.objects.set(p.key, obj)
        this.scene.add(obj)
      }
      const mc = MercatorCoordinate.fromLngLat([p.lng, p.lat], 0)
      // シーンの座標: X が東、Y が上、Z が南（m）
      obj.position.set((mc.x - origin.x) / unit, 0, (mc.y - origin.y) / unit)
      obj.scale.setScalar(WIDTH_M[p.kind] * boost)
    }

    // モデルは Y が上。地図は X が東・Y が南・Z が上なので、X 軸で 90° 起こす（主人公と同じ）
    const model = new Matrix4()
      .makeTranslation(origin.x, origin.y, origin.z)
      .scale(new Vector3(unit, -unit, unit))
      .multiply(new Matrix4().makeRotationX(Math.PI / 2))
    this.camera.projectionMatrix = new Matrix4().fromArray(options.defaultProjectionData.mainMatrix).multiply(model)

    renderer.resetState()
    // 地図の建物（立体）と重なる場所に立つので、地図の建物には隠れないように描く（建物モデルどうしの前後は正しく描く）
    renderer.clearDepth()
    renderer.render(this.scene, this.camera)
  }
}

/** 2 点間のおおよその距離（m）。近い所どうしなので平面で近似する */
function distanceM(a: { lng: number; lat: number }, b: { lng: number; lat: number }) {
  const k = 111320
  const dx = (a.lng - b.lng) * k * Math.cos((((a.lat + b.lat) / 2) * Math.PI) / 180)
  const dy = (a.lat - b.lat) * k
  return Math.hypot(dx, dy)
}
