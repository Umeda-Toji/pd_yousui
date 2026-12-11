// 金沢の用水を、地図の上に白い壁の水路として立体で描く「カスタムレイヤー」。
// Blender で作った部品（public/models/canal/、作り方は assets-src/canal/）を使う。
//   - canal_segment.glb : 用水 1 区間ぶんの形（白いパネルの壁・金のふち・水面・川底）。
//                         地図データの用水の線に沿って、この形を曲げながらつないで 1 本の水路にする
//   - canal_bridge.glb  : 道が用水をまたぐ所に置く白い橋
// 水面の模様は流れる向き（OpenStreetMap の線の向き＝下流の向き）に動かす。
import {
  BufferAttribute,
  BufferGeometry,
  Camera,
  DirectionalLight,
  DoubleSide,
  HemisphereLight,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshLambertMaterial,
  MeshStandardMaterial,
  Quaternion,
  RepeatWrapping,
  Scene,
  Texture,
  Vector3,
  WebGLRenderer,
  type Material,
  type Object3D,
} from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { MercatorCoordinate, type CustomLayerInterface, type CustomRenderMethodInput, type Map as MapLibreMap } from 'maplibre-gl'

/** 用水の種類ごとの見た目の幅（m）。実際（1〜5m）より広くして、地図の主役として目立たせる */
const WIDTH_M: Record<string, number> = { canal: 10, stream: 8, ditch: 6.5, drain: 6.5 }
/** 引いた（遠い）ズームでは、さらに太くして見失わないようにする（最大の倍率） */
const MAX_BOOST = 3
/** 水が流れる速さ（m/秒）。模様を動かす速さ */
const FLOW_MPS = 1.6
/** 壁のパネル模様の細かさ（用水の幅 1 つぶんに何回くり返すか） */
const STONE_REPEAT = 2.5
/** 道の種類ごとの橋の幅（m） */
const BRIDGE_WIDTH_M: Record<string, number> = {
  motorway: 16,
  trunk: 16,
  primary: 14,
  secondary: 11,
  tertiary: 9,
  minor: 6.5,
  service: 5,
  track: 4,
  path: 3.2,
}
const MAX_BRIDGES = 400

/** 地図データから取り出した用水の線（緯度経度の列。並びは流れる向き） */
export type CanalLine = { cls: string; coords: [number, number][] }
/** 道の線（橋を置く場所を探すのに使う） */
export type RoadLine = { cls: string; coords: [number, number][] }

/** 3D の用水にする種類か（川は「水面」の面のデータで描くので入れない。地下を流れる所も入れない） */
export function isCanalClass(cls: unknown, brunnel: unknown): cls is string {
  return typeof cls === 'string' && cls in WIDTH_M && brunnel !== 'tunnel'
}

/** 橋を置く道の種類か */
export function isBridgeRoadClass(cls: unknown, brunnel: unknown): cls is string {
  return typeof cls === 'string' && cls in BRIDGE_WIDTH_M && brunnel !== 'tunnel'
}

/** Blender の部品 1 つぶん（材質ごとに分かれた形） */
type Part = { material: Material; position: Float32Array; normal: Float32Array; uv: Float32Array; index: Uint32Array | Uint16Array; name: string }
export type CanalModels = { segment: Part[]; bridge: Part[] }

export async function loadCanalModels(baseUrl: string): Promise<CanalModels> {
  const loader = new GLTFLoader()
  const [seg, br] = await Promise.all([
    loader.loadAsync(`${baseUrl}models/canal/canal_segment.glb`),
    loader.loadAsync(`${baseUrl}models/canal/canal_bridge.glb`),
  ])
  return { segment: parts(seg.scene), bridge: parts(br.scene) }
}

