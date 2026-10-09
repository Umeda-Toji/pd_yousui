import { useCallback, useEffect, useState } from 'react'
import type { GeoError, Position } from '../types'
import { logAccuracy } from '../lib/log'

const supported = typeof navigator !== 'undefined' && 'geolocation' in navigator

// 電池・通信のため、5秒以内の位置はキャッシュを使い、15秒で取得失敗とする
const OPTIONS: PositionOptions = {
  enableHighAccuracy: true,
  maximumAge: 5000,
  timeout: 15000,
}

/** watchPosition で現在地を追いかける。enabled が false の間は止める */
export function useGeolocation(enabled: boolean) {
  const [position, setPosition] = useState<Position | null>(null)
  const [error, setError] = useState<GeoError | null>(null)
  // 値を変えると watchPosition を張り直す（設定で許可したあとの再取得用）
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    if (!enabled || !supported) return
    const id = navigator.geolocation.watchPosition(
      (p) => {
        const accuracyM = Math.round(p.coords.accuracy)
        setPosition({ lat: p.coords.latitude, lng: p.coords.longitude, accuracyM })
        setError(null)
        logAccuracy(accuracyM)
      },
      (e) => {
        if (e.code === e.PERMISSION_DENIED) setError('denied')
        else if (e.code === e.TIMEOUT) setError('timeout')
        else setError('unavailable')
      },
      OPTIONS,
    )
    return () => navigator.geolocation.clearWatch(id)
  }, [enabled, attempt])

  const retry = useCallback(() => {
    setError(null)
    setAttempt((n) => n + 1)
  }, [])

  return { position, error: supported ? error : ('unsupported' as const), retry }
}
