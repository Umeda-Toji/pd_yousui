// 地図の上に重ねたキャンバスに、主人公の 3D モデル（public/models/explorer.glb）を描く。
// three.js は大きいので、このファイルは地図画面を開いたときに動的 import で読み込む。
import {
  AnimationMixer,
  Clock,
  Group,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  OrthographicCamera,
  CircleGeometry,
  Scene,
  Texture,
  WebGLRenderer,
  type AnimationAction,
  type Object3D,
} from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'

/** 画面上のキャラクターの高さ（px）。地図の拡大率に関係なく同じ大きさで描く */
const CHARACTER_PX = 96
/** 見下ろす角度（度）。0 で真横、大きいほど上から見る */
const TILT_DEG = 28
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

type Motion = 'idle' | 'walk' | 'run'
/** モデルの身長（m）。rig_walk.py で 1.4m にしている */
const MODEL_HEIGHT_M = 1.4

export type CharacterFrame = {
  /** 足元の位置（地図コンテナ内の px） */
  x: number
  y: number
  /** 移動中か */
  moving: boolean
  /** 向き（ラジアン）。0 = 画面の下向き（南）、π/2 = 右向き（東） */
  heading: number
  /** 移動の速さ（m/s）。歩き／走りの切り替えと足の動きの速さに使う */
  speedMps: number
  /** 表示するか（地図のズーム中は隠す） */
  visible: boolean
}

export class CharacterRenderer {
  private renderer: WebGLRenderer
  private scene = new Scene()
  private camera = new OrthographicCamera(0, 1, 0, -1, -1000, 1000)
  private root = new Group() // 画面上の位置
  private body = new Group() // 向き
  private mixer: AnimationMixer | null = null
  private actions: Partial<Record<Motion, AnimationAction>> = {}
  private motion: Motion = 'idle'
  private stoppedFor = 0
  private heading = 0
  private clock = new Clock()
  private disposed = false

  constructor(canvas: HTMLCanvasElement) {
    this.renderer = new WebGLRenderer({ canvas, alpha: true, antialias: true })
    this.renderer.setClearColor(0x000000, 0)

    // 見下ろし: 体ごと奥へ倒すと、正投影のカメラから斜め上から見たようになる
    const tilt = new Group()
    tilt.rotation.x = (TILT_DEG * Math.PI) / 180
    const scale = CHARACTER_PX / MODEL_HEIGHT_M
    tilt.scale.setScalar(scale)
    tilt.add(this.body)
    this.root.add(tilt)
    this.scene.add(this.root)

    // 足元の影（地面と同じ傾きの楕円）
    const shadow = new Mesh(
      new CircleGeometry(0.32, 32),
      new MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.28, depthWrite: false }),
    )
    shadow.rotation.x = -Math.PI / 2
    shadow.position.y = 0.005
    tilt.add(shadow)
  }

  /** モデルを読み込む。失敗したら例外を投げる（呼び出し側で青い点に戻す） */
  async load(url: string): Promise<void> {
    const gltf = await new GLTFLoader().loadAsync(url)
    if (this.disposed) return
    const model: Object3D = gltf.scene
    model.traverse((o) => {
      // スキンメッシュは骨の動きで外接球がずれ、画面外と誤判定されて消えることがある
      o.frustumCulled = false
      // テクスチャに陰影が描き込まれているので、光の計算をしない（アニメ調で明るく、スマホでも軽い）
      if (o instanceof Mesh && o.material instanceof MeshStandardMaterial) {
        const old = o.material
        o.material = new MeshBasicMaterial({ map: old.map })
        old.dispose()
      }
    })
    this.body.add(model)
    this.mixer = new AnimationMixer(model)
    const names: Record<Motion, string> = { idle: 'Idle', walk: 'Walk', run: 'Run' }
    for (const [motion, name] of Object.entries(names) as [Motion, string][]) {
      const clip = gltf.animations.find((a) => a.name === name)
      if (clip) this.actions[motion] = this.mixer.clipAction(clip)
    }
    this.actions.idle?.play()
  }

  /** キャンバスの大きさ（CSS px）を合わせる */
  setSize(width: number, height: number) {
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2))
    this.renderer.setSize(width, height, false)
    // 1 単位 = 1px、原点は左上、y は上向き（画面の y を反転して使う）
    this.camera.left = 0
    this.camera.right = width
    this.camera.top = 0
    this.camera.bottom = -height
    this.camera.updateProjectionMatrix()
  }

  render(frame: CharacterFrame) {
    if (this.disposed) return
    const dt = Math.min(this.clock.getDelta(), 0.1)
    this.root.visible = frame.visible
    this.root.position.set(frame.x, -frame.y, 0)

    // 向き: 近い回り方でなめらかに追いかける
    if (frame.moving) {
      let diff = frame.heading - this.heading
      diff = Math.atan2(Math.sin(diff), Math.cos(diff))
      this.heading += diff * Math.min(1, TURN_RATE * dt)
    }
    this.body.rotation.y = this.heading

    this.setMotion(this.pickMotion(frame, dt))
    // 足の動きの速さを移動の速さに合わせる（歩きは 1.4m/s、走りは 3.5m/s で 1 倍）
    const walk = this.actions.walk
    const run = this.actions.run
    if (walk) walk.timeScale = clamp(frame.speedMps / 1.4, 0.7, 1.5)
    if (run) run.timeScale = clamp(frame.speedMps / 3.5, 0.85, 1.6)
    this.mixer?.update(dt)
    this.renderer.render(this.scene, this.camera)
  }

  /** 速さから待機・歩き・走りを決める */
  private pickMotion(frame: CharacterFrame, dt: number): Motion {
    if (!frame.moving) {
      this.stoppedFor += dt
      return this.stoppedFor < STOP_DELAY_S ? this.motion : 'idle'
    }
    this.stoppedFor = 0
    if (!this.actions.run) return 'walk'
    const limit = this.motion === 'run' ? RUN_OFF_MPS : RUN_ON_MPS
    return frame.speedMps > limit ? 'run' : 'walk'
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
    this.renderer.domElement.dataset.motion = next
  }

  dispose() {
    this.disposed = true
    this.mixer?.stopAllAction()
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
    this.renderer.dispose()
  }
}

function clamp(v: number, min: number, max: number) {
  return Math.min(max, Math.max(min, v))
}