/** GLB の中身を材質ごとの頂点データにばらす。材質は光の当たり方だけ計算する軽いものに替える */
function parts(root: Object3D): Part[] {
  const out: Part[] = []
  root.updateMatrixWorld(true)
  root.traverse((o) => {
    if (!(o instanceof Mesh)) return
    const g = (o.geometry as BufferGeometry).clone().applyMatrix4(o.matrixWorld)
    const old = o.material as MeshStandardMaterial
    const name = old.name
    let material: Material
    if (name === 'Water') {
      const map = old.map
      if (map) map.wrapS = map.wrapT = RepeatWrapping
      material = new MeshBasicMaterial({ map, transparent: true, opacity: 0.93, side: DoubleSide })
    } else {
      const map = old.map
      if (map) {
        map.wrapS = map.wrapT = RepeatWrapping
        if (name === 'Stone') map.repeat.set(STONE_REPEAT, STONE_REPEAT)
      }
      material = new MeshLambertMaterial({ map, color: map ? 0xffffff : old.color, side: DoubleSide })
    }
    old.dispose()
    const idx = g.getIndex()
    out.push({
      name,
      material,
      position: g.getAttribute('position').array as Float32Array,
      normal: g.getAttribute('normal').array as Float32Array,
      uv: g.getAttribute('uv').array as Float32Array,
      index: (idx?.array as Uint32Array | Uint16Array) ?? Uint32Array.from({ length: g.getAttribute('position').count }, (_, i) => i),
    })
  })
  return out
}

type XZ = { x: number; z: number }

export class CanalLayer implements CustomLayerInterface {
  readonly id = 'canals'
  readonly type = 'custom' as const
  readonly renderingMode = '3d' as const

  private map: MapLibreMap | null = null
  private renderer: WebGLRenderer | null = null
  private scene = new Scene()
  private camera = new Camera()
  private models: CanalModels
  private built: Object3D[] = []
  /** 形を作ったときの原点（メルカトル座標）。ここからの距離（m）で形を作る */
  private origin = new MercatorCoordinate(0, 0, 0)
  private unit = 1
  private waterMaps: Texture[] = []
  private lastTime = performance.now()
  private repaintTimer = 0
  /** 動作確認用: 作った用水の区間の数と橋の数 */
  stats = { segments: 0, bridges: 0 }

  constructor(models: CanalModels) {
    this.models = models
    // やわらかい光。上からの光で壁の上面を明るく、横の面は少し暗くして立体に見せる
    this.scene.add(new HemisphereLight(0xffffff, 0x9cc79a, 2.2))
    const sun = new DirectionalLight(0xffffff, 1.6)
    sun.position.set(-0.6, 1, 0.4)
    this.scene.add(sun)
    for (const p of [...models.segment, ...models.bridge]) {
      if (p.name === 'Water' && p.material instanceof MeshBasicMaterial && p.material.map) this.waterMaps.push(p.material.map)
    }
  }

  /**
   * 用水と道の線から、立体の用水と橋を作り直す。
   * center: 今の地図の中心（ここを原点にする）、zoom: 今のズーム（引いているほど太くする）
   */
  setData(canals: CanalLine[], roads: RoadLine[], center: { lng: number; lat: number }, zoom: number) {
    for (const o of this.built) {
      this.scene.remove(o)
      if (o instanceof Mesh || o instanceof InstancedMesh) o.geometry.dispose()
    }
    this.built = []
    this.origin = MercatorCoordinate.fromLngLat(center, 0)
    this.unit = this.origin.meterInMercatorCoordinateUnits()
    const boost = Math.min(MAX_BOOST, Math.max(1, 2 ** ((17 - zoom) * 0.75)))

    const toXZ = ([lng, lat]: [number, number]): XZ => {
      const mc = MercatorCoordinate.fromLngLat([lng, lat], 0)
      return { x: (mc.x - this.origin.x) / this.unit, z: (mc.y - this.origin.y) / this.unit }
    }
    const lines = cleanLines(canals).map((l) => ({ w: WIDTH_M[l.cls] * boost, pts: l.coords.map(toXZ) }))
    this.buildChannels(lines)
    const roadLines = roads.map((r) => ({ w: BRIDGE_WIDTH_M[r.cls], pts: r.coords.map(toXZ) }))
    this.buildBridges(lines, roadLines, boost)
    this.map?.triggerRepaint()
  }

