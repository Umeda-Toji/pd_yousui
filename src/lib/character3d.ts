// 主人公の 3D モデル（public/models/explorer.glb）を、MapLibre の地図の中に立たせる「カスタムレイヤー」。
// 地図と同じ WebGL・同じカメラで描くので、地図を傾けたり回したりしても地面に立って見える。
// three.js は大きいので、このファイルは地図を開いたときに動的 import で読み込む。
import {
  AnimationMixer,
  Camera,
  CircleGeometry,
  Clock,
  Group,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Scene,
  Texture,
  Vector3,
  WebGLRenderer,
  type AnimationAction,
  type AnimationClip,
  type Object3D,
} from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { MercatorCoordinate, type CustomLayerInterface, type CustomRenderMethodInput, type Map as MapLibreMap } from 'maplibre-gl'
import type { MotionState } from './characterMotion'

/** 画面上のキャラクターの高さの目安（px）。本当の大きさ（1.4m）だと小さすぎるので、ゲームらしく大きく描く */
const CHARACTER_PX = 110
/** モデルの身長（m）。rig_walk.py で 1.4m にしている */
const MODEL_HEIGHT_M = 1.4
/** 向きを変える速さ（1 秒あたりの追従の強さ） */
const TURN_RATE = 10
/** アニメーションを切り替えるときのフェード時間（秒） */
const FADE_S = 0.25
/** この速さ（m/s）を超えたら走る。約 9km/h */
const RUN_ON_MPS = 2.5
/** 走っているとき、この速さ（m/s）を下回ったら歩きに戻す（境目でちらつかないよう差をつける） */
const RUN_OFF_MPS = 2.0
/** 止まってからこの時間（秒）は待機に切り替えない（GPS の更新の合間に一瞬止まっても歩き続ける） */
const STOP_DELAY_S = 0.5
/** 止まっている間の描き直しの間隔（ms）。待機アニメーション用。電池のため 30fps にする */
const IDLE_FRAME_MS = 33
/** 地球 1 周の長さ（m）。ズームから 1px が何 m かを出すのに使う */
const EARTH_CIRCUMFERENCE_M = 40075016.686

type Motion = 'idle' | 'walk' | 'run'

type LoadedModel = { scene: Object3D; animations: AnimationClip[] }

/** モデルを読み込む。失敗したら例外を投げる（呼び出し側で青い点に戻す） */
export async function loadCharacterModel(url: string): Promise<LoadedModel> {
  const gltf = await new GLTFLoader().loadAsync(url)
  return { scene: gltf.scene, animations: gltf.animations }
}

export class CharacterLayer implements CustomLayerInterface {
  readonly id = 'character'
  readonly type = 'custom' as const
  readonly renderingMode = '3d' as const

  private map: MapLibreMap | null = null
  private renderer: WebGLRenderer | null = null
  private scene = new Scene()
  private camera = new Camera()
  private body = new Group() // 向き
  private mixer: AnimationMixer
  private actions: Partial<Record<Motion, AnimationAction>> = {}
  private motion: Motion = 'idle'
  private stoppedFor = 0
  private heading = 0
  private clock = new Clock()
  private state: MotionState | null = null
  private repaintTimer = 0

