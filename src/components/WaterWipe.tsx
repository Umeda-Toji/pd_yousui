import type { WipePhase } from '../hooks/useWaterWipe'

/** 画面の上を流れる水（見た目だけ。押しても何も起きない） */
export function WaterWipe({ phase }: { phase: WipePhase }) {
  if (phase === 'idle') return null
  return (
    <div key={phase} className={`wipe wipe-${phase}`} aria-hidden="true">
      <div className="wipe-water" />
    </div>
  )
}
