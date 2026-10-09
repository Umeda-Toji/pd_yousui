import type { LatLng } from '../types'

const EARTH_RADIUS_M = 6371000

/** Haversine式で2点間の距離（m）を求める */
export function distanceM(a: LatLng, b: LatLng): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180
  const dLat = toRad(b.lat - a.lat)
  const dLng = toRad(b.lng - a.lng)
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2
  return 2 * EARTH_RADIUS_M * Math.asin(Math.min(1, Math.sqrt(h)))
}

/** 表示用に距離を丸める（例: 1234 → "1.2km", 87 → "約90m"） */
export function formatDistance(m: number): string {
  if (m >= 1000) return `${(m / 1000).toFixed(1)}km`
  if (m < 10) return `${Math.round(m)}m`
  return `約${Math.round(m / 10) * 10}m`
}