  /** 用水の部品を線に沿って曲げながら並べ、材質ごとに 1 つの形にまとめる */
  private buildChannels(lines: { w: number; pts: XZ[] }[]) {
    // 線の端どうしがつながっている所を探す（つなぎ目を斜めに切って、すき間なくつなぐため）
    const ends = new Map<string, { li: number; atStart: boolean }[]>()
    const key = (p: XZ) => `${Math.round(p.x * 2)},${Math.round(p.z * 2)}`
    lines.forEach((l, li) => {
      for (const atStart of [true, false]) {
        const p = atStart ? l.pts[0] : l.pts[l.pts.length - 1]
        const k = key(p)
        if (!ends.has(k)) ends.set(k, [])
        ends.get(k)!.push({ li, atStart })
      }
    })
    /** 線の端の先に続く線があれば、その向き（つなぎ目の角度を決める） */
    const outerDir = (li: number, atStart: boolean): XZ | null => {
      const l = lines[li]
      const p = atStart ? l.pts[0] : l.pts[l.pts.length - 1]
      const others = (ends.get(key(p)) ?? []).filter((e) => e.li !== li)
      if (others.length !== 1) return null
      const o = lines[others[0].li].pts
      // 相手の線の、つなぎ目から離れる側の点
      const q = others[0].atStart ? o[1] : o[o.length - 2]
      if (!q) return null
      return atStart ? norm({ x: p.x - q.x, z: p.z - q.z }) : norm({ x: q.x - p.x, z: q.z - p.z })
    }

    const acc = this.models.segment.map(() => ({ pos: [] as number[], nor: [] as number[], uv: [] as number[], idx: [] as number[] }))
    let segments = 0
    lines.forEach((l, li) => {
      const pts = l.pts
      const n = pts.length
      const W = l.w
      // 各区間の向きと、各点での「横向き（つなぎ目を斜めに切る向き）」
      const dirs: XZ[] = []
      for (let i = 0; i < n - 1; i++) dirs.push(norm({ x: pts[i + 1].x - pts[i].x, z: pts[i + 1].z - pts[i].z }))
      const sideAt: XZ[] = []
      for (let i = 0; i < n; i++) {
        const a = i > 0 ? dirs[i - 1] : outerDir(li, true) ?? dirs[0]
        const b = i < n - 1 ? dirs[i] : outerDir(li, false) ?? dirs[n - 2]
        sideAt.push(miterSide(a, b))
      }
      // 合流する所では、もう一方の水路の水面と重ならないよう、少し高さをずらす
      const lift = (li % 4) * 0.012
      let dist = 0
      for (let i = 0; i < n - 1; i++) {
        const A = pts[i]
        const B = pts[i + 1]
        const len = Math.hypot(B.x - A.x, B.z - A.z)
        if (len < 0.05) continue
        const f = dirs[i]
        // モデルの +X が向く方向。モデルの +Z を進む向き f に合わせる「Y 軸まわりの回転」で、+X は (f.z, −f.x) になる
        const right = { x: f.z, z: -f.x }
        const sA = sideAt[i]
        const sB = sideAt[i + 1]
        this.models.segment.forEach((part, pi) => {
          const a = acc[pi]
          const base = a.pos.length / 3
          const P = part.position
          const N = part.normal
          for (let v = 0; v < P.length; v += 3) {
            const mx = P[v]
            const my = P[v + 1]
            const mz = Math.min(1, Math.max(0, P[v + 2]))
            const ax = A.x + sA.x * mx * W
            const az = A.z + sA.z * mx * W
            const bx = B.x + sB.x * mx * W
            const bz = B.z + sB.z * mx * W
            a.pos.push(ax + (bx - ax) * mz, my * W + (part.name === 'Water' ? lift : 0), az + (bz - az) * mz)
            // 法線（光の当たり方）も同じ向きに回す
            const nx = N[v]
            const ny = N[v + 1]
            const nz = N[v + 2]
            a.nor.push(right.x * nx + f.x * nz, ny, right.z * nx + f.z * nz)
          }
          const U = part.uv
          for (let v = 0; v < U.length; v += 2) {
            const k = v / 2
            const mz = Math.min(1, Math.max(0, P[k * 3 + 2]))
            // v（縦）は「線の始まりから何 m か ÷ 用水の幅」。区間をまたいでも模様がつながる
            a.uv.push(U[v], (dist + mz * len) / W)
          }
          for (const ix of part.index) a.idx.push(base + ix)
        })
        dist += len
        segments++
      }
    })
    this.models.segment.forEach((part, pi) => {
      const a = acc[pi]
      if (a.idx.length === 0) return
      const g = new BufferGeometry()
      g.setAttribute('position', new BufferAttribute(new Float32Array(a.pos), 3))
      g.setAttribute('normal', new BufferAttribute(new Float32Array(a.nor), 3))
      g.setAttribute('uv', new BufferAttribute(new Float32Array(a.uv), 2))
      g.setIndex(a.pos.length / 3 > 65535 ? new BufferAttribute(new Uint32Array(a.idx), 1) : new BufferAttribute(new Uint16Array(a.idx), 1))
      const mesh = new Mesh(g, part.material)
      mesh.frustumCulled = false
      // 水面は壁・川底のあとに描く（半透明なので）
      mesh.renderOrder = part.name === 'Water' ? 1 : 0
      this.scene.add(mesh)
      this.built.push(mesh)
    })
    this.stats.segments = segments
  }

