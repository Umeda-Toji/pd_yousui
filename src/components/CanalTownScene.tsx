import { useEffect, useRef, type ReactNode } from 'react'

/**
 * ホーム画面の上に出す「用水の町」の絵。奥から順に
 *   空 → 山（医王山のような山並み） → 茶屋街の町家 → 長町のような土塀と柳 → 用水 → 手前の柳と金箔
 * の層を重ね、スマホの傾きや指・マウスの位置、画面のスクロールに合わせて、層ごとに違う量だけずらす（視差効果）。
 * 近い層ほど大きく動くので、奥行きが感じられる。動きを減らす設定の人には動かさない。
 * 絵はすべてこのファイルの SVG で描いている（画像ファイル・生成 AI の画像は使っていない）。
 */

const W = 400
const H = 320

/** 町家の並び（x と幅と高さ）。少しずつ大きさを変えて、手作りの町並みらしくする */
const HOUSES = [
  { x: -12, w: 74, h: 58 },
  { x: 58, w: 62, h: 50 },
  { x: 116, w: 84, h: 62 },
  { x: 196, w: 58, h: 52 },
  { x: 250, w: 78, h: 60 },
  { x: 324, w: 90, h: 54 },
]
const STREET_Y = 246

/** 手前の柳の枝（上から垂れる線）。[根元x, 長さ, 揺れの向き]。狭い画面では絵の左右が切れるので、内側に置く */
const WILLOW_FRONT: [number, number, number][] = [
  [70, 120, 1],
  [84, 150, -1],
  [98, 104, 1],
  [112, 136, -1],
  [126, 92, 1],
  [142, 118, -1],
  [158, 74, 1],
]
/** 土塀の向こうの柳（奥の層）。[根元x, 長さ] */
const WILLOW_BACK: [number, number][] = [
  [282, 54],
  [290, 66],
  [298, 58],
  [306, 72],
  [314, 60],
  [322, 50],
]

/** 舞う金箔（x 位置 %, 大きさ px, 遅れ s, 落ちる時間 s） */
const FLAKES = [
  [12, 7, 0, 9],
  [28, 5, 2.4, 11],
  [44, 8, 5.1, 10],
  [61, 6, 1.2, 12],
  [73, 9, 3.6, 9.5],
  [86, 5, 6.3, 11.5],
  [20, 6, 7.4, 10.5],
  [55, 5, 8.8, 12.5],
]

function Layer({ depth, className, children }: { depth: number; className?: string; children: ReactNode }) {
  return (
    <div className={`scene-layer ${className ?? ''}`} style={{ ['--d' as string]: depth }}>
      <svg className="scene-svg" viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="xMidYMax slice" aria-hidden="true">
        {children}
      </svg>
    </div>
  )
}

