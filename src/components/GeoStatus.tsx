import { Capacitor } from '@capacitor/core'
import type { GeoError, Position } from '../types'

/** この精度（m）より悪いときは注意を出す */
const POOR_ACCURACY_M = 50

/** Androidアプリ（Capacitor）として動いているか */
const isApp = Capacitor.isNativePlatform()

type Props = {
  error: GeoError | null
  gpsPosition: Position | null
  usingDebugPosition: boolean
  onClearDebugPosition: () => void
  onRetry: () => void
}

export function GeoStatus({ error, gpsPosition, usingDebugPosition, onClearDebugPosition, onRetry }: Props) {
  const retryButton = (
    <button type="button" className="btn-small" onClick={onRetry}>
      もう一度さがす
    </button>
  )

  if (usingDebugPosition) {
    return (
      <div className="banner banner-debug">
        🛠 デバッグ：疑似現在地を使っています
        <button type="button" className="btn-small" onClick={onClearDebugPosition}>
          GPSにもどす
        </button>
      </div>
    )
  }
  if (!window.isSecureContext) {
    return <div className="banner banner-error">位置情報を使うには https:// のページで開いてください。</div>
  }
  if (error === 'unsupported') {
    return <div className="banner banner-error">この端末・ブラウザでは位置情報が使えません。</div>
  }
  if (error === 'denied') {
    return (
      <div className="banner banner-error">
        位置情報の利用が許可されていません。
        <br />
        {isApp
          ? '「設定」アプリ →「アプリ」→「デジタル用水探検隊」→「権限」→「位置情報」で「アプリの使用中のみ許可」と「正確な位置情報」をオンにしてください。'
          : 'ブラウザの設定でこのページの「位置情報」を許可して、ページを再読み込みしてください。'}
        <br />
        {retryButton}
      </div>
    )
  }
  if (error === 'unavailable' || (error === 'timeout' && !gpsPosition)) {
    return (
      <div className="banner banner-warn">
        現在地がわかりません。スマホの「位置情報」がオンになっているか確かめて、空が見える場所で少し待ってみてください。
        <br />
        {retryButton}
      </div>
    )
  }
  if (!gpsPosition) {
    return <div className="banner banner-info">現在地をさがしています…</div>
  }
  if (gpsPosition.accuracyM !== null && gpsPosition.accuracyM > POOR_ACCURACY_M) {
    return (
      <div className="banner banner-warn">
        位置の精度が低いです（±{gpsPosition.accuracyM}m）。建物から少しはなれて待ってみてください。
        {isApp && '「正確な位置情報」がオフになっていないかも確かめてください。'}
      </div>
    )
  }
  return null
}