  /** 道と用水が交わる所に橋を置く */
  private buildBridges(canals: { w: number; pts: XZ[] }[], roads: { w: number; pts: XZ[] }[], boost: number) {
    // 用水の区間を 50m 四方のマスに分けておき、近くの区間とだけ交わりを調べる
    const CELL = 50
    const grid = new Map<string, { a: XZ; b: XZ; w: number }[]>()
    for (const c of canals) {
      for (let i = 0; i < c.pts.length - 1; i++) {
        const a = c.pts[i]
        const b = c.pts[i + 1]
        for (const k of cellsOf(a, b, CELL)) {
          if (!grid.has(k)) grid.set(k, [])
          grid.get(k)!.push({ a, b, w: c.w })
        }
      }
    }
    const found: { p: XZ; dir: XZ; span: number; width: number; canalW: number }[] = []
    for (const r of roads) {
      for (let i = 0; i < r.pts.length - 1 && found.length < MAX_BRIDGES; i++) {
        const a = r.pts[i]
        const b = r.pts[i + 1]
        const seen = new Set<{ a: XZ; b: XZ; w: number }>()
        for (const k of cellsOf(a, b, CELL)) {
          for (const seg of grid.get(k) ?? []) {
            if (seen.has(seg)) continue
            seen.add(seg)
            const hit = intersect(a, b, seg.a, seg.b)
            if (!hit) continue
            // 同じ所に 2 つ置かない
            if (found.some((f) => Math.hypot(f.p.x - hit.x, f.p.z - hit.z) < seg.w)) continue
            const dir = norm({ x: b.x - a.x, z: b.z - a.z })
            const cdir = norm({ x: seg.b.x - seg.a.x, z: seg.b.z - seg.a.z })
            // 斜めに交わるときは、橋を長くする
            const sin = Math.max(0.45, Math.abs(dir.x * cdir.z - dir.z * cdir.x))
            found.push({ p: hit, dir, span: (seg.w * 1.25) / sin, width: r.w * Math.min(boost, 1.6), canalW: seg.w })
          }
        }
      }
    }
    this.stats.bridges = found.length
    if (found.length === 0) return
    const m = new Matrix4()
    const q = new Quaternion()
    const up = new Vector3(0, 1, 0)
    for (const part of this.models.bridge) {
      const g = new BufferGeometry()
      g.setAttribute('position', new BufferAttribute(part.position, 3))
      g.setAttribute('normal', new BufferAttribute(part.normal, 3))
      g.setAttribute('uv', new BufferAttribute(part.uv, 2))
      g.setIndex(new BufferAttribute(part.index, 1))
      const inst = new InstancedMesh(g, part.material, found.length)
      found.forEach((f, i) => {
        // モデルの +Z（渡る向き）を道の向きに合わせる
        q.setFromAxisAngle(up, Math.atan2(f.dir.x, f.dir.z))
        m.compose(new Vector3(f.p.x, 0, f.p.z), q, new Vector3(f.width, f.canalW, f.span))
        inst.setMatrixAt(i, m)
      })
      inst.frustumCulled = false
      this.scene.add(inst)
      this.built.push(inst)
    }
  }

