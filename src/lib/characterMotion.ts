// 主人公の「画面に描く位置」を、現在地（GPS やデバッグの疑似位置）に向かって少しずつ動かす。
// 速さは「前回の位置の更新から次の更新までに進んだ距離 ÷ かかった時間」で決めるので、
// GPS の更新が数秒おきでも、実際の歩く速さに近い速さで追いかける。
import type { LatLng } from '../types'
import { distanceM } from './distance'

/** いちばんゆっくり歩く速さ（m/s） */
const MIN_MPS = 1.0
/** いちばん速く走る速さ（m/s）。約 54km/h（デバッグで遠くをタップしたとき用） */
const MAX_MPS = 15
/** 前回の更新からの時間をこの範囲（秒）に収めて速さを計算する */
const MIN_INTERVAL_S = 1
const MAX_INTERVAL_S = 6
/** これより遠くへ飛んだら歩かずにワープ（m） */
const TELEPORT_M = 300
/** GPS のぶれで足踏みしないよう、これより小さい移動は無視（m） */
const MIN_MOVE_M = 3
/** 着いたとみなす距離（m） */
const ARRIVE_M = 0.2

export type MotionState = {
  /** 描く位置 */
  pos: LatLng
  /** 移動中か */
  moving: boolean
  /** 移動の速さ（m/s） */
  speedMps: number
  /** 進む向き（ラジアン、方位）。0 = 北、π/2 = 東 */
  bearing: number
}

export class CharacterMotion {
  private target: LatLng | null = null
  private shown: LatLng | null = null
  private speed = MIN_MPS
  private lastUpdate: number | null = null
  private bearing = Math.PI // 最初は南（画面の手前）を向く

  /** 新しい現在地を目的地にする */
  setTarget(p: LatLng, nowMs: number) {
    if (this.target && distanceM(this.target, p) < MIN_MOVE_M) return
    const intervalS = this.lastUpdate === null ? MAX_INTERVAL_S : (nowMs - this.lastUpdate) / 1000
    this.lastUpdate = nowMs
    const from = this.shown ?? p
    const speed = distanceM(from, p) / clamp(intervalS, MIN_INTERVAL_S, MAX_INTERVAL_S)
    this.speed = clamp(speed, MIN_MPS, MAX_MPS)
    this.target = p
  }

  /** dt 秒ぶん進めて、今の状態を返す。現在地がまだなければ null */
  update(dt: number): MotionState | null {
    const target = this.target
    if (!target) return null
    let shown = this.shown ?? target
    let moving = false
    let speed = 0
    const d = distanceM(shown, target)
    if (d > TELEPORT_M) {
      shown = target
    } else if (d > ARRIVE_M) {
      speed = this.speed
      const k = Math.min(1, (speed * dt) / d)
      // 方位: 経度の差は緯度で縮むので cos(緯度) をかける
      const dx = (target.lng - shown.lng) * Math.cos((shown.lat * Math.PI) / 180)
      const dy = target.lat - shown.lat
      this.bearing = Math.atan2(dx, dy)
      shown = { lat: shown.lat + (target.lat - shown.lat) * k, lng: shown.lng + (target.lng - shown.lng) * k }
      moving = true
    }
    this.shown = shown
    return { pos: shown, moving, speedMps: speed, bearing: this.bearing }
  }
}

function clamp(v: number, min: number, max: number) {
  return Math.min(max, Math.max(min, v))
}
