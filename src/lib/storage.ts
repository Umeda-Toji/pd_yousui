/** localStorage を安全に読み書きする（プライベートモード等で例外が出ても止まらないように） */
export function readJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key)
    return raw ? (JSON.parse(raw) as T) : fallback
  } catch {
    return fallback
  }
}

export function writeJson(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value))
  } catch {
    // 保存できなくてもゲームは続ける
  }
}

export function removeKey(key: string): void {
  try {
    localStorage.removeItem(key)
  } catch {
    // 何もしない
  }
}

export const PROGRESS_KEY = 'canal.progress'
export const LOG_KEY = 'canal.log'

export type Progress = { clearedIds: string[] }

export function loadProgress(): Progress {
  const p = readJson<Progress>(PROGRESS_KEY, { clearedIds: [] })
  return Array.isArray(p.clearedIds) ? p : { clearedIds: [] }
}

export function saveProgress(p: Progress): void {
  writeJson(PROGRESS_KEY, p)
}