  onAdd(map: MapLibreMap, gl: WebGLRenderingContext | WebGL2RenderingContext) {
    this.map = map
    this.renderer = new WebGLRenderer({ canvas: map.getCanvas(), context: gl, antialias: true })
    this.renderer.autoClear = false
  }

  onRemove() {
    window.clearTimeout(this.repaintTimer)
    for (const o of this.built) if (o instanceof Mesh || o instanceof InstancedMesh) o.geometry.dispose()
    for (const p of [...this.models.segment, ...this.models.bridge]) {
      for (const v of Object.values(p.material) as unknown[]) if (v instanceof Texture) v.dispose()
      p.material.dispose()
    }
    this.renderer?.dispose()
    this.renderer = null
    this.map = null
  }

  render(_gl: WebGL2RenderingContext | WebGLRenderingContext, options: CustomRenderMethodInput) {
    const map = this.map
    const renderer = this.renderer
    if (!map || !renderer || this.built.length === 0) return
    const now = performance.now()
    const dt = Math.min((now - this.lastTime) / 1000, 0.1)
    this.lastTime = now
    // 水を下流へ流す（模様を v の向きに動かす）。幅 10m を 1 とした速さ
    for (const t of this.waterMaps) t.offset.y = (t.offset.y - (dt * FLOW_MPS) / 10) % 1

    const model = new Matrix4()
      .makeTranslation(this.origin.x, this.origin.y, this.origin.z)
      .scale(new Vector3(this.unit, -this.unit, this.unit))
      .multiply(new Matrix4().makeRotationX(Math.PI / 2))
    this.camera.projectionMatrix = new Matrix4().fromArray(options.defaultProjectionData.mainMatrix).multiply(model)
    renderer.resetState()
    // 地図の建物（立体）と前後を正しく描くため、奥行きの記録は消さない
    renderer.render(this.scene, this.camera)

    // 水の流れを動かし続ける（電池のため 30fps）
    if (!this.repaintTimer) {
      this.repaintTimer = window.setTimeout(() => {
        this.repaintTimer = 0
        this.map?.triggerRepaint()
      }, 33)
    }
  }
}

// ---- 線の下ごしらえ ----------------------------------------------------------

/**
 * 地図のタイル（区画）の境目で、同じ用水が 2 つのタイルに重なって入っていることがある。
 * 同じ区間は 1 回だけにし、境目で切られた短い重なりも取りのぞく
 */
