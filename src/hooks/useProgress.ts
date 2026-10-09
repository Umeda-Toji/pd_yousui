import { useCallback, useState } from 'react'
import { loadProgress, saveProgress } from '../lib/storage'

/** クリア済みスポットを localStorage と同期して持つ */
export function useProgress() {
  const [clearedIds, setClearedIds] = useState<string[]>(() => loadProgress().clearedIds)

  const markCleared = useCallback((id: string) => {
    setClearedIds((prev) => {
      if (prev.includes(id)) return prev
      const next = [...prev, id]
      saveProgress({ clearedIds: next })
      return next
    })
  }, [])

  const reset = useCallback(() => {
    saveProgress({ clearedIds: [] })
    setClearedIds([])
  }, [])

  return { clearedIds, markCleared, reset }
}
