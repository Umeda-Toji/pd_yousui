import type { ValidationLog } from '../types'
import { LOG_KEY, readJson, removeKey, writeJson } from './storage'

const empty = (): ValidationLog => ({
  startedAt: null,
  events: [],
  accuracy: { minM: null, maxM: null, samples: 0 },
})

export function loadLog(): ValidationLog {
  const log = readJson<Partial<ValidationLog>>(LOG_KEY, {})
  return { ...empty(), ...log, accuracy: { ...empty().accuracy, ...log.accuracy } }
}

/** 探検開始を記録（初回だけ startedAt を入れる） */
export function logStart(accuracyM: number | null): void {
  const log = loadLog()
  const now = new Date().toISOString()
  if (!log.startedAt) log.startedAt = now
  log.events.push({ type: 'start', at: now, accuracyM })
  writeJson(LOG_KEY, log)
}

export function logClear(spotId: string, accuracyM: number | null): void {
  const log = loadLog()
  log.events.push({ type: 'clear', spotId, at: new Date().toISOString(), accuracyM })
  writeJson(LOG_KEY, log)
}

/** GPS精度の最小・最大を更新する */
export function logAccuracy(accuracyM: number): void {
  const log = loadLog()
  const a = log.accuracy
  a.samples += 1
  a.minM = a.minM === null ? accuracyM : Math.min(a.minM, accuracyM)
  a.maxM = a.maxM === null ? accuracyM : Math.max(a.maxM, accuracyM)
  writeJson(LOG_KEY, log)
}

export function clearLog(): void {
  removeKey(LOG_KEY)
}
