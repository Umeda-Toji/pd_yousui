import { useState } from 'react'
import { loadLog } from '../lib/log'
import type { Position } from '../types'

type Props = {
  debug: boolean
  triggerRadiusM: number | null
  gpsPosition: Position | null
  debugPosition: Position | null
  onBack: () => void
}

const logJson = () => JSON.stringify(loadLog(), null, 2)

export function DebugScreen({ debug, triggerRadiusM, gpsPosition, debugPosition, onBack }: Props) {
  const [json, setJson] = useState(logJson)
  const [copied, setCopied] = useState<'ok' | 'ng' | null>(null)

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(json)
      setCopied('ok')
    } catch {
      setCopied('ng')
    }
  }

  return (
    <main className="screen debug">
      <h2>検証ログ</h2>
      <dl className="kv">
        <dt>デバッグモード</dt>
        <dd>{debug ? 'ON（?debug=1）' : 'OFF'}</dd>
        <dt>判定距離</dt>
        <dd>{triggerRadiusM ?? '-'} m</dd>
        <dt>GPS現在地</dt>
        <dd>
          {gpsPosition
            ? `${gpsPosition.lat.toFixed(6)}, ${gpsPosition.lng.toFixed(6)}（±${gpsPosition.accuracyM}m）`
            : '未取得'}
        </dd>
        {debug && (
          <>
            <dt>疑似現在地</dt>
            <dd>{debugPosition ? `${debugPosition.lat.toFixed(6)}, ${debugPosition.lng.toFixed(6)}` : 'なし'}</dd>
          </>
        )}
      </dl>
      <textarea className="log" readOnly value={json} onFocus={(e) => e.currentTarget.select()} />
      {copied === 'ok' && <p className="result result-ok">コピーしました</p>}
      {copied === 'ng' && (
        <p className="result result-ng">コピーできませんでした。上の文字を長押しで選んでコピーしてください</p>
      )}
      <div className="btn-row">
        <button type="button" className="btn" onClick={copy}>
          コピー
        </button>
        <button type="button" className="btn" onClick={() => setJson(logJson())}>
          更新
        </button>
      </div>
      <button type="button" className="btn btn-primary" onClick={onBack}>
        もどる
      </button>
    </main>
  )
}