function cleanLines(lines: CanalLine[]): CanalLine[] {
  const segKey = (a: [number, number], b: [number, number]) => {
    const k = (p: [number, number]) => `${p[0].toFixed(6)},${p[1].toFixed(6)}`
    const ka = k(a)
    const kb = k(b)
    return ka < kb ? `${ka}|${kb}` : `${kb}|${ka}`
  }
  const seen = new Set<string>()
  const out: CanalLine[] = []
  for (const l of lines) {
    let run: [number, number][] = []
    const flush = () => {
      if (run.length >= 2) out.push({ cls: l.cls, coords: run })
      run = []
    }
    for (let i = 0; i < l.coords.length - 1; i++) {
      const k = segKey(l.coords[i], l.coords[i + 1])
      if (seen.has(k)) {
        flush()
        continue
      }
      seen.add(k)
      if (run.length === 0) run.push(l.coords[i])
      run.push(l.coords[i + 1])
    }
    flush()
  }
  // 端の区間が、ほかの線の区間にまっすぐ重なっていたら（タイルの境目で切られた残り）取りのぞく
  const all = out.flatMap((l, li) => l.coords.slice(0, -1).map((p, i) => ({ li, a: p, b: l.coords[i + 1] })))
  const overlaps = (li: number, p: [number, number], q: [number, number]) => {
    for (const s of all) {
      if (s.li === li) continue
      if (onSegment(p, s.a, s.b) && onSegment(q, s.a, s.b)) return true
    }
    return false
  }
  return out
    .map((l, li) => {
      let c = l.coords
      if (c.length >= 2 && overlaps(li, c[0], c[1])) c = c.slice(1)
      if (c.length >= 2 && overlaps(li, c[c.length - 2], c[c.length - 1])) c = c.slice(0, -1)
      return { cls: l.cls, coords: c }
    })
    .filter((l) => l.coords.length >= 2)
}

/** 点 p が区間 ab の上（約 0.5m 以内）にあるか */
function onSegment(p: [number, number], a: [number, number], b: [number, number]) {
  const k = 111320
  const cos = Math.cos((p[1] * Math.PI) / 180)
  const ax = (a[0] - p[0]) * k * cos
  const az = (a[1] - p[1]) * k
  const bx = (b[0] - p[0]) * k * cos
  const bz = (b[1] - p[1]) * k
  const dx = bx - ax
  const dz = bz - az
  const len2 = dx * dx + dz * dz
  if (len2 < 1e-6) return Math.hypot(ax, az) < 0.5
  const t = Math.max(0, Math.min(1, -(ax * dx + az * dz) / len2))
  return Math.hypot(ax + dx * t, az + dz * t) < 0.5
}

function norm(v: XZ): XZ {
  const l = Math.hypot(v.x, v.z) || 1
  return { x: v.x / l, z: v.z / l }
}

/**
 * 2 つの区間（向き a → b）のつなぎ目で使う横向き。長さは 1/cos(曲がる角度の半分) にして、
 * 壁の厚さが曲がり角でも細くならないようにする（急な角はのばしすぎないよう 2.5 倍まで）
 */
function miterSide(a: XZ, b: XZ): XZ {
  // モデルの +X が向く方向（進む向き (x, z) に対して (z, −x)）
  const ra = { x: a.z, z: -a.x }
  const rb = { x: b.z, z: -b.x }
  const m = norm({ x: ra.x + rb.x, z: ra.z + rb.z })
  const c = Math.max(0.4, m.x * ra.x + m.z * ra.z)
  return { x: m.x / c, z: m.z / c }
}

/** 区間 ab と cd が交わる点（交わらなければ null） */
function intersect(a: XZ, b: XZ, c: XZ, d: XZ): XZ | null {
  const r = { x: b.x - a.x, z: b.z - a.z }
  const s = { x: d.x - c.x, z: d.z - c.z }
  const den = r.x * s.z - r.z * s.x
  if (Math.abs(den) < 1e-9) return null
  const t = ((c.x - a.x) * s.z - (c.z - a.z) * s.x) / den
  const u = ((c.x - a.x) * r.z - (c.z - a.z) * r.x) / den
  if (t < 0 || t > 1 || u < 0 || u > 1) return null
  return { x: a.x + r.x * t, z: a.z + r.z * t }
}

/** 区間 ab が通るマスの一覧（区間の外接する四角が重なるマス） */
function cellsOf(a: XZ, b: XZ, cell: number): string[] {
  const out: string[] = []
  const x0 = Math.floor(Math.min(a.x, b.x) / cell)
  const x1 = Math.floor(Math.max(a.x, b.x) / cell)
  const z0 = Math.floor(Math.min(a.z, b.z) / cell)
  const z1 = Math.floor(Math.max(a.z, b.z) / cell)
  for (let x = x0; x <= x1; x++) for (let z = z0; z <= z1; z++) out.push(`${x},${z}`)
  return out
}