export function CanalTownScene({ children }: { children?: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null)

  // 傾き・指の位置・スクロールを CSS の変数（--mx, --my, --sy）にして、各層の CSS がずらす量を決める
  useEffect(() => {
    const el = ref.current
    if (!el || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    let mx = 0
    let my = 0
    let raf = 0
    const apply = () => {
      raf = 0
      el.style.setProperty('--mx', mx.toFixed(3))
      el.style.setProperty('--my', my.toFixed(3))
      el.style.setProperty('--sy', `${Math.min(window.scrollY, 600)}px`)
    }
    const request = () => {
      if (!raf) raf = requestAnimationFrame(apply)
    }
    const onPointer = (e: PointerEvent) => {
      mx = (e.clientX / window.innerWidth) * 2 - 1
      my = (e.clientY / window.innerHeight) * 2 - 1
      request()
    }
    // スマホを傾けたとき（Android の Chrome は許可なしで使える。iPhone では動かないが、指の位置で動く）
    const onTilt = (e: DeviceOrientationEvent) => {
      if (e.gamma == null || e.beta == null) return
      mx = Math.max(-1, Math.min(1, e.gamma / 25))
      my = Math.max(-1, Math.min(1, (e.beta - 45) / 25))
      request()
    }
    window.addEventListener('pointermove', onPointer)
    window.addEventListener('deviceorientation', onTilt)
    window.addEventListener('scroll', request, { passive: true })
    return () => {
      window.removeEventListener('pointermove', onPointer)
      window.removeEventListener('deviceorientation', onTilt)
      window.removeEventListener('scroll', request)
      if (raf) cancelAnimationFrame(raf)
    }
  }, [])

  return (
    <div ref={ref} className="scene">
      <div className="scene-sky" />

      <Layer depth={0.08} className="scene-in-1">
        <circle cx="300" cy="78" r="22" fill="#f6d77b" />
        <circle cx="300" cy="78" r="34" fill="#f6d77b" opacity="0.25" />
        <g fill="#ffffff" opacity="0.85">
          <ellipse cx="80" cy="70" rx="34" ry="9" />
          <ellipse cx="102" cy="62" rx="20" ry="9" />
          <ellipse cx="220" cy="46" rx="26" ry="7" />
          <ellipse cx="236" cy="40" rx="14" ry="7" />
        </g>
      </Layer>

      <Layer depth={0.18} className="scene-in-2">
        <path d="M0 208 C40 172 82 160 122 176 C160 150 204 140 244 162 C284 132 334 136 400 170 L400 320 L0 320 Z" fill="#a9c4b2" />
        <path d="M0 226 C58 198 110 202 160 212 C212 192 262 196 302 208 C342 192 372 196 400 206 L400 320 L0 320 Z" fill="#8fb09d" />
      </Layer>

      <Layer depth={0.36} className="scene-in-3">
        <defs>
          {/* 茶屋街の木虫籠（きむすこ）: 細い縦の格子 */}
          <pattern id="kimusuko" width="3.2" height="10" patternUnits="userSpaceOnUse">
            <rect width="3.2" height="10" fill="#7a3a28" />
            <rect width="1.4" height="10" fill="#a8604a" />
          </pattern>
        </defs>
        {HOUSES.map((h, i) => {
          const top = STREET_Y - h.h
          const mid = STREET_Y - h.h * 0.46
          return (
            <g key={i}>
              {/* 2 階の壁と格子 */}
              <rect x={h.x} y={top} width={h.w} height={h.h} fill="#8a4632" />
              <rect x={h.x + 4} y={top + 6} width={h.w - 8} height={h.h * 0.36} fill="url(#kimusuko)" />
              {/* 1 階のひさし */}
              <polygon points={`${h.x - 3},${mid} ${h.x + h.w + 3},${mid} ${h.x + h.w - 2},${mid - 6} ${h.x + 2},${mid - 6}`} fill="#3f4853" />
              <rect x={h.x + 4} y={mid + 2} width={h.w - 8} height={STREET_Y - mid - 2} fill="url(#kimusuko)" />
              {/* のれん */}
              <rect x={h.x + h.w * 0.38} y={mid + 2} width={h.w * 0.24} height={9} fill={i % 2 ? '#b3264a' : '#2f5d62'} />
              {/* 瓦屋根 */}
              <polygon points={`${h.x - 7},${top} ${h.x + h.w + 7},${top} ${h.x + h.w - 5},${top - 13} ${h.x + 5},${top - 13}`} fill="#3d4652" />
              <rect x={h.x + 5} y={top - 15} width={h.w - 10} height={3} fill="#2c333c" />
            </g>
          )
        })}
      </Layer>

      <Layer depth={0.55} className="scene-in-4">
        {/* 土塀の向こうの柳 */}
        <rect x="300" y="182" width="5" height="64" fill="#5b4a3a" />
        <ellipse cx="302" cy="186" rx="30" ry="16" fill="#7fa14b" />
        {WILLOW_BACK.map(([x, len], i) => (
          <path key={i} d={`M${x} 186 q-3 ${len / 2} ${i % 2 ? 4 : -4} ${len}`} stroke="#6f9440" strokeWidth="3" strokeLinecap="round" strokeDasharray="5 2.5" fill="none" />
        ))}
        {/* 土塀（長町の武家屋敷跡のような、黄土色の壁に瓦の笠） */}
        <rect x="0" y="238" width="400" height="26" fill="#d5b07a" />
        <g stroke="#c39c66" strokeWidth="1">
          <line x1="0" y1="247" x2="400" y2="247" />
          <line x1="0" y1="256" x2="400" y2="256" />
        </g>
        <polygon points="-4,240 404,240 398,231 2,231" fill="#4a5360" />
        <rect x="0" y="229" width="400" height="3" fill="#353c45" />
        {/* 門 */}
        <rect x="150" y="226" width="44" height="38" fill="#5d3b2a" />
        <polygon points="144,228 200,228 194,218 150,218" fill="#3d4652" />
        <rect x="168" y="236" width="8" height="28" fill="#3a2418" />
      </Layer>

      <Layer depth={0.8} className="scene-in-5">
        <defs>
          <linearGradient id="canal-water" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#48c7b3" />
            <stop offset="1" stopColor="#0a7d71" />
          </linearGradient>
          <pattern id="stones" width="22" height="9" patternUnits="userSpaceOnUse">
            <rect width="22" height="9" fill="#a3a59c" />
            <path d="M0 0.5 H22 M11 0 V4.5 M0 4.5 H22 M4 4.5 V9 M17 4.5 V9" stroke="#7b7e75" strokeWidth="1" />
          </pattern>
        </defs>
        {/* 向こう岸の石垣、水、手前の石垣 */}
        <rect x="0" y="262" width="400" height="10" fill="url(#stones)" />
        <rect x="0" y="272" width="400" height="30" fill="url(#canal-water)" />
        <g className="scene-ripples" stroke="#e9fffb" strokeWidth="1.6" strokeLinecap="round" fill="none" opacity="0.75">
          <path d="M-40 280 q10 -3 20 0 t20 0 M60 288 q10 -3 20 0 t20 0 M170 281 q10 -3 20 0 t20 0 M260 292 q10 -3 20 0 t20 0 M350 284 q10 -3 20 0 t20 0" />
          <path d="M10 296 q8 -2 16 0 t16 0 M120 294 q8 -2 16 0 t16 0 M220 287 q8 -2 16 0 t16 0 M310 297 q8 -2 16 0 t16 0" />
        </g>
        <rect x="0" y="302" width="400" height="18" fill="url(#stones)" />
        <rect x="0" y="302" width="400" height="2.5" fill="#c9cbc2" />
      </Layer>

      <Layer depth={1.15} className="scene-front">
        {WILLOW_FRONT.map(([x, len, dir], i) => (
          <path
            key={i}
            className="scene-willow"
            style={{ animationDelay: `${-i * 0.7}s` }}
            d={`M${x} -4 q${dir * 10} ${len * 0.5} ${dir * 4} ${len}`}
            stroke="#6d9440"
            strokeWidth="4"
            strokeLinecap="round"
            strokeDasharray="7 3"
            fill="none"
          />
        ))}
      </Layer>

      <div className="scene-flakes" aria-hidden="true">
        {FLAKES.map(([x, s, delay, dur], i) => (
          <span key={i} style={{ left: `${x}%`, width: s, height: s, animationDelay: `${delay}s`, animationDuration: `${dur}s` }} />
        ))}
      </div>

      <div className="scene-content">{children}</div>
    </div>
  )
}
