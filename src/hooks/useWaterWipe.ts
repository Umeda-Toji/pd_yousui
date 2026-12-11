import { useCallback, useEffect, useRef, useState } from 'react'

export type WipePhase = 'idle' | 'in' | 'out'

/** 画面が水に包まれて、引いていくまでの時間（ms）。歩きながら待たされないよう短くする */
const IN_MS = 340
const OUT_MS = 460

/**
 * 画面を切り替える関数を返す。用水の水が下から画面を満たし（in）、そのあいだに画面を替えて、水が上へ抜ける（out）。
 * 動きを減らす設定の人には、すぐに切り替える。
 */
export function useWaterWipe<T>(change: (next: T) => void) {
  const [phase, setPhase] = useState<WipePhase>('idle')
  const timers = useRef<number[]>([])

  useEffect(() => () => timers.current.forEach(clearTimeout), [])

  const go = useCallback(
    (next: T) => {
      timers.current.forEach(clearTimeout)
      if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
        change(next)
        return
      }
      setPhase('in')
      timers.current = [
        window.setTimeout(() => {
          change(next)
          window.scrollTo(0, 0)
          setPhase('out')
        }, IN_MS),
        window.setTimeout(() => setPhase('idle'), IN_MS + OUT_MS),
      ]
    },
    [change],
  )
  return { phase, go }
}
