import { useState } from 'react'

type Props = {
  courseName: string | null
  onStart: () => void
  onReset: () => void
  onOpenDebug: () => void
}

export function HomeScreen({ courseName, onStart, onReset, onOpenDebug }: Props) {
  const [agreed, setAgreed] = useState(false)

  return (
    <main className="screen home">
      <h1 className="title">
        <span aria-hidden="true">💧</span>
        デジタル用水探検隊
      </h1>
      {courseName && <p className="course-name">{courseName}</p>}
      <p className="lead">
        金沢の用水ぞいを歩いて、スポットをめぐろう。
        <br />
        スポットに近づくとマークが出るよ。タップしてミッションに挑戦！
        <br />
        クイズに答えてバッジを集めよう！
      </p>

      <section className="safety" aria-labelledby="safety-title">
        <h2 id="safety-title">⚠️ 安全のおねがい</h2>
        <ul>
          <li>歩きながらスマホを見ない。止まってから見よう</li>
          <li>車・自転車・まわりの人に気をつけよう</li>
          <li>用水に近づきすぎない。柵をこえない</li>
        </ul>
        <label className="agree">
          <input type="checkbox" checked={agreed} onChange={(e) => setAgreed(e.target.checked)} />
          やくそくを守ります
        </label>
      </section>

      <button type="button" className="btn btn-primary" disabled={!agreed} onClick={onStart}>
        探検をはじめる
      </button>

      <footer className="home-footer">
        <button type="button" className="btn-link" onClick={onOpenDebug}>
          検証ログ
        </button>
        <button type="button" className="btn-link danger" onClick={onReset}>
          記録をリセット
        </button>
      </footer>
    </main>
  )
}