  constructor(model: LoadedModel) {
    model.scene.traverse((o) => {
      // スキンメッシュは骨の動きで外接球がずれ、画面外と誤判定されて消えることがある
      o.frustumCulled = false
      // テクスチャに陰影が描き込まれているので、光の計算をしない（アニメ調で明るく、スマホでも軽い）
      if (o instanceof Mesh && o.material instanceof MeshStandardMaterial) {
        const old = o.material
        o.material = new MeshBasicMaterial({ map: old.map })
        old.dispose()
      }
    })
    this.body.add(model.scene)
    // 足元の影
    const shadow = new Mesh(
      new CircleGeometry(0.42, 32),
      new MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.25, depthWrite: false }),
    )
    shadow.rotation.x = -Math.PI / 2
    shadow.position.y = 0.01
    this.scene.add(shadow, this.body)

    this.mixer = new AnimationMixer(model.scene)
    const names: Record<Motion, string> = { idle: 'Idle', walk: 'Walk', run: 'Run' }
    for (const [motion, name] of Object.entries(names) as [Motion, string][]) {
      const clip = model.animations.find((a) => a.name === name)
      if (clip) this.actions[motion] = this.mixer.clipAction(clip)
    }
    this.actions.idle?.play()
  }

  /** 今の位置・向き・速さを渡す（毎フレーム） */
  setState(state: MotionState | null) {
    this.state = state
  }

  /** 今のモーション（動作確認用） */
  get currentMotion(): Motion {
    return this.motion
  }

  onAdd(map: MapLibreMap, gl: WebGLRenderingContext | WebGL2RenderingContext) {
    this.map = map
    // 地図のキャンバスと WebGL をそのまま使う
    this.renderer = new WebGLRenderer({ canvas: map.getCanvas(), context: gl, antialias: true })
    this.renderer.autoClear = false
  }

  onRemove() {
    window.clearTimeout(this.repaintTimer)
    this.mixer.stopAllAction()
    this.scene.traverse((o) => {
      if (o instanceof Mesh) {
        o.geometry.dispose()
        const mats = Array.isArray(o.material) ? o.material : [o.material]
        for (const m of mats) {
          for (const v of Object.values(m) as unknown[]) {
            if (v instanceof Texture) v.dispose()
          }
          m.dispose()
        }
      }
    })
    this.renderer?.dispose()
    this.renderer = null
    this.map = null
  }

  render(_gl: WebGL2RenderingContext | WebGLRenderingContext, options: CustomRenderMethodInput) {
    const map = this.map
    const renderer = this.renderer
    const state = this.state
    if (!map || !renderer || !state) return
    const dt = Math.min(this.clock.getDelta(), 0.1)

    // 向き: 方位（北 = 0、東 = π/2）を、モデルの回転に直してなめらかに追いかける
    if (state.moving) {
      const want = Math.PI - state.bearing
      const diff = Math.atan2(Math.sin(want - this.heading), Math.cos(want - this.heading))
      this.heading += diff * Math.min(1, TURN_RATE * dt)
    }
    this.body.rotation.y = this.heading

    this.setMotion(this.pickMotion(state, dt))
    const walk = this.actions.walk
    const run = this.actions.run
    // 足の動きの速さを移動の速さに合わせる（歩きは 1.4m/s、走りは 3.5m/s で 1 倍）
    if (walk) walk.timeScale = clamp(state.speedMps / 1.4, 0.7, 1.5)
    if (run) run.timeScale = clamp(state.speedMps / 3.5, 0.85, 1.6)
    this.mixer.update(dt)

    // 置く場所と大きさ。ズームを変えても画面上でほぼ同じ大きさに見えるようにする
    const mc = MercatorCoordinate.fromLngLat([state.pos.lng, state.pos.lat], 0)
    const metersPerPx = (EARTH_CIRCUMFERENCE_M * Math.cos((state.pos.lat * Math.PI) / 180)) / (512 * 2 ** map.getZoom())
    const heightM = CHARACTER_PX * metersPerPx
    const s = mc.meterInMercatorCoordinateUnits() * (heightM / MODEL_HEIGHT_M)
    // モデルは Y が上・Z が前。地図は X が東・Y が南・Z が上なので、X 軸で 90° 起こす
    const model = new Matrix4()
      .makeTranslation(mc.x, mc.y, mc.z)
      .scale(new Vector3(s, -s, s))
      .multiply(new Matrix4().makeRotationX(Math.PI / 2))
    this.camera.projectionMatrix = new Matrix4().fromArray(options.defaultProjectionData.mainMatrix).multiply(model)

    renderer.resetState()
    // 建物に隠れないよう、キャラクターは最前面に描く（自分の体どうしの前後は正しく描く）
    renderer.clearDepth()
    renderer.render(this.scene, this.camera)

    // 待機中も呼吸のアニメーションを続けるため、少し間をあけて描き直す
    if (!this.repaintTimer) {
      this.repaintTimer = window.setTimeout(() => {
        this.repaintTimer = 0
        this.map?.triggerRepaint()
      }, IDLE_FRAME_MS)
    }
  }

  /** 速さから待機・歩き・走りを決める */
  private pickMotion(state: MotionState, dt: number): Motion {
    if (!state.moving) {
      this.stoppedFor += dt
      return this.stoppedFor < STOP_DELAY_S ? this.motion : 'idle'
    }
    this.stoppedFor = 0
    if (!this.actions.run) return 'walk'
    const limit = this.motion === 'run' ? RUN_OFF_MPS : RUN_ON_MPS
    return state.speedMps > limit ? 'run' : 'walk'
  }

  private setMotion(next: Motion) {
    if (next === this.motion) return
    const from = this.actions[this.motion]
    const to = this.actions[next]
    if (!to) return
    to.reset().play()
    if (from) from.crossFadeTo(to, FADE_S, false)
    this.motion = next
    // 動作確認用（開発者ツールで今のモーションがわかるように）
    if (this.map) this.map.getCanvas().dataset.motion = next
  }
}

function clamp(v: number, min: number, max: number) {
  return Math.min(max, Math.max(min, v))
}
