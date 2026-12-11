/**
 * 金箔がぱっと散る演出（ミッション発生・正解・クリアのとき）。1 回だけ動いて消える。
 * 金沢の金箔をイメージした、小さな四角い金のかけら。動きを減らす設定の人には出さない（CSS で消す）。
 */
const COUNT = 14

export function GoldBurst() {
  return (
    <div className="gold-burst" aria-hidden="true">
      {Array.from({ length: COUNT }, (_, i) => {
        const angle = (i / COUNT) * Math.PI * 2 + (i % 2) * 0.2
        const dist = 90 + (i % 3) * 38
        return (
          <span
            key={i}
            style={{
              ['--dx' as string]: `${Math.cos(angle) * dist}px`,
              ['--dy' as string]: `${Math.sin(angle) * dist}px`,
              ['--r' as string]: `${(i * 67) % 360}deg`,
              width: 8 + (i % 3) * 3,
              height: 8 + (i % 3) * 3,
            }}
          />
        )
      })}
    </div>
  )
}
